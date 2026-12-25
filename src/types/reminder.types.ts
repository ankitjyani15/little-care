import type { Instant, ScheduleSnapshot } from './medicine.types.ts';

export type ReminderKind = 'initial' | 'follow-up' | 'snooze';
export type ReminderJobStatus = 'pending' | 'processing' | 'sent' | 'canceled' | 'failed';

export interface ReminderJob {
  id: string;
  occurrenceId: string;
  kind: ReminderKind;
  scheduledAt: Instant;
  status: ReminderJobStatus;
  attemptCount: number;
  sentAt: Instant | null;
  createdAt: Instant;
}

export interface ReminderNotification {
  occurrenceId: string;
  title: string;
  body: string;
  kind: ReminderKind;
}

export type NotificationResolution = 'taken' | 'snoozed' | 'dismissed' | 'superseded' | 'expired' | 'canceled' | 'muted';

/** Persisted in-app delivery only. This is not a browser/Android push notification. */
export interface SimulatedNotification extends ReminderNotification {
  id: string;
  deliveredAt: Instant;
  resolvedAt: Instant | null;
  resolution: NotificationResolution | null;
}

export interface ReminderSnapshot extends ScheduleSnapshot {
  notificationsEnabled: boolean;
  jobs: ReminderJob[];
  notifications: SimulatedNotification[];
}

export type NotificationAction = 'taken' | 'snooze' | 'open';
export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';
