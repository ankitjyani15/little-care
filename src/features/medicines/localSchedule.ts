import { appConfig } from '../../config/app.config.ts';
import type { Instant, LocalDate, Medicine, MedicineEditorData, MedicineInput, MedicineOccurrence, MedicineSchedule, OccurrenceStatus, ScheduleSnapshot } from '../../types/medicine.types.ts';
import { addCalendarDays, localDate, localTime, scheduledInstant, weekdayOf } from '../../utils/calendar.ts';
import { validateMedicine } from './medicineValidation.ts';
import type { MedicinePreview } from './homePreview.ts';
import type { ReminderSnapshot } from '../../types/reminder.types.ts';

export interface LocalScheduleData extends ReminderSnapshot {
  version: 3;
}

export const emptySchedule = (): LocalScheduleData => ({ version: 3, notificationsEnabled: true, medicines: [], schedules: [], occurrences: [], jobs: [], notifications: [] });
const profileId = 'local-demo-profile';

export function occursOn(schedule: MedicineSchedule, date: LocalDate): boolean {
  if (!schedule.active || date < schedule.effectiveFrom || (schedule.effectiveUntil && date > schedule.effectiveUntil)) return false;
  const recurrence = schedule.recurrence;
  return recurrence.type === 'daily' || (recurrence.type === 'once' ? recurrence.date === date : recurrence.days.includes(weekdayOf(date)));
}

/** Materialize today's and tomorrow's occurrence identities without touching history. */
export function materializeWindow(data: LocalScheduleData, now: Date): LocalScheduleData {
  const today = localDate(now);
  const dates = [today, addCalendarDays(today, 1)];
  const occurrences = [...data.occurrences];
  const existing = new Set(occurrences.map((item) => item.id));
  const completed = new Set(occurrences.filter((item) => item.takenAt).map((item) => `${item.medicineId}|${item.scheduledAt}`));
  const medicines = new Map(data.medicines.filter((item) => item.active).map((item) => [item.id, item]));
  const instant = now.toISOString();
  for (const schedule of data.schedules) {
    const medicine = medicines.get(schedule.medicineId);
    if (!medicine) continue;
    for (const date of dates) {
      if (date < medicine.startDate || (medicine.endDate && date > medicine.endDate) || !occursOn(schedule, date)) continue;
      const scheduledAt = scheduledInstant(date, schedule.time, schedule.timezone);
      if (schedule.effectiveFromAt && scheduledAt < schedule.effectiveFromAt) continue;
      const id = `${schedule.id}:${scheduledAt}`;
      if (existing.has(id) || completed.has(`${medicine.id}|${scheduledAt}`)) continue;
      existing.add(id);
      occurrences.push({ id, scheduleId: schedule.id, medicineId: medicine.id, medicineName: medicine.name, scheduledAt, takenAt: null, canceledAt: null, createdAt: instant, updatedAt: instant });
    }
  }
  return occurrences.length === data.occurrences.length ? data : { ...data, occurrences };
}

export function saveMedicine(data: LocalScheduleData, input: MedicineInput, now: Date, idFactory: () => string, editId?: string): LocalScheduleData {
  const date = localDate(now);
  const errors = validateMedicine(input, date);
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  const current = materializeWindow(data, now);
  const instant = now.toISOString();
  const existing = editId ? current.medicines.find((item) => item.id === editId && item.active) : undefined;
  if (editId && !existing) throw new Error('This medicine could not be found.');
  const medicineId = existing?.id ?? idFactory();
  const medicine: Medicine = existing ? { ...existing, name: input.name.trim(), updatedAt: instant } : {
    id: medicineId, profileId, name: input.name.trim(), active: true, startDate: date, endDate: null, createdAt: instant, updatedAt: instant,
  };
  const newSchedules: MedicineSchedule[] = [...input.times].sort().map((time) => ({
    id: idFactory(), medicineId, time, recurrence: input.recurrence, timezone: appConfig.timezone,
    active: true, effectiveFrom: date, ...(existing ? { effectiveFromAt: instant } : {}), effectiveUntil: null, createdAt: instant,
  }));
  const oldSchedules = current.schedules.map((schedule) => schedule.medicineId === medicineId && schedule.active ? { ...schedule, active: false, effectiveUntil: date } : schedule);
  const occurrences = current.occurrences.map((item) => item.medicineId === medicineId && !item.takenAt && !item.canceledAt && item.scheduledAt >= instant
    ? { ...item, canceledAt: instant, updatedAt: instant } : item);
  return materializeWindow({ ...current, medicines: existing ? current.medicines.map((item) => item.id === medicineId ? medicine : item) : [...current.medicines, medicine], schedules: [...oldSchedules, ...newSchedules], occurrences }, now);
}

export function deleteMedicine(data: LocalScheduleData, medicineId: string, now: Date): LocalScheduleData {
  const current = materializeWindow(data, now);
  const today = localDate(now);
  const instant = now.toISOString();
  if (!current.medicines.some((item) => item.id === medicineId && item.active)) throw new Error('This medicine could not be found.');
  return { ...current,
    medicines: current.medicines.map((item) => item.id === medicineId ? { ...item, active: false, endDate: today, updatedAt: instant } : item),
    schedules: current.schedules.map((item) => item.medicineId === medicineId && item.active ? { ...item, active: false, effectiveUntil: today } : item),
    occurrences: current.occurrences.map((item) => item.medicineId === medicineId && !item.takenAt && !item.canceledAt && localDate(new Date(item.scheduledAt)) >= today ? { ...item, canceledAt: instant, updatedAt: instant } : item),
  };
}

export function activeEditors(data: ScheduleSnapshot): MedicineEditorData[] {
  return data.medicines.filter((item) => item.active).flatMap((medicine) => {
    const schedules = data.schedules.filter((item) => item.active && item.medicineId === medicine.id);
    const first = schedules[0];
    return first ? [{ id: medicine.id, name: medicine.name, times: schedules.map((item) => item.time).sort(), recurrence: first.recurrence }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function occurrencesForDate(data: ScheduleSnapshot, date: LocalDate): MedicineOccurrence[] {
  return data.occurrences.filter((item) => !item.canceledAt && localDate(new Date(item.scheduledAt)) === date).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.id.localeCompare(b.id));
}

export function occurrenceStatus(occurrence: MedicineOccurrence, now: Instant): OccurrenceStatus {
  if (occurrence.takenAt) return 'taken';
  const elapsed = Date.parse(now) - Date.parse(occurrence.scheduledAt);
  return elapsed < 0 ? 'upcoming' : elapsed < appConfig.followUpMinutes * 60_000 ? 'due' : 'overdue';
}

export function scheduleView(data: ScheduleSnapshot, date: LocalDate, now: Date): MedicinePreview[] {
  const activeIds = new Set(data.medicines.filter((item) => item.active).map((item) => item.id));
  return occurrencesForDate(data, date).map((occurrence) => ({
    id: occurrence.id, medicineId: activeIds.has(occurrence.medicineId) ? occurrence.medicineId : undefined,
    name: occurrence.medicineName, time: localTime(new Date(occurrence.scheduledAt)), status: occurrenceStatus(occurrence, now.toISOString()),
    ...(occurrence.takenAt ? { takenTime: localTime(new Date(occurrence.takenAt)) } : {}),
  }));
}
