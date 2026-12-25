import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CloudMedicineRepository, parseCloudSnapshot, type RpcPort } from '../src/services/supabase/cloudMedicineRepository.ts';

const owner = 'fictional-owner';
const instant = '2026-12-25T03:30:00+00:00';
const raw = {
  notificationsEnabled: false,
  medicines: [{ id: 'm', profile_id: owner, name: 'Sample only', is_active: true, start_date: '2026-12-25',
    end_date: null, created_at: instant, updated_at: instant }],
  schedules: [{ id: 's', profile_id: owner, medicine_id: 'm', reminder_time: '09:00:00', recurrence_type: 'weekdays',
    selected_days: [1, 5], scheduled_date: null, timezone: 'Asia/Kolkata', is_active: true,
    effective_from: '2026-12-25', effective_from_at: null, effective_until: null, created_at: instant }],
  occurrences: [{ id: 'o', profile_id: owner, medicine_id: 'm', schedule_id: 's', medicine_name: 'Sample only',
    scheduled_at: instant, taken_at: null, canceled_at: null, created_at: instant, updated_at: instant }],
};
const now = new Date('2026-12-25T04:00:00Z');

test('cloud snapshot maps server rows, times and preference without simulated reminders', () => {
  const snapshot = parseCloudSnapshot(raw, owner);
  assert.equal(snapshot.notificationsEnabled, false);
  assert.equal(snapshot.schedules[0]?.time, '09:00');
  assert.deepEqual(snapshot.schedules[0]?.recurrence, { type: 'weekdays', days: [1, 5] });
  assert.equal(snapshot.occurrences[0]?.scheduledAt, '2026-12-25T03:30:00.000Z');
  assert.deepEqual(snapshot.jobs, []);
  assert.deepEqual(snapshot.notifications, []);
});

test('cloud snapshot rejects other owners and malformed responses', () => {
  assert.throws(() => parseCloudSnapshot(raw, 'different-owner'), /profile/);
  assert.throws(() => parseCloudSnapshot({ ...raw, notificationsEnabled: null }, owner));
  assert.throws(() => parseCloudSnapshot({ ...raw, schedules: [{ ...raw.schedules[0], reminder_time: 'bad' }] }, owner));
});

test('cloud operations do not send owner ID or device clock authority', async () => {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const rpc: RpcPort = async (name, args) => { calls.push([name, args]); return { data: raw, error: null }; };
  const repo = new CloudMedicineRepository(rpc, owner, () => 'request-uuid');
  await repo.processDueReminders(now.toISOString());
  await repo.save({ name: ' Sample only ', times: ['09:00'], recurrence: { type: 'weekdays', days: [5, 1] } }, now, 'm');
  await repo.markTaken('o', now.toISOString());
  await repo.setNotificationsEnabled(false, now.toISOString());
  await repo.remove('m', now);
  assert.deepEqual(calls, [
    ['lc_load', undefined],
    ['lc_save', { p_request_id: 'request-uuid', p_edit_id: 'm', p_name: 'Sample only', p_times: ['09:00'],
      p_recurrence: 'weekdays', p_days: [1, 5], p_date: null }],
    ['lc_take', { p_occurrence_id: 'o' }],
    ['lc_set_notifications', { p_enabled: false }],
    ['lc_remove', { p_medicine_id: 'm' }],
  ]);
});

test('cloud failed saves retry identical request ID, and successful operations are serialized', async () => {
  let counter = 0;
  const requestIds: unknown[] = [];
  let active = 0, maxActive = 0;
  const rpc: RpcPort = async (name, args) => {
    active++; maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    if (name === 'lc_save') {
      requestIds.push(args?.p_request_id);
      if (requestIds.length === 1) return { data: null, error: { code: 'network' } };
    }
    return { data: raw, error: null };
  };
  const repo = new CloudMedicineRepository(rpc, owner, () => 'request-' + ++counter);
  const input = { name: 'Sample only', times: ['09:00'], recurrence: { type: 'daily' as const } };
  await assert.rejects(repo.save(input, now), /Could not sync/);
  await Promise.all([repo.save(input, now), repo.processDueReminders(now.toISOString())]);
  await repo.save(input, now);
  assert.deepEqual(requestIds, ['request-1', 'request-1', 'request-2']);
  assert.equal(maxActive, 1);
});

test('cloud access failures and missing migration are reported without local fallback', async () => {
  for (const code of ['42501', 'PGRST202']) {
    const repo = new CloudMedicineRepository(async () => ({ data: null, error: { code } }), owner);
    await assert.rejects(repo.processDueReminders(now.toISOString()), code === '42501' ? /Private access/ : /setup is incomplete/);
    await assert.rejects(repo.actOnNotification('o', 'taken', now.toISOString()), /not connected/);
  }
});
