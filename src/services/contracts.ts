import type { Instant, LocalDate, Medicine, MedicineInput, MedicineOccurrence, MedicineSchedule, ScheduleSnapshot } from '../types/medicine.types.ts';
import type { ReminderNotification, ReminderSnapshot } from '../types/reminder.types.ts';

export interface Clock {
  now(): Date;
}

export interface MedicineRepository {
  list(): Promise<readonly Medicine[]>;
  listSchedules(medicineId: string): Promise<readonly MedicineSchedule[]>;
  load(now: Date): Promise<ScheduleSnapshot>;
  save(input: MedicineInput, now: Date, editId?: string): Promise<ScheduleSnapshot>;
  remove(medicineId: string, now: Date): Promise<ScheduleSnapshot>;
}

export interface OccurrenceRepository {
  listForDate(date: LocalDate, timezone: string): Promise<readonly MedicineOccurrence[]>;
  markTaken(occurrenceId: string, takenAt: Instant): Promise<ReminderSnapshot>;
}

export interface ReminderService {
  processDueReminders(now: Instant): Promise<ReminderSnapshot>;
  setNotificationsEnabled(enabled: boolean, now: Instant): Promise<ReminderSnapshot>;
  actOnNotification(notificationId: string, action: 'taken' | 'snooze' | 'dismiss', now: Instant): Promise<ReminderSnapshot>;
}

export interface NotificationService {
  deliver(notification: ReminderNotification): Promise<void>;
}
