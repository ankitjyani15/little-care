import { CheckCircle2 } from 'lucide-react';
import { getDailyProgress, type MedicinePreview } from '../../features/medicines/homePreview';

export function DailyProgress({ medicines }: { medicines: readonly MedicinePreview[] }) {
  const { taken, total, allTaken } = getDailyProgress(medicines);
  if (!total) return null;
  return (
    <div className={`daily-progress ${allTaken ? 'daily-progress--complete' : ''}`}>
      <div className="progress-label">
        <span className="progress-caption">Daily progress</span>
        <span className="progress-count"><strong>{taken} of {total}</strong> taken</span>
      </div>
      <progress className="progress-track" max={total} value={taken} aria-label={`${taken} of ${total} medicines taken`} />
      {allTaken && <p className="all-done"><CheckCircle2 size={17} aria-hidden="true" /> That's all for today. Proud of you, Laado ❤️</p>}
    </div>
  );
}
