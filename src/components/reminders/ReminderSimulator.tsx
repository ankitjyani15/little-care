import { useState } from 'react';
import { ArrowRight, Clock3, FastForward, RotateCcw, FlaskConical } from 'lucide-react';
import type { ReminderSnapshot } from '../../types/reminder.types';
import { localDate, localTime, scheduledInstant } from '../../utils/calendar';
import { formatReminderTime } from '../../utils/displayDate';

export function ReminderSimulator({ now, data, onAdvance, onSetTime, onReset, busy }: { now: Date; data: ReminderSnapshot | null; onAdvance: (minutes: number) => Promise<void>; onSetTime: (date: Date) => Promise<void>; onReset: (seed: boolean) => Promise<void>; busy: boolean }) {
  const currentTime = `${localDate(now)}T${localTime(now)}`;
  const [draft, setDraft] = useState(currentTime);
  const [error, setError] = useState('');
  const pending = (data?.jobs ?? []).filter((job) => job.status === 'pending').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const next = pending[0];
  const notifications = data?.notifications ?? [];
  const run = async (operation: () => Promise<void>) => { setError(''); try { await operation(); } catch (error) { setError(error instanceof Error ? error.message : 'Simulator action failed.'); } };
  return (
    <section className="simulator-panel" aria-labelledby="simulator-title">
      <div className="simulator-heading"><span className="simulator-icon"><FlaskConical size={21} aria-hidden="true" /></span><div><h2 id="simulator-title">Reminder simulator</h2><p>Isolated test data · manual clock</p></div></div>
      <div className="simulator-clock"><Clock3 size={18} aria-hidden="true" /><div><span>{localDate(now)}</span><strong>{formatReminderTime(localTime(now))}</strong></div><span>IST</span></div>
      <div className="simulator-grid">
        <button type="button" className="primary-button" disabled={busy} onClick={() => void run(() => onReset(true))}>Load test schedule</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(() => onReset(false))}><RotateCcw size={17} aria-hidden="true" /> Reset</button>
        <button type="button" className="secondary-button" disabled={busy || !next} onClick={() => void run(() => onSetTime(new Date(Math.max(Date.parse(next!.scheduledAt), now.getTime()))))}><ArrowRight size={17} aria-hidden="true" /> Next reminder</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(() => onAdvance(10))}><FastForward size={17} aria-hidden="true" /> +10 minutes</button>
      </div>
      <div className="simulator-time-field"><label htmlFor="simulator-time">Set simulated time (IST)</label><div><input id="simulator-time" className="field-input" type="datetime-local" value={draft} min={currentTime} onChange={(event) => setDraft(event.target.value)} /><button className="secondary-button" type="button" disabled={busy} onClick={() => void run(async () => { const [date, time] = draft.split('T'); if (!date || !time) throw new Error('Choose a valid date and time.'); await onSetTime(new Date(scheduledInstant(date, time))); })}>Set</button></div></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="simulator-stats"><span><strong>{pending.length}</strong> pending</span><span><strong>{notifications.length}</strong> delivered</span><span><strong>{data?.jobs.filter((job) => job.status === 'canceled').length ?? 0}</strong> canceled</span></div>
      {notifications.length > 0 && <details className="simulator-log"><summary>Delivery log ({notifications.length})</summary><ul>{[...notifications].reverse().map((item) => <li key={item.id}><span><strong>{item.kind === 'follow-up' ? 'Follow-up' : item.kind === 'snooze' ? 'Snooze' : 'Initial'}</strong> · {formatReminderTime(localTime(new Date(item.deliveredAt)))}</span><span>{item.resolution ?? 'active'}</span></li>)}</ul></details>}
      <p className="simulator-note">Load and Reset replace only this simulator’s fictional data. No device notifications are sent.</p>
      <a className="text-action" href="/">Back to local schedule</a>
    </section>
  );
}
