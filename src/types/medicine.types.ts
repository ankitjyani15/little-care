/** Local calendar date (YYYY-MM-DD); validate at an input/storage boundary. */
export type LocalDate = string;
/** Local wall-clock time (HH:mm, 24-hour); validate at the boundary. */
export type LocalTime = string;
/** UTC ISO 8601 timestamp. */
export type Instant = string;
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // ISO Monday–Sunday

export type Recurrence =
  | { type: 'daily' }
  | { type: 'weekdays'; days: readonly Weekday[] }
  | { type: 'once'; date: LocalDate };

export interface Profile {
  id: string;
  displayName: string;
  timezone: string;
}

export interface Medicine {
  id: string;
  profileId: string;
  name: string;
  active: boolean;
  startDate: LocalDate;
  endDate: LocalDate | null;
  createdAt: Instant;
  updatedAt: Instant;
}

export interface MedicineSchedule {
  id: string;
  medicineId: string;
  time: LocalTime;
  recurrence: Recurrence;
  timezone: string;
  active: boolean;
  effectiveFrom: LocalDate;
  /** A revised schedule starts at this instant; initial schedules start on their local date. */
  effectiveFromAt?: Instant;
  effectiveUntil: LocalDate | null;
  createdAt: Instant;
}

export interface MedicineInput {
  name: string;
  times: LocalTime[];
  recurrence: Recurrence;
}

export interface MedicineEditorData extends MedicineInput {
  id: string;
}

/** Display statuses are derived from time and completion, not persisted. */
export type OccurrenceStatus = 'upcoming' | 'due' | 'taken' | 'overdue';

export interface MedicineOccurrence {
  id: string;
  scheduleId: string;
  medicineId: string;
  /** Name snapshot preserves the historical display after medicine edits. */
  medicineName: string;
  scheduledAt: Instant;
  takenAt: Instant | null;
  canceledAt: Instant | null;
  createdAt: Instant;
  updatedAt: Instant;
}

/** Provider-independent snapshot consumed by scheduling and management. */
export interface ScheduleSnapshot {
  medicines: Medicine[];
  schedules: MedicineSchedule[];
  occurrences: MedicineOccurrence[];
}
