import type { LocalTime, OccurrenceStatus } from '../../types/medicine.types.ts';

/** Phase 2 presentation fixtures, not persisted occurrences or prescriptions. */
export interface MedicinePreview {
  id: string;
  medicineId?: string;
  name: string;
  time: LocalTime;
  status: OccurrenceStatus;
  takenTime?: LocalTime;
}

export const todayPreview: readonly MedicinePreview[] = [
  { id: 'demo-vitamin-d', name: 'Vitamin D', time: '09:00', status: 'taken', takenTime: '09:03' },
  { id: 'demo-calcium', name: 'Calcium Supplement', time: '11:00', status: 'overdue' },
  { id: 'demo-iron', name: 'Iron Supplement', time: '14:00', status: 'due' },
  { id: 'demo-vitamin-b12', name: 'Vitamin B12', time: '20:00', status: 'upcoming' },
];

export const tomorrowPreview: readonly MedicinePreview[] = todayPreview.map(({ id, name, time }) => ({
  id: `${id}-tomorrow`, name, time, status: 'upcoming',
}));

export type PreviewVariant = 'schedule' | 'empty' | 'complete';

/** Alternate UI fixtures only; there is no completion or scheduling engine in Phase 2. */
export function getPreview(variant: PreviewVariant) {
  if (variant === 'empty') return { today: [], tomorrow: [] };
  if (variant === 'complete') {
    return {
      today: todayPreview.map((item): MedicinePreview => ({ ...item, status: 'taken', takenTime: item.time })),
      tomorrow: tomorrowPreview,
    };
  }
  return { today: todayPreview, tomorrow: tomorrowPreview };
}

export function sortPreview(items: readonly MedicinePreview[]) {
  return [...items].sort((a, b) => a.time.localeCompare(b.time));
}

export function getDailyProgress(items: readonly MedicinePreview[]) {
  const total = items.length;
  const taken = items.filter((item) => item.status === 'taken').length;
  return { total, taken, percent: total === 0 ? 0 : (taken / total) * 100, allTaken: total > 0 && taken === total };
}
