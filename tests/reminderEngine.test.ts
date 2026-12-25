import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptySchedule, saveMedicine, deleteMedicine, scheduleView } from '../src/features/medicines/localSchedule.ts';
import { getDailyProgress } from '../src/features/medicines/homePreview.ts';
import { activeNotifications, actOnNotification, markOccurrenceTaken, processReminderJobs, reconcileReminderJobs, setNotificationsEnabled } from '../src/features/reminders/reminderEngine.ts';
import { ManualClock } from '../src/services/demo/clock.ts';
import { LocalMedicineRepository, SIMULATION_STORAGE_KEY, STORAGE_KEY } from '../src/services/demo/localMedicineRepository.ts';
import type { MedicineInput } from '../src/types/medicine.types.ts';

const start = new Date('2026-12-24T03:29:00.000Z'); // 08:59 Kolkata
const initialAt = '2026-12-24T03:30:00.000Z';
const followAt = '2026-12-24T03:40:00.000Z';
const ids = () => { let n = 0; return () => `id-${++n}`; };
const input = (times = ['09:00']): MedicineInput => ({ name: 'Sample: Medicine', times, recurrence: { type: 'daily' } });
const fixture = (times = ['09:00']) => reconcileReminderJobs(saveMedicine(emptySchedule(), input(times), start, ids()), start.toISOString());
const storage = () => { const entries = new Map<string, string>(); return { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); } }; };
const todayId = (data: ReturnType<typeof fixture>) => data.occurrences.find((item) => item.scheduledAt === initialAt)!.id;

test('per-occurrence initial and follow-up have stable IDs and due times; repeated reconciliation creates none', () => {
  const data = fixture(); const id = todayId(data);
  const jobs = data.jobs.filter((job) => job.occurrenceId === id);
  assert.deepEqual(jobs.map((job) => [job.kind, job.scheduledAt]), [['initial', initialAt], ['follow-up', followAt]]);
  assert.equal(new Set(data.jobs.map((job) => job.id)).size, 4);
  assert.equal(reconcileReminderJobs(data, start.toISOString()), data);
});

test('initial is delivered at scheduled time exactly once with centralized affectionate text', () => {
  const data = fixture();
  assert.equal(processReminderJobs(data, '2026-12-24T03:29:59.999Z'), data);
  const delivered = processReminderJobs(data, initialAt);
  assert.equal(delivered.notifications.length, 1);
  assert.equal(delivered.notifications[0]?.title, 'Lakshu ❤️');
  assert.equal(delivered.notifications[0]?.body, "It's time to take your Sample: Medicine.");
  assert.equal(delivered.notifications[0]?.kind, 'initial');
  const again = processReminderJobs(delivered, initialAt);
  assert.equal(again, delivered);
  assert.equal(delivered.jobs.find((job) => job.id === delivered.notifications[0]?.id)?.attemptCount, 1);
});

test('one follow-up at ten minutes, superseding the first, and no indefinite repeats', () => {
  const first = processReminderJobs(fixture(), initialAt);
  assert.equal(processReminderJobs(first, '2026-12-24T03:39:59.999Z').notifications.length, 1);
  const second = processReminderJobs(first, followAt);
  assert.equal(second.notifications.length, 2);
  assert.equal(second.notifications[0]?.resolution, 'superseded');
  assert.equal(activeNotifications(second)[0]?.title, 'Ladduu 🥺❤️');
  assert.match(activeNotifications(second)[0]?.body ?? '', /lelo na/);
  assert.equal(processReminderJobs(second, '2026-12-24T04:10:00Z').notifications.length, 2);
  assert.equal(processReminderJobs(second, followAt), second);
});

test('marking taken immediately before follow-up cancels it and updates daily progress; duplicate Taken is safe', () => {
  const first = processReminderJobs(fixture(), initialAt);
  const id = todayId(first);
  const takenAt = '2026-12-24T03:39:59.999Z';
  const marked = markOccurrenceTaken(first, id, takenAt);
  assert.equal(marked.occurrences.find((o) => o.id === id)?.takenAt, takenAt);
  assert.equal(marked.jobs.find((j) => j.occurrenceId === id && j.kind === 'follow-up')?.status, 'canceled');
  assert.equal(activeNotifications(marked).length, 0);
  assert.equal(processReminderJobs(marked, followAt).notifications.length, 1);
  assert.equal(markOccurrenceTaken(marked, id, followAt), marked);
  assert.equal(getDailyProgress(scheduleView(marked, '2026-12-24', new Date(followAt))).allTaken, true);
  assert.equal(getDailyProgress(scheduleView(marked, '2026-12-25', new Date(followAt))).taken, 0);
});

