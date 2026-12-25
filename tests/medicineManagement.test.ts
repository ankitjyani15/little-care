import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateMedicine } from '../src/features/medicines/medicineValidation.ts';
import { activeEditors, deleteMedicine, emptySchedule, materializeWindow, occurrenceStatus, occurrencesForDate, saveMedicine, scheduleView } from '../src/features/medicines/localSchedule.ts';
import { LocalMedicineRepository, STORAGE_KEY } from '../src/services/demo/localMedicineRepository.ts';
import { addCalendarDays, localDate, scheduledInstant, validLocalDate, weekdayOf } from '../src/utils/calendar.ts';
import type { MedicineInput } from '../src/types/medicine.types.ts';

const now = new Date('2026-12-24T05:30:00.000Z'); // Thursday 11:00 in Kolkata
const nextId = () => { let index = 0; return () => `id-${++index}`; };
const daily = (name = 'Fictional daily', times = ['09:00']): MedicineInput => ({ name, times, recurrence: { type: 'daily' } });
const storage = () => { const entries = new Map<string, string>(); return { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); } }; };

test('daily medicine generates today and tomorrow in Kolkata, even when time has passed', () => {
  const data = saveMedicine(emptySchedule(), daily(), now, nextId());
  assert.equal(data.medicines.length, 1);
  assert.deepEqual(data.occurrences.map((item) => item.scheduledAt), ['2026-12-24T03:30:00.000Z', '2026-12-25T03:30:00.000Z']);
  assert.equal(scheduleView(data, '2026-12-24', now)[0]?.status, 'overdue');
  assert.equal(materializeWindow(data, now), data);
});

test('one-time medicine only generates on its chosen local date', () => {
  const data = saveMedicine(emptySchedule(), { name: 'Fictional once', times: ['14:00'], recurrence: { type: 'once', date: '2026-12-25' } }, now, nextId());
  assert.equal(occurrencesForDate(data, '2026-12-24').length, 0);
  assert.equal(occurrencesForDate(data, '2026-12-25').length, 1);
  const later = saveMedicine(emptySchedule(), { name: 'Fictional later', times: ['14:00'], recurrence: { type: 'once', date: '2026-12-27' } }, now, nextId());
  assert.equal(later.occurrences.length, 0);
  assert.equal(activeEditors(later).length, 1);
  assert.equal(materializeWindow(later, new Date('2026-12-26T06:00Z')).occurrences.length, 1);
});

test('weekday selected recurrence and multiple reminder times produce sorted independent occurrences', () => {
  const data = saveMedicine(emptySchedule(), { name: 'Fictional weekday', times: ['21:00', '08:00'], recurrence: { type: 'weekdays', days: [4, 6] } }, now, nextId());
  assert.deepEqual(scheduleView(data, '2026-12-24', now).map((item) => item.time), ['08:00', '21:00']);
  assert.equal(occurrencesForDate(data, '2026-12-25').length, 0);
  assert.equal(new Set(data.occurrences.map((item) => item.id)).size, 2);
});

test('validation rejects blanks, invalid times, duplicate times, empty weekday selection and past/invalid dates', () => {
  const today = '2026-12-24';
  assert.ok(validateMedicine(daily('  '), today).name);
  assert.ok(validateMedicine(daily('X', ['25:00']), today).times);
  assert.ok(validateMedicine(daily('X', ['09:00', '09:00']), today).times);
  assert.ok(validateMedicine({ ...daily(), recurrence: { type: 'weekdays', days: [] } }, today).recurrence);
  assert.ok(validateMedicine({ ...daily(), recurrence: { type: 'once', date: '2026-12-23' } }, today).date);
  assert.ok(validateMedicine({ ...daily(), recurrence: { type: 'once', date: '2027-02-30' } }, today).date);
  assert.deepEqual(validateMedicine(daily(), today), {});
  assert.throws(() => saveMedicine(emptySchedule(), daily(''), now, nextId()), /medicine name/);
});

test('editing preserves immutable historical completion and only regenerates future schedule', () => {
  const ids = nextId();
  const initial = saveMedicine(emptySchedule(), daily('Original name', ['09:00', '14:00']), now, ids);
  const medicineId = initial.medicines[0]!.id;
  const past = initial.occurrences.find((item) => item.scheduledAt === '2026-12-24T03:30:00.000Z')!;
  const completed = { ...past, takenAt: '2026-12-24T03:32:00.000Z' };
  const completedData = { ...initial, occurrences: initial.occurrences.map((item) => item.id === past.id ? completed : item) };
  const edited = saveMedicine(completedData, daily('New name', ['10:00', '15:00']), now, ids, medicineId);
  assert.deepEqual(edited.occurrences.find((item) => item.id === completed.id), completed);
  assert.deepEqual(scheduleView(edited, '2026-12-24', now).map((item) => [item.name, item.time, item.status]), [['Original name', '09:00', 'taken'], ['New name', '15:00', 'upcoming']]);
  assert.deepEqual(scheduleView(edited, '2026-12-25', now).map((item) => item.time), ['10:00', '15:00']);
  assert.equal(edited.schedules.filter((item) => item.active).length, 2);
});

