import type { ReminderKind, ReminderNotification } from '../types/reminder.types.ts';
import type { MedicineOccurrence } from '../types/medicine.types.ts';

export const notificationTemplates = {
  initial: { title: 'Lakshu ❤️', body: (medicine: string) => `It's time to take your ${medicine}.` },
  'follow-up': { title: 'Ladduu 🥺❤️', body: (medicine: string) => `Please ${medicine} lelo na. Apna khayal rakha kro ❤️` },
  snooze: { title: 'Laado ❤️', body: (medicine: string) => `Ek chotu sa reminder for your ${medicine}. Apna khayal rakho ❤️` },
} satisfies Record<ReminderKind, { title: string; body: (medicine: string) => string }>;

export function notificationContent(occurrence: MedicineOccurrence, kind: ReminderKind): ReminderNotification {
  const template = notificationTemplates[kind];
  return { occurrenceId: occurrence.id, kind, title: template.title, body: template.body(occurrence.medicineName) };
}
