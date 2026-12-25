import type { Instant, MedicineInput, ScheduleSnapshot } from '../../types/medicine.types.ts';
import type { ReminderJob, SimulatedNotification } from '../../types/reminder.types.ts';
import type { MedicineRepository, OccurrenceRepository, ReminderService } from '../contracts.ts';
import { deleteMedicine, emptySchedule, materializeWindow, saveMedicine, occurrencesForDate, type LocalScheduleData } from '../../features/medicines/localSchedule.ts';
import { validLocalDate, validLocalTime } from '../../utils/calendar.ts';
import { appConfig } from '../../config/app.config.ts';
import { actOnNotification, markOccurrenceTaken, processReminderJobs, reconcileReminderJobs, setNotificationsEnabled } from '../../features/reminders/reminderEngine.ts';

export const STORAGE_KEY = 'little-care:medicines:v1';
export const SIMULATION_STORAGE_KEY = 'little-care:simulator:v2';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const string = (value: unknown): value is string => typeof value === 'string';
const instant = (value: unknown) => string(value) && Number.isFinite(Date.parse(value));
const date = (value: unknown) => string(value) && validLocalDate(value);
const recurrence = (value: unknown) => object(value) && (value.type === 'daily' || (value.type === 'once' && date(value.date)) || (value.type === 'weekdays' && Array.isArray(value.days) && value.days.length > 0 && value.days.every((day: unknown) => typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 7)));

function isStoredSchedule(value: unknown): value is ScheduleSnapshot & { version: 1 | 2 | 3 } {
  if (!object(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3) || !Array.isArray(value.medicines) || !Array.isArray(value.schedules) || !Array.isArray(value.occurrences)) return false;
  return value.medicines.every((m: unknown) => object(m) && string(m.id) && string(m.profileId) && string(m.name) && typeof m.active === 'boolean' && date(m.startDate) && (m.endDate === null || date(m.endDate)) && instant(m.createdAt) && instant(m.updatedAt)) &&
    value.schedules.every((s: unknown) => object(s) && string(s.id) && string(s.medicineId) && string(s.time) && validLocalTime(s.time) && recurrence(s.recurrence) && string(s.timezone) && typeof s.active === 'boolean' && date(s.effectiveFrom) && (s.effectiveFromAt === undefined || instant(s.effectiveFromAt)) && (s.effectiveUntil === null || date(s.effectiveUntil)) && instant(s.createdAt)) &&
    value.occurrences.every((o: unknown) => object(o) && string(o.id) && string(o.scheduleId) && string(o.medicineId) && string(o.medicineName) && instant(o.scheduledAt) && (o.takenAt === null || instant(o.takenAt)) && (o.canceledAt === null || instant(o.canceledAt)) && instant(o.createdAt) && instant(o.updatedAt));
}

function isReminderData(value: unknown): value is ScheduleSnapshot & { version: 2 | 3; jobs: ReminderJob[]; notifications: SimulatedNotification[]; notificationsEnabled?: unknown } {
  if (!isStoredSchedule(value) || (value.version !== 2 && value.version !== 3) || !('jobs' in value) || !('notifications' in value) || !Array.isArray(value.jobs) || !Array.isArray(value.notifications)) return false;
  const kinds = ['initial', 'follow-up', 'snooze'];
  return value.jobs.every((j: unknown) => object(j) && string(j.id) && string(j.occurrenceId) && string(j.kind) && kinds.includes(j.kind) && instant(j.scheduledAt) && string(j.status) && ['pending', 'processing', 'sent', 'canceled', 'failed'].includes(j.status) && typeof j.attemptCount === 'number' && Number.isInteger(j.attemptCount) && j.attemptCount >= 0 && (j.sentAt === null || instant(j.sentAt)) && instant(j.createdAt)) &&
    value.notifications.every((n: unknown) => object(n) && string(n.id) && string(n.occurrenceId) && string(n.kind) && kinds.includes(n.kind) && string(n.title) && string(n.body) && instant(n.deliveredAt) && ((n.resolvedAt === null && n.resolution === null) || (instant(n.resolvedAt) && string(n.resolution) && ['taken', 'snoozed', 'dismissed', 'superseded', 'expired', 'canceled', 'muted'].includes(n.resolution))));
}

function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('');
}

/** All changes are committed as a single versioned localStorage snapshot. */
export class LocalMedicineRepository implements MedicineRepository, OccurrenceRepository, ReminderService {
  private readonly storage: StoragePort;
  private readonly idFactory: () => string;
  private readonly storageKey: string;
  constructor(storage: StoragePort, idFactory = newId, storageKey = STORAGE_KEY) { this.storage = storage; this.idFactory = idFactory; this.storageKey = storageKey; }

