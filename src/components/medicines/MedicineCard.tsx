import { Check, CircleAlert, CircleCheck, Clock, Ellipsis, Pill } from 'lucide-react';
import type { OccurrenceStatus } from '../../types/medicine.types';
import type { MedicinePreview } from '../../features/medicines/homePreview';
import { formatReminderTime } from '../../utils/displayDate';

const statusDetails = {
  upcoming: { label: 'Upcoming', icon: Clock },
  due: { label: 'Due now', icon: Clock },
  taken: { label: 'Taken', icon: Check },
  overdue: { label: 'Overdue', icon: CircleAlert },
} satisfies Record<OccurrenceStatus, { label: string; icon: typeof Clock }>;

export function MedicineCard({ medicine, onTaken, onManage, taking = false }: { medicine: MedicinePreview; onTaken: (medicine: MedicinePreview) => void; onManage?: (medicineId: string) => void; taking?: boolean }) {
  const details = statusDetails[medicine.status];
  const StatusIcon = details.icon;
  const needsAction = medicine.status === 'due' || medicine.status === 'overdue';
  return (
    <article className={`medicine-card medicine-card--${medicine.status}`}>
      <div className={`medicine-card-main ${medicine.medicineId && onManage ? 'medicine-card-main--managed' : ''}`}>
        <span className="medicine-icon"><Pill aria-hidden="true" size={21} strokeWidth={1.8} /></span>
        <div className="medicine-info">
          <h3 className="medicine-name">{medicine.name}</h3>
          <div className="medicine-status">
            <StatusIcon aria-hidden="true" size={14} strokeWidth={2.2} />
            <span>{details.label}</span>
            {medicine.status === 'taken' && medicine.takenTime && <span className="taken-time">· {formatReminderTime(medicine.takenTime)}</span>}
          </div>
        </div>
        <time className="medicine-time" dateTime={medicine.time}>{formatReminderTime(medicine.time)}</time>
        {medicine.medicineId && onManage && <button className="medicine-menu" type="button" aria-label={`Manage ${medicine.name}`} onClick={() => onManage(medicine.medicineId!)}><Ellipsis size={21} aria-hidden="true" /></button>}
      </div>
      {needsAction && (
        <div className="medicine-action-row"><button className="taken-button" type="button" disabled={taking} onClick={() => onTaken(medicine)} aria-label={`Mark ${medicine.name} as taken`}>
          <CircleCheck size={20} strokeWidth={2} aria-hidden="true" /> <span>Mark as taken</span>
        </button></div>
      )}
    </article>
  );
}

export function TomorrowCard({ medicine }: { medicine: MedicinePreview }) {
  return (
    <li className="tomorrow-card">
      <span className="tomorrow-icon"><Pill aria-hidden="true" size={18} strokeWidth={1.8} /></span>
      <span className="tomorrow-name">{medicine.name}</span>
      <time className="tomorrow-time" dateTime={medicine.time}>{formatReminderTime(medicine.time)}</time>
    </li>
  );
}
