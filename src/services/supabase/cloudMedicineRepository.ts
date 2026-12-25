import { validateMedicine } from '../../features/medicines/medicineValidation.ts';
import { localDate, validLocalDate, validLocalTime } from '../../utils/calendar.ts';
import type { Medicine, MedicineInput, MedicineOccurrence, MedicineSchedule, Recurrence, Weekday } from '../../types/medicine.types.ts';
import type { ReminderSnapshot } from '../../types/reminder.types.ts';

type RpcName = 'lc_load' | 'lc_save' | 'lc_remove' | 'lc_take' | 'lc_set_notifications';
export type RpcPort = (name: RpcName, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Unexpected cloud schedule response.');
  return value as Record<string, unknown>;
}
function str(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Unexpected cloud schedule field.');
  return value;
}
function bool(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('Unexpected cloud schedule field.');
  return value;
}
function date(value: unknown): string {
  const text = str(value);
  if (!validLocalDate(text)) throw new Error('Unexpected cloud date.');
  return text;
}
function instant(value: unknown): string {
  const time = Date.parse(str(value));
  if (!Number.isFinite(time)) throw new Error('Unexpected cloud timestamp.');
  return new Date(time).toISOString();
}
function nullable<T>(value: unknown, parse: (value: unknown) => T): T | null { return value === null ? null : parse(value); }
function array<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error('Unexpected cloud schedule list.');
  return value.map(parse);
}
function recurrence(row: Record<string, unknown>): Recurrence {
  switch (row.recurrence_type) {
    case 'daily': return { type: 'daily' };
    case 'once': return { type: 'once', date: date(row.scheduled_date) };
    case 'weekdays': {
      const days = array(row.selected_days, (value): Weekday => {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 7) throw new Error('Unexpected cloud weekday.');
        return value as Weekday;
      });
      if (!days.length) throw new Error('Unexpected cloud weekday list.');
      return { type: 'weekdays', days };
    }
    default: throw new Error('Unexpected cloud recurrence.');
  }
}

/** The backend sends an owned window only, never device tokens or job payloads. */
export function parseCloudSnapshot(value: unknown, profileId: string): ReminderSnapshot {
  const raw = record(value);
  const owner = (item: Record<string, unknown>) => {
    if (item.profile_id !== profileId) throw new Error('Unexpected cloud profile.');
  };
  const medicines = array(raw.medicines, (value): Medicine => {
    const m = record(value); owner(m);
    return { id: str(m.id), profileId, name: str(m.name), active: bool(m.is_active), startDate: date(m.start_date),
      endDate: nullable(m.end_date, date), createdAt: instant(m.created_at), updatedAt: instant(m.updated_at) };
  });
  const schedules = array(raw.schedules, (value): MedicineSchedule => {
    const s = record(value); owner(s);
    const time = str(s.reminder_time);
    const normalized = time.length === 8 && time.endsWith(':00') ? time.slice(0, 5) : time;
    if (!validLocalTime(normalized) || s.timezone !== 'Asia/Kolkata') throw new Error('Unexpected cloud reminder time.');
    const effectiveFromAt = nullable(s.effective_from_at, instant);
    return { id: str(s.id), medicineId: str(s.medicine_id), time: normalized, recurrence: recurrence(s), timezone: 'Asia/Kolkata',
      active: bool(s.is_active), effectiveFrom: date(s.effective_from), ...(effectiveFromAt ? { effectiveFromAt } : {}),
      effectiveUntil: nullable(s.effective_until, date), createdAt: instant(s.created_at) };
  });
  const occurrences = array(raw.occurrences, (value): MedicineOccurrence => {
    const o = record(value); owner(o);
    return { id: str(o.id), medicineId: str(o.medicine_id), scheduleId: str(o.schedule_id), medicineName: str(o.medicine_name),
      scheduledAt: instant(o.scheduled_at), takenAt: nullable(o.taken_at, instant), canceledAt: nullable(o.canceled_at, instant),
      createdAt: instant(o.created_at), updatedAt: instant(o.updated_at) };
  });
  return { medicines, schedules, occurrences, notificationsEnabled: bool(raw.notificationsEnabled), jobs: [], notifications: [] };
}

export class CloudMedicineRepository {
  private tail: Promise<unknown> = Promise.resolve();
  private retrySave: { signature: string; requestId: string } | undefined;
  private readonly rpc: RpcPort;
  private readonly profileId: string;
  private readonly newId: () => string;
  constructor(rpc: RpcPort, profileId: string, newId = () => crypto.randomUUID()) {
    this.rpc = rpc; this.profileId = profileId; this.newId = newId;
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation, operation);
    this.tail = result.catch(() => undefined);
    return result;
  }
  private async call(name: RpcName, args?: Record<string, unknown>): Promise<ReminderSnapshot> {
    const { data, error } = await this.rpc(name, args);
    if (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      if (code === '42501' || code === 'PGRST301') throw new Error('Private access is not available for this account. Contact the app owner or sign in again.');
      if (code === 'PGRST202') throw new Error('Cloud database setup is incomplete. Ask the app owner to apply the database migration.');
      throw new Error('Could not sync with Little Care. Check your connection and try again.');
    }
    return parseCloudSnapshot(data, this.profileId);
  }

  processDueReminders(_now: string) { void _now; return this.enqueue(() => this.call('lc_load')); }
  save(input: MedicineInput, now: Date, editId?: string) {
    const validation = validateMedicine(input, localDate(now));
    const error = Object.values(validation)[0];
    if (error) return Promise.reject(new Error(error));
    const args = {
      p_edit_id: editId ?? null, p_name: input.name.trim(), p_times: [...input.times].sort(),
      p_recurrence: input.recurrence.type, p_days: input.recurrence.type === 'weekdays' ? [...input.recurrence.days].sort() : [],
      p_date: input.recurrence.type === 'once' ? input.recurrence.date : null,
    };
    return this.enqueue(async () => {
      const signature = JSON.stringify(args);
      const requestId = this.retrySave?.signature === signature ? this.retrySave.requestId : this.newId();
      this.retrySave = { signature, requestId };
      const snapshot = await this.call('lc_save', { ...args, p_request_id: requestId });
      this.retrySave = undefined;
      return snapshot;
    });
  }
  remove(id: string, _now: Date) { void _now; return this.enqueue(() => this.call('lc_remove', { p_medicine_id: id })); }
  markTaken(id: string, _now: string) { void _now; return this.enqueue(() => this.call('lc_take', { p_occurrence_id: id })); }
  setNotificationsEnabled(enabled: boolean, _now: string) { void _now; return this.enqueue(() => this.call('lc_set_notifications', { p_enabled: enabled })); }
  actOnNotification(_id: string, _action: 'taken' | 'snooze' | 'dismiss', _now: string): Promise<ReminderSnapshot> {
    void _id; void _action; void _now;
    return Promise.reject(new Error('Background notification actions are not connected yet.'));
  }
}