  private read(): LocalScheduleData {
    const raw = this.storage.getItem(this.storageKey);
    if (raw === null) return emptySchedule();
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { throw new Error('Saved medicines could not be read. Your data has not been changed.'); }
    if (isStoredSchedule(parsed) && parsed.version === 1) return { ...parsed, version: 3, notificationsEnabled: true, jobs: [], notifications: [] };
    if (!isReminderData(parsed)) throw new Error('Saved medicines have an unsupported format. Your data has not been changed.');
    if (parsed.version === 2) return { ...parsed, version: 3, notificationsEnabled: true };
    if (typeof parsed.notificationsEnabled !== 'boolean') throw new Error('Saved notification settings have an unsupported format. Your data has not been changed.');
    return { ...parsed, version: 3, notificationsEnabled: parsed.notificationsEnabled };
  }

  private write(data: LocalScheduleData): LocalScheduleData {
    this.storage.setItem(this.storageKey, JSON.stringify(data));
    return data;
  }

  async list() { return this.read().medicines; }
  async listSchedules(medicineId: string) { return this.read().schedules.filter((item) => item.medicineId === medicineId); }

  async load(now: Date): Promise<LocalScheduleData> {
    const saved = this.read();
    const refreshed = reconcileReminderJobs(materializeWindow(saved, now), now.toISOString());
    return refreshed === saved ? saved : this.write(refreshed);
  }

  async save(input: MedicineInput, now: Date, editId?: string): Promise<LocalScheduleData> {
    return this.write(reconcileReminderJobs(saveMedicine(this.read(), input, now, this.idFactory, editId), now.toISOString()));
  }

  async remove(medicineId: string, now: Date): Promise<LocalScheduleData> {
    return this.write(reconcileReminderJobs(deleteMedicine(this.read(), medicineId, now), now.toISOString()));
  }

  async loadSamples(now: Date): Promise<LocalScheduleData> {
    let data = this.read();
    if (data.medicines.some((item) => item.active)) throw new Error('Sample medicines can only be loaded when your medicine list is empty.');
    const samples = [{ name: 'Sample: Vitamin D', time: '09:00' }, { name: 'Sample: Iron Supplement', time: '14:00' }, { name: 'Sample: Vitamin B12', time: '20:00' }];
    for (const item of samples) data = saveMedicine(data, { name: item.name, times: [item.time], recurrence: { type: 'daily' } }, now, this.idFactory);
    return this.write(reconcileReminderJobs(data, now.toISOString()));
  }

  async listForDate(date: string, timezone: string) {
    if (timezone !== appConfig.timezone) throw new Error('The local demo uses Asia/Kolkata.');
    return occurrencesForDate(this.read(), date);
  }

  async markTaken(occurrenceId: string, takenAt: Instant): Promise<LocalScheduleData> {
    const saved = this.read();
    const next = markOccurrenceTaken(saved, occurrenceId, takenAt);
    return next === saved ? saved : this.write(next);
  }

  async processDueReminders(now: Instant): Promise<LocalScheduleData> {
    const saved = this.read();
    const next = processReminderJobs(materializeWindow(saved, new Date(now)), now);
    return next === saved ? saved : this.write(next);
  }

  async setNotificationsEnabled(enabled: boolean, now: Instant): Promise<LocalScheduleData> {
    const saved = this.read();
    const next = setNotificationsEnabled(materializeWindow(saved, new Date(now)), enabled, now);
    return next === saved ? saved : this.write(next);
  }

  async actOnNotification(notificationId: string, action: 'taken' | 'snooze' | 'dismiss', now: Instant): Promise<LocalScheduleData> {
    const saved = this.read();
    const next = actOnNotification(saved, notificationId, action, now);
    return next === saved ? saved : this.write(next);
  }

  /** This intentionally cannot clear normal local medicine data. */
  async resetSimulator(now: Date, seed: boolean): Promise<LocalScheduleData> {
    if (this.storageKey !== SIMULATION_STORAGE_KEY) throw new Error('Reset is only available in the isolated simulator.');
    const data = seed ? saveMedicine(emptySchedule(), { name: 'Sample: Vitamin D', times: ['09:00', '09:30'], recurrence: { type: 'daily' } }, now, this.idFactory) : emptySchedule();
    return this.write(reconcileReminderJobs(data, now.toISOString()));
  }
}
