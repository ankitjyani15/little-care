import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDailyProgress, getPreview, sortPreview, todayPreview, tomorrowPreview } from '../src/features/medicines/homePreview.ts';
import { formatReminderTime, getCalendarLabels, getGreeting } from '../src/utils/displayDate.ts';

test('fixture displays all four medicine states and tomorrow is read-only upcoming', () => {
  assert.deepEqual(new Set(todayPreview.map((item) => item.status)), new Set(['taken', 'overdue', 'due', 'upcoming']));
  assert.ok(tomorrowPreview.every((item) => item.status === 'upcoming'));
  assert.equal(new Set([...todayPreview, ...tomorrowPreview].map((item) => item.id)).size, 8);
});

test('display sorting is chronological and preserves the original array', () => {
  const reversed = [...todayPreview].reverse();
  assert.deepEqual(sortPreview(reversed).map((item) => item.time), ['09:00', '11:00', '14:00', '20:00']);
  assert.equal(reversed[0]?.time, '20:00');
});

test('progress uses today only and handles complete/empty fixtures', () => {
  assert.deepEqual(getDailyProgress(getPreview('schedule').today), { taken: 1, total: 4, percent: 25, allTaken: false });
  assert.deepEqual(getDailyProgress(getPreview('empty').today), { taken: 0, total: 0, percent: 0, allTaken: false });
  assert.deepEqual(getDailyProgress(getPreview('complete').today), { taken: 4, total: 4, percent: 100, allTaken: true });
});

test('greeting respects local morning, afternoon, and evening boundaries in Kolkata', () => {
  assert.equal(getGreeting(new Date('2026-12-24T06:29:59Z')), 'Good morning');
  assert.equal(getGreeting(new Date('2026-12-24T06:30:00Z')), 'Good afternoon');
  assert.equal(getGreeting(new Date('2026-12-24T11:30:00Z')), 'Good evening');
});

test('calendar labels handle Kolkata midnight and year rollover', () => {
  assert.deepEqual(getCalendarLabels(new Date('2026-12-31T18:29:59Z')), { today: 'Thursday, 31 December', tomorrow: 'Fri, 1 Jan' });
  assert.deepEqual(getCalendarLabels(new Date('2026-12-31T18:30:00Z')), { today: 'Friday, 1 January', tomorrow: 'Sat, 2 Jan' });
});

test('time labels display 12-hour AM/PM unambiguously', () => {
  assert.equal(formatReminderTime('00:00'), '12:00 AM');
  assert.equal(formatReminderTime('09:03'), '9:03 AM');
  assert.equal(formatReminderTime('12:00'), '12:00 PM');
  assert.equal(formatReminderTime('20:00'), '8:00 PM');
  assert.equal(formatReminderTime('29:59'), 'Invalid time');
});
