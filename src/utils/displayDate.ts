import { appConfig } from '../config/app.config.ts';
import type { LocalTime } from '../types/medicine.types.ts';
import { addCalendarDays, localDate, localTime } from './calendar.ts';

export function getGreeting(now: Date, timezone: string = appConfig.timezone): string {
  const hour = Number(localTime(now, timezone).slice(0, 2));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

const dateFormatters = {
  long: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }),
  short: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }),
};

export function getCalendarLabels(now: Date, timezone: string = appConfig.timezone) {
  const today = localDate(now, timezone);
  const label = (date: string, length: 'long' | 'short') => {
    const dateParts = dateFormatters[length].formatToParts(new Date(`${date}T00:00:00Z`));
    const value = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((part) => part.type === type)?.value;
    return `${value('weekday')}, ${value('day')} ${value('month')}`;
  };
  return {
    today: label(today, 'long'),
    tomorrow: label(addCalendarDays(today, 1), 'short'),
  };
}

/** Format the validated wall time supplied by a presentation fixture. */
export function formatReminderTime(time: LocalTime): string {
  const [hour, minute] = time.split(':').map(Number);
  if (hour === undefined || minute === undefined || !/^\d{2}:\d{2}$/.test(time) || hour > 23 || minute > 59) return 'Invalid time';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