test('taken at due time before dispatch suppresses initial and automatic follow-up', () => {
  const data = fixture(); const marked = markOccurrenceTaken(data, todayId(data), initialAt);
  assert.equal(processReminderJobs(marked, followAt).notifications.length, 0);
  assert.throws(() => markOccurrenceTaken(data, todayId(data), start.toISOString()), /not due/);
  assert.throws(() => markOccurrenceTaken(data, 'invalid', initialAt), /no longer available/);
});

test('notification Taken acts on only its specific occurrence and does not complete another daily time', () => {
  const data = processReminderJobs(fixture(['09:00', '09:30']), initialAt);
  const notification = activeNotifications(data)[0]!;
  const next = actOnNotification(data, notification.id, 'taken', initialAt);
  assert.equal(next.occurrences.filter((item) => !!item.takenAt).length, 1);
  assert.equal(next.notifications[0]?.resolution, 'taken');
  assert.equal(actOnNotification(next, notification.id, 'taken', initialAt), next);
  assert.equal(getDailyProgress(scheduleView(next, '2026-12-24', new Date(initialAt))).taken, 1);
  assert.equal(getDailyProgress(scheduleView(next, '2026-12-24', new Date(initialAt))).total, 2);
  const second = processReminderJobs(next, '2026-12-24T04:00:00Z');
  assert.equal(activeNotifications(second).length, 1);
  assert.notEqual(activeNotifications(second)[0]?.occurrenceId, notification.occurrenceId);
});

test('snooze replaces pending automatic follow-up at same time; repeated action is idempotent', () => {
  const first = processReminderJobs(fixture(), initialAt);
  const notification = activeNotifications(first)[0]!;
  const snoozed = actOnNotification(first, notification.id, 'snooze', initialAt);
  const id = todayId(first);
  assert.equal(snoozed.jobs.find((j) => j.occurrenceId === id && j.kind === 'follow-up')?.status, 'canceled');
  assert.equal(snoozed.jobs.filter((j) => j.occurrenceId === id && j.status === 'pending').length, 1);
  assert.equal(snoozed.jobs.find((j) => j.kind === 'snooze')?.scheduledAt, followAt);
  assert.equal(actOnNotification(snoozed, notification.id, 'snooze', addSeconds(initialAt, 1)), snoozed);
  const due = processReminderJobs(snoozed, followAt);
  assert.equal(due.notifications.length, 2);
  assert.equal(activeNotifications(due)[0]?.kind, 'snooze');
  assert.equal(processReminderJobs(due, '2026-12-24T03:50:00Z').notifications.length, 2);
  const resnoozed = actOnNotification(due, activeNotifications(due)[0]!.id, 'snooze', followAt);
  assert.equal(processReminderJobs(resnoozed, '2026-12-24T03:50:00Z').notifications.length, 3);
});

function addSeconds(value: string, seconds: number) { return new Date(Date.parse(value) + seconds * 1000).toISOString(); }

test('snoozing after a delay prevents near-duplicate automatic reminder; taken cancels outstanding snooze', () => {
  const data = processReminderJobs(fixture(), initialAt);
  const requested = actOnNotification(data, activeNotifications(data)[0]!.id, 'snooze', '2026-12-24T03:31:00Z');
  assert.equal(processReminderJobs(requested, followAt).notifications.length, 1);
  const marked = markOccurrenceTaken(requested, todayId(data), followAt);
  assert.equal(processReminderJobs(marked, '2026-12-24T03:41:00Z').notifications.length, 1);
});

test('dismissing is not completion and still permits one automatic follow-up', () => {
  const data = processReminderJobs(fixture(), initialAt);
  const dismissed = actOnNotification(data, activeNotifications(data)[0]!.id, 'dismiss', initialAt);
  assert.equal(dismissed.occurrences.filter((o) => o.takenAt).length, 0);
  assert.equal(activeNotifications(dismissed).length, 0);
  assert.equal(activeNotifications(processReminderJobs(dismissed, followAt))[0]?.kind, 'follow-up');
});

test('late reopen skips stale initial and avoids a follow-up if initial was never delivered', () => {
  const late = processReminderJobs(fixture(), followAt);
  assert.equal(late.notifications.length, 0);
  assert.equal(late.jobs.filter((j) => j.occurrenceId === todayId(late) && j.status === 'canceled').length, 2);
});

