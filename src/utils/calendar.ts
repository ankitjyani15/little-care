import { appConfig } from '../config/app.config.ts';
import type { Instant, LocalDate, LocalTime, Weekday } from '../types/medicine.types.ts';

export function validLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= '1000-01-01';
}

export function validLocalTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

const zonedFormatters = new Map<string, Intl.DateTimeFormat>();

function zonedParts(now: Date, timezone: string) {
  let formatter = zonedFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    zonedFormatters.set(timezone, formatter);
  }
  const parts = formatter.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}`, second: part('second') };
}

export function localDate(now: Date, timezone: string = appConfig.timezone): LocalDate {
  return zonedParts(now, timezone).date;
}

export function localTime(now: Date, timezone: string = appConfig.timezone): LocalTime {
  return zonedParts(now, timezone).time;
}

export function addCalendarDays(date: LocalDate, days: number): LocalDate {
  if (!validLocalDate(date)) throw new Error('Invalid calendar date.');
  const utc = new Date(`${date}T00:00:00Z`);
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function weekdayOf(date: LocalDate): Weekday {
  if (!validLocalDate(date)) throw new Error('Invalid calendar date.');
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (day || 7) as Weekday;
}

/** Convert an explicit local wall time using the selected IANA zone, never the host zone. */
export function scheduledInstant(date: LocalDate, time: LocalTime, timezone: string = appConfig.timezone): Instant {
  if (!validLocalDate(date) || !validLocalTime(time)) throw new Error('Invalid schedule date or time.');
  const target = Date.parse(`${date}T${time}:00Z`);
  let guess = target;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = zonedParts(new Date(guess), timezone);
    const actual = Date.parse(`${parts.date}T${parts.time}:${parts.second}Z`);
    if (actual === target) return new Date(guess).toISOString();
    guess += target - actual;
  }
  throw new Error('This time is not available in the selected timezone.');
}