test('deleting cancels open today/future items while retaining completion history', () => {
  const initial = saveMedicine(emptySchedule(), daily('X', ['09:00', '16:00']), now, nextId());
  const first = initial.occurrences[0]!;
  const completed = { ...first, takenAt: '2026-12-24T03:35:00.000Z' };
  const edited = { ...initial, occurrences: initial.occurrences.map((item) => item.id === first.id ? completed : item) };
  const removed = deleteMedicine(edited, initial.medicines[0]!.id, now);
  assert.equal(activeEditors(removed).length, 0);
  assert.deepEqual(removed.occurrences.find((item) => item.id === completed.id), completed);
  assert.equal(scheduleView(removed, '2026-12-24', now).length, 1);
  assert.equal(scheduleView(removed, '2026-12-25', now).length, 0);
  assert.equal(materializeWindow(removed, new Date('2026-12-25T05:30Z')), removed);
});

test('local persistence can reload, edit, and delete without reseeding or duplicating data', async () => {
  const disk = storage(); const ids = nextId();
  const first = new LocalMedicineRepository(disk, ids);
  assert.deepEqual(await first.load(now), emptySchedule());
  const added = await first.save(daily('Persisted', ['12:00', '18:00']), now);
  const repository = new LocalMedicineRepository(disk, ids);
  assert.deepEqual(await repository.load(now), added);
  const id = added.medicines[0]!.id;
  const edited = await repository.save(daily('Edited', ['17:00']), now, id);
  assert.equal(activeEditors(edited)[0]?.name, 'Edited');
  await repository.remove(id, now);
  const removed = await new LocalMedicineRepository(disk, ids).load(now);
  assert.equal(activeEditors(removed).length, 0);
  assert.equal(scheduleView(removed, '2026-12-25', now).length, 0);
});

test('corrupt storage is reported and never replaced silently', async () => {
  const disk = storage(); disk.setItem(STORAGE_KEY, '{invalid-json');
  const repo = new LocalMedicineRepository(disk, nextId());
  await assert.rejects(repo.load(now), /could not be read/);
  await assert.rejects(repo.save(daily(), now), /could not be read/);
  assert.equal(disk.getItem(STORAGE_KEY), '{invalid-json');
});

test('fictional samples require explicit loading and cannot duplicate an active schedule', async () => {
  const disk = storage(); const repository = new LocalMedicineRepository(disk, nextId());
  assert.equal((await repository.load(now)).medicines.length, 0);
  const samples = await repository.loadSamples(now);
  assert.equal(activeEditors(samples).length, 3);
  assert.ok(activeEditors(samples).every((item) => item.name.startsWith('Sample:')));
  await assert.rejects(repository.loadSamples(now), /only be loaded/);
  assert.equal(activeEditors(await repository.load(now)).length, 3);
});

test('Kolkata local midnight and year boundary use the correct occurrence date', () => {
  assert.equal(localDate(new Date('2026-12-31T18:29:59Z')), '2026-12-31');
  assert.equal(localDate(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
  assert.equal(addCalendarDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekdayOf('2026-12-27'), 7);
  assert.equal(scheduledInstant('2027-01-01', '00:00'), '2026-12-31T18:30:00.000Z');
  assert.equal(validLocalDate('2027-02-29'), false);
  const data = saveMedicine(emptySchedule(), daily('Midnight', ['00:00']), new Date('2026-12-31T18:29:59Z'), nextId());
  assert.equal(occurrencesForDate(data, '2027-01-01').length, 1);
  const rolled = materializeWindow(data, new Date('2026-12-31T18:30:00Z'));
  assert.equal(occurrencesForDate(rolled, '2027-01-02').length, 1);
});

test('status presentation uses due-at and ten-minute boundaries without marking anything taken', () => {
  const data = saveMedicine(emptySchedule(), daily('X', ['12:00']), now, nextId());
  const occurrence = data.occurrences[0]!;
  assert.equal(occurrenceStatus(occurrence, '2026-12-24T06:29:59Z'), 'upcoming');
  assert.equal(occurrenceStatus(occurrence, '2026-12-24T06:30:00Z'), 'due');
  assert.equal(occurrenceStatus(occurrence, '2026-12-24T06:40:00Z'), 'overdue');
});