test('unknown and expired notification actions are rejected; resolved duplicate is harmless', () => {
  const data = processReminderJobs(fixture(), initialAt);
  assert.throws(() => actOnNotification(data, 'missing', 'taken', initialAt), /no longer available/);
  const notification = activeNotifications(data)[0]!;
  assert.throws(() => actOnNotification(data, notification.id, 'taken', '2026-12-24T04:00:00Z'), /expired/);
  const expired = processReminderJobs(data, '2026-12-24T04:00:00Z');
  assert.equal(activeNotifications(expired).length, 0);
  assert.equal(actOnNotification(expired, notification.id, 'taken', '2026-12-24T04:00:00Z'), expired);
});

test('editing and deletion cancel old pending reminder jobs and do not dispatch for inactive schedules', () => {
  const idFactory = ids();
  const saved = reconcileReminderJobs(saveMedicine(emptySchedule(), input(), start, idFactory), start.toISOString());
  const medId = saved.medicines[0]!.id;
  const id = todayId(saved);
  const edited = reconcileReminderJobs(saveMedicine(saved, input(['09:30']), start, idFactory, medId), start.toISOString());
  assert.equal(edited.jobs.filter((job) => job.occurrenceId === id && job.status === 'canceled').length, 2);
  assert.equal(processReminderJobs(edited, initialAt).notifications.length, 0);
  const removed = reconcileReminderJobs(deleteMedicine(edited, medId, start), start.toISOString());
  assert.equal(processReminderJobs(removed, '2026-12-24T04:00:00Z').notifications.length, 0);
});

test('snooze crossing Kolkata midnight preserves original occurrence and does not mark new day taken', () => {
  const lateStart = new Date('2026-12-24T18:24:00Z'); // 23:54
  const data = reconcileReminderJobs(saveMedicine(emptySchedule(), input(['23:55']), lateStart, ids()), lateStart.toISOString());
  const first = processReminderJobs(data, '2026-12-24T18:25:00Z');
  const notification = activeNotifications(first)[0]!;
  const snoozed = actOnNotification(first, notification.id, 'snooze', '2026-12-24T18:25:00Z');
  const next = processReminderJobs(snoozed, '2026-12-24T18:35:00Z');
  const after = activeNotifications(next)[0]!;
  assert.equal(after.occurrenceId, notification.occurrenceId);
  const taken = actOnNotification(next, after.id, 'taken', '2026-12-24T18:35:00Z');
  assert.equal(getDailyProgress(scheduleView(taken, '2026-12-24', new Date('2026-12-24T18:35Z'))).taken, 1);
  assert.equal(getDailyProgress(scheduleView(taken, '2026-12-25', new Date('2026-12-24T18:35Z'))).taken, 0);
});

test('persisted simulated delivery survives reload without duplicates, and v1 saved schedules migrate', async () => {
  const disk = storage(); const data = fixture();
  disk.setItem(STORAGE_KEY, JSON.stringify({ version: 1, medicines: data.medicines, schedules: data.schedules, occurrences: data.occurrences }));
  const repo = new LocalMedicineRepository(disk, ids());
  const first = await repo.processDueReminders(initialAt);
  assert.equal(first.version, 3);
  assert.equal(first.notificationsEnabled, true);
  assert.equal(first.notifications.length, 1);
  const reopened = new LocalMedicineRepository(disk, ids());
  assert.deepEqual(await reopened.processDueReminders(initialAt), first);
  const marked = await reopened.actOnNotification(first.notifications[0]!.id, 'taken', initialAt);
  assert.equal((await reopened.processDueReminders(followAt)).notifications.length, 1);
  assert.equal(marked.occurrences.find((item) => item.id === todayId(data))?.takenAt, initialAt);
});

test('simulator reset cannot change normal data, and manual clock advances deterministically', async () => {
  const disk = storage(); const normal = new LocalMedicineRepository(disk, ids());
  await normal.save(input(), start);
  const before = disk.getItem(STORAGE_KEY);
  const simulator = new LocalMedicineRepository(disk, ids(), SIMULATION_STORAGE_KEY);
  const clock = new ManualClock(start);
  await simulator.resetSimulator(clock.now(), true);
  clock.advanceMinutes(1);
  assert.equal((await simulator.processDueReminders(clock.now().toISOString())).notifications.length, 1);
  await simulator.resetSimulator(start, false);
  assert.equal((await simulator.load(start)).medicines.length, 0);
  assert.equal(disk.getItem(STORAGE_KEY), before);
  await assert.rejects(normal.resetSimulator(start, false), /isolated simulator/);
  assert.throws(() => clock.set(start), /move forward/);
  clock.reset(start); assert.equal(clock.now().toISOString(), start.toISOString());
});

