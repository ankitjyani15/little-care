import type { LocalDate, MedicineInput } from '../../types/medicine.types.ts';
import { validLocalDate, validLocalTime } from '../../utils/calendar.ts';

export type MedicineErrors = Partial<Record<'name' | 'times' | 'recurrence' | 'date', string>>;
export const MAX_TIMES = 12;

export function validateMedicine(input: MedicineInput, today: LocalDate): MedicineErrors {
  const errors: MedicineErrors = {};
  if (!input.name.trim()) errors.name = 'Please enter a medicine name.';
  else if (input.name.trim().length > 100) errors.name = 'Keep the name to 100 characters or fewer.';
  if (!input.times.length || input.times.length > MAX_TIMES || input.times.some((time) => !validLocalTime(time))) errors.times = 'Please enter a valid time for each reminder.';
  else if (new Set(input.times).size !== input.times.length) errors.times = 'Choose a different time for each reminder.';
  if (input.recurrence.type === 'weekdays' && (!input.recurrence.days.length || input.recurrence.days.some((day) => !Number.isInteger(day) || day < 1 || day > 7))) errors.recurrence = 'Select at least one day.';
  if (input.recurrence.type === 'once' && (!validLocalDate(input.recurrence.date) || input.recurrence.date < today)) errors.date = 'Choose today or a future date.';
  return errors;
}
