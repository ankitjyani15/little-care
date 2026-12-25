import { notificationContent } from '../../config/notificationTemplates.ts';
import type { Instant, MedicineOccurrence } from '../../types/medicine.types.ts';
import type { ReminderJob, SimulatedNotification } from '../../types/reminder.types.ts';

/** A simulated delivery is a data record, created in the same write as the sent job. No OS or network APIs. */
export function simulateDelivery(job: ReminderJob, occurrence: MedicineOccurrence, now: Instant): SimulatedNotification {
  return { ...notificationContent(occurrence, job.kind), id: job.id, deliveredAt: now, resolvedAt: null, resolution: null };
}