test('mute before a due time suppresses both automatic reminders, without changing occurrence status or future jobs', () => {
  const muted = setNotificationsEnabled(fixture(['09:00', '09:30']), false, start.toISOString());
  const due = processReminderJobs(muted, initialAt);
  assert.equal(due.notificationsEnabled, false);
  assert.equal(due.notifications.length, 0);
  assert.equal(due.jobs.filter((j) => j.occurrenceId === todayId(due) && j.status === 'canceled').length, 2);
  assert.equal(scheduleView(due, '2026-12-24', new Date(initialAt))[0]?.status, 'due');
  const enabled = setNotificationsEnabled(due, true, followAt);
  assert.equal(processReminderJobs(enabled, followAt).notifications.length, 0);
  assert.equal(processReminderJobs(enabled, '2026-12-24T04:00:00Z').notifications.length, 1);
});

test('muting a visible reminder resolves it, cancels follow-up and does not mark medicine taken', () => {
  const first = processReminderJobs(fixture(), initialAt);
  const muted = setNotificationsEnabled(first, false, addSeconds(initialAt, 1));
  assert.equal(muted.notifications[0]?.resolution, 'muted');
  assert.equal(activeNotifications(muted).length, 0);
  assert.equal(muted.occurrences.some((o) => o.takenAt), false);
  assert.equal(actOnNotification(muted, first.notifications[0]!.id, 'snooze', initialAt), muted);
  const enabled = setNotificationsEnabled(muted, true, addSeconds(initialAt, 2));
  assert.equal(processReminderJobs(enabled, followAt).notifications.length, 1);
});

test('mute cancels a pending snooze while leaving manual completion available', () => {
  const first = processReminderJobs(fixture(), initialAt);
  const snoozed = actOnNotification(first, first.notifications[0]!.id, 'snooze', initialAt);
  const muted = setNotificationsEnabled(snoozed, false, addSeconds(initialAt, 5));
  assert.equal(muted.jobs.find((j) => j.kind === 'snooze')?.status, 'canceled');
  const marked = markOccurrenceTaken(muted, todayId(muted), followAt);
  assert.equal(marked.occurrences.find((o) => o.id === todayId(marked))?.takenAt, followAt);
  assert.equal(marked.notificationsEnabled, false);
});

test('turning off and back on before a future due time preserves the next reminder', () => {
  const muted = setNotificationsEnabled(fixture(), false, start.toISOString());
  const enabled = setNotificationsEnabled(muted, true, '2026-12-24T03:29:30Z');
  assert.equal(processReminderJobs(enabled, initialAt).notifications.length, 1);
  assert.equal(setNotificationsEnabled(enabled, true, '2026-12-24T03:29:40Z'), enabled);
});

test('muted preference survives reload and closed interval, and unmute skips elapsed occurrences', async () => {
  const disk = storage();
  const repo = new LocalMedicineRepository(disk, ids());
  await repo.save(input(['09:00', '09:30']), start);
  await repo.setNotificationsEnabled(false, start.toISOString());
  const reopened = new LocalMedicineRepository(disk, ids());
  const loaded = await reopened.load(start);
  assert.equal(loaded.notificationsEnabled, false);
  const enabled = await reopened.setNotificationsEnabled(true, '2026-12-24T03:31:00Z');
  assert.equal(enabled.notificationsEnabled, true);
  assert.equal((await reopened.processDueReminders('2026-12-24T03:31:00Z')).notifications.length, 0);
  assert.equal((await reopened.processDueReminders('2026-12-24T04:00:00Z')).notifications.length, 1);
});

test('v2 migration preserves the delivery ledger and completion; malformed v3 setting is not overwritten', async () => {
  const disk = storage();
  const delivered = processReminderJobs(fixture(), initialAt);
  const completed = markOccurrenceTaken(delivered, todayId(delivered), initialAt);
  const { notificationsEnabled: _preference, ...oldData } = completed;
  assert.equal(_preference, true);
  disk.setItem(STORAGE_KEY, JSON.stringify({ ...oldData, version: 2 }));
  const repo = new LocalMedicineRepository(disk, ids());
  const loaded = await repo.load(new Date(initialAt));
  assert.equal(loaded.version, 3);
  assert.equal(loaded.notificationsEnabled, true);
  assert.deepEqual(loaded.notifications, completed.notifications);
  assert.deepEqual(loaded.occurrences, completed.occurrences);
  const invalid = JSON.stringify({ ...loaded, notificationsEnabled: 'off' });
  disk.setItem(STORAGE_KEY, invalid);
  await assert.rejects(repo.setNotificationsEnabled(false, followAt), /unsupported format/);
  assert.equal(disk.getItem(STORAGE_KEY), invalid);
});
