import { appConfig } from '../../config/app.config.ts';
import type { Instant, MedicineOccurrence } from '../../types/medicine.types.ts';
import type { NotificationResolution, ReminderJob, ReminderKind, SimulatedNotification } from '../../types/reminder.types.ts';
import { simulateDelivery } from '../../services/demo/demoNotificationService.ts';
import type { LocalScheduleData } from '../medicines/localSchedule.ts';

const intervalMs = appConfig.followUpMinutes * 60_000;
/** Demo policy: don't replay stale jobs indefinitely or allow old notification actions. */
export const NOTIFICATION_ACTION_TTL_MS = 30 * 60_000;
const addMs = (instant: Instant, ms: number): Instant => new Date(Date.parse(instant) + ms).toISOString();
const expired = (deliveredAt: Instant, now: Instant) => Date.parse(now) - Date.parse(deliveredAt) >= NOTIFICATION_ACTION_TTL_MS;
const jobId = (occurrenceId: string, kind: ReminderKind) => `${occurrenceId}|${kind}`;

function eligible(data: LocalScheduleData, occurrence: MedicineOccurrence): boolean {
  return !occurrence.takenAt && !occurrence.canceledAt && data.medicines.some((m) => m.id === occurrence.medicineId && m.active) && data.schedules.some((s) => s.id === occurrence.scheduleId && s.active);
}

function buildJob(occurrenceId: string, kind: ReminderKind, scheduledAt: Instant, now: Instant, id = jobId(occurrenceId, kind)): ReminderJob {
  return { id, occurrenceId, kind, scheduledAt, status: 'pending', attemptCount: 0, sentAt: null, createdAt: now };
}

function resolve(notification: SimulatedNotification, reason: NotificationResolution, now: Instant): SimulatedNotification {
  return notification.resolvedAt ? notification : { ...notification, resolvedAt: now, resolution: reason };
}

/** Stable automatic job IDs; cancellation is reconciled after every CRUD/completion write. */
export function reconcileReminderJobs(data: LocalScheduleData, now: Instant): LocalScheduleData {
  const occurrences = new Map(data.occurrences.map((o) => [o.id, o]));
  const activeMedicines = new Set(data.medicines.filter((m) => m.active).map((m) => m.id));
  const activeSchedules = new Set(data.schedules.filter((s) => s.active).map((s) => s.id));
  const validIds = new Set(data.occurrences.filter((o) => !o.takenAt && !o.canceledAt && activeMedicines.has(o.medicineId) && activeSchedules.has(o.scheduleId)).map((o) => o.id));
  let changed = false;
  const jobs = data.jobs.map((job) => {
    if (job.status === 'pending' && !validIds.has(job.occurrenceId)) { changed = true; return { ...job, status: 'canceled' as const }; }
    return job;
  });
  const ids = new Set(jobs.map((job) => job.id));
  for (const id of validIds) {
    const occurrence = occurrences.get(id)!;
    for (const kind of ['initial', 'follow-up'] as const) {
      const idForKind = jobId(id, kind);
      if (ids.has(idForKind)) continue;
      const scheduledAt = kind === 'initial' ? occurrence.scheduledAt : addMs(occurrence.scheduledAt, intervalMs);
      jobs.push(buildJob(id, kind, scheduledAt, now)); ids.add(idForKind); changed = true;
    }
  }
  // While muted, skip entire occurrences whose scheduled time has reached us,
  // including a pending follow-up or snooze. Preserve genuinely future first
  // reminders so re-enabling does not require editing the schedule.
  if (!data.notificationsEnabled) {
    const instant = Date.parse(now);
    for (let index = 0; index < jobs.length; index++) {
      const job = jobs[index]!;
      const occurrence = occurrences.get(job.occurrenceId);
      if (job.status === 'pending' && (job.kind === 'snooze' || !occurrence || Date.parse(occurrence.scheduledAt) <= instant)) {
        jobs[index] = { ...job, status: 'canceled' }; changed = true;
      }
    }
  }
  const notifications = data.notifications.map((notification) => {
    if (notification.resolvedAt) return notification;
    if (!validIds.has(notification.occurrenceId)) {
      changed = true;
      return resolve(notification, occurrences.get(notification.occurrenceId)?.takenAt ? 'taken' : 'canceled', now);
    }
    if (!data.notificationsEnabled) { changed = true; return resolve(notification, 'muted', now); }
    if (expired(notification.deliveredAt, now)) { changed = true; return resolve(notification, 'expired', now); }
    return notification;
  });
  return changed ? { ...data, jobs, notifications } : data;
}

