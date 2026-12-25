import { useLayoutEffect, useRef } from 'react';
import { Check, Clock3, X } from 'lucide-react';
import type { SimulatedNotification } from '../../types/reminder.types';
import { IconButton } from '../ui/IconButton';
import { localTime } from '../../utils/calendar';
import { formatReminderTime } from '../../utils/displayDate';

export function SimulatedReminder({ notification, remaining, busy, onAction, onHeightChange, actionError }: { notification: SimulatedNotification; remaining: number; busy: boolean; onAction: (action: 'taken' | 'snooze' | 'dismiss') => void; onHeightChange: (height: number) => void; actionError?: string }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const measure = () => onHeightChange(Math.ceil(card.getBoundingClientRect().height));
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(card);
    return () => { observer?.disconnect(); onHeightChange(0); };
  }, [onHeightChange]);
  return (
    <aside className="reminder-notification" aria-label="Simulated reminder" ref={ref}>
      <div className="reminder-notification-header">
        <img className="reminder-app-icon" src="/icons/icon-192.png" width={30} height={30} alt="" />
        <div className="reminder-notification-info"><strong>Little Care</strong><span className="reminder-sim-label">In-app reminder · {formatReminderTime(localTime(new Date(notification.deliveredAt)))}{remaining > 0 ? ` · ${remaining} more` : ''}</span></div>
        <IconButton label="Dismiss reminder" variant="quiet" disabled={busy} onClick={() => onAction('dismiss')}><X size={19} aria-hidden="true" /></IconButton>
      </div>
      <div className="reminder-message" aria-live="polite" aria-atomic="true"><h2>{notification.title}</h2><p className="reminder-body">{notification.body}</p></div>
      {actionError && <p className="field-error reminder-error" role="alert">{actionError}</p>}
      <div className="reminder-action-buttons">
        <button className="reminder-taken" type="button" disabled={busy} onClick={() => onAction('taken')}><Check size={17} strokeWidth={2.3} aria-hidden="true" /> Taken</button>
        <button className="reminder-snooze" type="button" disabled={busy} onClick={() => onAction('snooze')}><Clock3 size={16} aria-hidden="true" /> Remind me in 10 min</button>
      </div>
    </aside>
  );
}
