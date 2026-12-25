import { CalendarCheck, Plus } from 'lucide-react';

export function EmptySchedule({ day, onAdd }: { day: 'today' | 'tomorrow'; onAdd?: () => void }) {
  return (
    <div className="empty-schedule">
      <span className="empty-icon"><CalendarCheck size={25} strokeWidth={1.7} aria-hidden="true" /></span>
      <p>Nothing scheduled for {day}.</p>
      {onAdd && <button className="empty-button" type="button" onClick={onAdd}><Plus size={17} aria-hidden="true" /> Add a medicine</button>}
    </div>
  );
}