/** Single-device demo transaction: a sent job and its notification are persisted together. */
export function processReminderJobs(data: LocalScheduleData, now: Instant): LocalScheduleData {
  const reconciled = reconcileReminderJobs(data, now);
  if (!reconciled.notificationsEnabled) return reconciled;
  const instant = Date.parse(now);
  const due = reconciled.jobs.filter((job) => job.status === 'pending' && Date.parse(job.scheduledAt) <= instant)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.id.localeCompare(b.id));
  if (!due.length) return reconciled;
  const jobs = new Map(reconciled.jobs.map((job) => [job.id, job]));
  let notifications = [...reconciled.notifications];
  const occurrenceMap = new Map(reconciled.occurrences.map((o) => [o.id, o]));
  for (const job of due) {
    const occurrence = occurrenceMap.get(job.occurrenceId);
    const latestJob = jobs.get(job.id);
    if (!latestJob || latestJob.status !== 'pending') continue;
    const tooLate = instant - Date.parse(job.scheduledAt) >= intervalMs;
    const initialSent = jobs.get(jobId(job.occurrenceId, 'initial'))?.status === 'sent';
    // If the app was closed past the initial reminder window, don't deliver a stale initial or an ungrounded follow-up.
    if (!occurrence || !eligible(reconciled, occurrence) || tooLate || (job.kind === 'follow-up' && !initialSent)) {
      jobs.set(job.id, { ...job, status: 'canceled' }); continue;
    }
    if (!notifications.some((item) => item.id === job.id)) {
      notifications = notifications.map((item) => item.occurrenceId === job.occurrenceId ? resolve(item, 'superseded', now) : item);
      notifications.push(simulateDelivery(job, occurrence, now));
    }
    jobs.set(job.id, { ...job, status: 'sent', sentAt: now, attemptCount: job.attemptCount + 1 });
  }
  return { ...reconciled, jobs: [...jobs.values()], notifications };
}

/** Before unmuting, reconcile the still-muted interval to skip all elapsed occurrences. */
export function setNotificationsEnabled(data: LocalScheduleData, enabled: boolean, now: Instant): LocalScheduleData {
  if (data.notificationsEnabled === enabled) return reconcileReminderJobs(data, now);
  const reconciled = enabled ? reconcileReminderJobs(data, now) : data;
  return reconcileReminderJobs({ ...reconciled, notificationsEnabled: enabled }, now);
}

/** Idempotent per occurrence. Card completion may resolve a past-due occurrence even after a schedule edit. */
export function markOccurrenceTaken(data: LocalScheduleData, occurrenceId: string, now: Instant): LocalScheduleData {
  const occurrence = data.occurrences.find((item) => item.id === occurrenceId);
  if (!occurrence || occurrence.canceledAt) throw new Error('This scheduled occurrence is no longer available.');
  if (occurrence.takenAt) return reconcileReminderJobs(data, now);
  if (Date.parse(now) < Date.parse(occurrence.scheduledAt)) throw new Error('This medicine is not due yet.');
  return reconcileReminderJobs({ ...data, occurrences: data.occurrences.map((item) => item.id === occurrenceId ? { ...item, takenAt: now, updatedAt: now } : item) }, now);
}

/** Actions reference the actual persisted simulated delivery, never a medicine-wide ID. */
export function actOnNotification(data: LocalScheduleData, notificationId: string, action: 'taken' | 'snooze' | 'dismiss', now: Instant): LocalScheduleData {
  const notification = data.notifications.find((item) => item.id === notificationId);
  if (!notification) throw new Error('This reminder is no longer available.');
  if (notification.resolvedAt) return data; // duplicate click is a no-op
  if (!data.notificationsEnabled) return reconcileReminderJobs(data, now);
  if (Date.parse(now) < Date.parse(notification.deliveredAt) || expired(notification.deliveredAt, now)) throw new Error('This reminder has expired. Check your schedule instead.');
  const occurrence = data.occurrences.find((item) => item.id === notification.occurrenceId);
  if (!occurrence || !eligible(data, occurrence)) throw new Error('This scheduled occurrence is no longer available.');
  if (action === 'taken') return markOccurrenceTaken(data, occurrence.id, now);
  if (action === 'dismiss') return { ...data, notifications: data.notifications.map((item) => item.id === notificationId ? resolve(item, 'dismissed', now) : item) };
  // A user-requested snooze replaces the pending automatic follow-up, so near-identical reminders never stack.
  const reconciled = reconcileReminderJobs(data, now);
  const existingSnooze = reconciled.jobs.some((job) => job.occurrenceId === occurrence.id && job.kind === 'snooze' && job.status === 'pending');
  const jobs = reconciled.jobs.map((job) => job.occurrenceId === occurrence.id && job.kind === 'follow-up' && job.status === 'pending' ? { ...job, status: 'canceled' as const } : job);
  if (!existingSnooze) jobs.push(buildJob(occurrence.id, 'snooze', addMs(now, intervalMs), now, `${occurrence.id}|snooze|${now}`));
  return { ...reconciled, jobs, notifications: reconciled.notifications.map((item) => item.occurrenceId === occurrence.id ? resolve(item, 'snoozed', now) : item) };
}

export function activeNotifications(data: Pick<LocalScheduleData, 'notifications' | 'notificationsEnabled'>): SimulatedNotification[] {
  return data.notificationsEnabled ? data.notifications.filter((item) => !item.resolvedAt).sort((a, b) => a.deliveredAt.localeCompare(b.deliveredAt) || a.id.localeCompare(b.id)) : [];
}
