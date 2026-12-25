import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appConfig } from '../src/config/app.config.ts';

test('the development configuration requires no external credentials', () => {
  assert.equal(appConfig.mode, 'demo');
  assert.equal(appConfig.name, 'Little Care');
});

test('follow-up policy defaults to ten minutes', () => {
  assert.equal(appConfig.followUpMinutes, 10);
});

test('foreground schedule refresh defaults to one second', () => {
  assert.equal(appConfig.foregroundRefreshMs, 1_000);
});

test('default timezone resolves to the correct local calendar date around UTC midnight', () => {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: appConfig.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  assert.equal(format.format(new Date('2026-12-24T18:29:59Z')), '24/12/2026');
  assert.equal(format.format(new Date('2026-12-24T18:30:00Z')), '25/12/2026');
});
