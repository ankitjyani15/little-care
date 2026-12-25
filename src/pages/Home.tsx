import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BellOff, Heart, WifiOff, X } from 'lucide-react';
import { AppHeader } from '../components/layout/AppHeader';
import { DailyProgress } from '../components/medicines/DailyProgress';
import { EmptySchedule } from '../components/medicines/EmptySchedule';
import { MedicineCard, TomorrowCard } from '../components/medicines/MedicineCard';
import { MedicineForm } from '../components/medicines/MedicineForm';
import { DeleteMedicine, ManageMedicines, MedicineActions } from '../components/medicines/MedicineManagement';
import { SimulatedReminder } from '../components/reminders/SimulatedReminder';
import { ReminderSimulator } from '../components/reminders/ReminderSimulator';
import { PwaSettings } from '../components/pwa/PwaSettings';
import { usePwa } from '../pwa/usePwa';
import { IconButton } from '../components/ui/IconButton';
import { appConfig } from '../config/app.config';
import { getPreview, sortPreview, type MedicinePreview, type PreviewVariant } from '../features/medicines/homePreview';
import { activeEditors, scheduleView } from '../features/medicines/localSchedule';
import { LocalMedicineRepository, STORAGE_KEY, SIMULATION_STORAGE_KEY } from '../services/demo/localMedicineRepository';
import { ManualClock, SystemClock } from '../services/demo/clock';
import type { CloudMedicineRepository } from '../services/supabase/cloudMedicineRepository';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCloudPush } from '../pwa/useCloudPush';
import { activeNotifications } from '../features/reminders/reminderEngine';
import type { MedicineInput } from '../types/medicine.types';
import type { ReminderSnapshot } from '../types/reminder.types';
import { localDate, addCalendarDays, scheduledInstant } from '../utils/calendar';
import { getCalendarLabels, getGreeting } from '../utils/displayDate';

type SheetState = { type: 'add' | 'manage' | 'settings' } | { type: 'actions' | 'edit' | 'delete'; id: string } | null;
function previewVariant(): PreviewVariant | null {
  if (!import.meta.env.DEV) return null;
  const value = new URLSearchParams(window.location.search).get('preview');
  return value === 'schedule' || value === 'empty' || value === 'complete' ? value : null;
}

const SIMULATOR_CLOCK_KEY = 'little-care:simulator:clock';
function simulationStart() { return new Date(scheduledInstant(localDate(new Date()), '08:59')); }
function createClock(simulator: boolean) {
  if (!simulator) return new SystemClock();
  try {
    const saved = sessionStorage.getItem(SIMULATOR_CLOCK_KEY);
    if (saved && Number.isFinite(Date.parse(saved))) return new ManualClock(new Date(saved));
  } catch { /* The isolated clock can still start; storage errors are reported by the repository. */ }
  return new ManualClock(simulationStart());
}

export function Home({ cloudRepository, pushClient, onSignOut, signOutBusy = false, signOutError = '' }: { cloudRepository?: CloudMedicineRepository; pushClient?: SupabaseClient; onSignOut?: () => void; signOutBusy?: boolean; signOutError?: string } = {}) {
  const cloud = Boolean(cloudRepository);
  const [simulator] = useState(() => !cloud && import.meta.env.DEV && new URLSearchParams(window.location.search).get('simulator') === '1');
  const [clock] = useState(() => createClock(simulator));
  const [now, setNow] = useState(() => clock.now());
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [reminderHeight, setReminderHeight] = useState(0);
  const noticeTrigger = useRef<HTMLElement | null>(null);
  const [variant] = useState(() => simulator || cloud ? null : previewVariant());
  const pwa = usePwa(!simulator && !variant);
  const [repository] = useState(() => cloudRepository ?? new LocalMedicineRepository({ getItem: (key) => (simulator ? window.sessionStorage : window.localStorage).getItem(key), setItem: (key, value) => (simulator ? window.sessionStorage : window.localStorage).setItem(key, value) }, undefined, simulator ? SIMULATION_STORAGE_KEY : STORAGE_KEY));
  const [data, setData] = useState<ReminderSnapshot | null>(null);
  const [loadError, setLoadError] = useState('');
  const [sheet, setSheet] = useState<SheetState>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [simulationBusy, setSimulationBusy] = useState(false);
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [preferenceError, setPreferenceError] = useState('');
  const date = localDate(now);
  const labels = getCalendarLabels(now);
  const editors = data ? activeEditors(data) : [];
  const selected = sheet && 'id' in sheet ? editors.find((item) => item.id === sheet.id) : undefined;
  const { today, tomorrow } = variant ? getPreview(variant) : { today: data ? scheduleView(data, date, now) : [], tomorrow: data ? scheduleView(data, addCalendarDays(date, 1), now) : [] };
  const notifications = !variant && data && !loadError ? activeNotifications(data) : [];
  const notification = notifications[0];
  const notificationsEnabled = data?.notificationsEnabled ?? !cloud;
  const push = useCloudPush(pushClient, pwa.worker, pwa.permission, notificationsEnabled, pwa.online, Boolean(data) && !loadError);

  // Cloud time is refreshed every second, without requesting the database every second.
  useEffect(() => {
    if (!cloud) return;
    let live = true;
    let inFlight = false;
    const sync = async () => {
      if (inFlight || !navigator.onLine) return;
      inFlight = true;
      try {
        const snapshot = await repository.processDueReminders(clock.now().toISOString());
        if (live) { setData(snapshot); setLoadError(''); }
      } catch (error) {
        if (live) setLoadError(error instanceof Error ? error.message : 'Could not sync your private schedule.');
      } finally { inFlight = false; }
    };
    void sync();
    const tick = window.setInterval(() => setNow(clock.now()), appConfig.foregroundRefreshMs);
    const poll = window.setInterval(() => { if (!document.hidden) void sync(); }, 30_000);
    const visible = () => { if (!document.hidden) { setNow(clock.now()); void sync(); } };
    const workerMessage = (event: MessageEvent) => { if (event.data?.type === 'little-care-reminder-changed') void sync(); };
    navigator.serviceWorker?.addEventListener('message', workerMessage);
    window.addEventListener('focus', visible);
    window.addEventListener('online', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false; window.clearInterval(tick); window.clearInterval(poll);
      navigator.serviceWorker?.removeEventListener('message', workerMessage);
      window.removeEventListener('focus', visible); window.removeEventListener('online', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [cloud, clock, repository, date]);

  // Demo-only scheduler: no system notifications or claims of background delivery.
  useEffect(() => {
    if (cloud) return;
    if (variant) {
      const timer = window.setInterval(() => setNow(clock.now()), appConfig.foregroundRefreshMs);
      return () => window.clearInterval(timer);
    }
    let live = true;
    const tick = () => {
      const instant = clock.now();
      return repository.processDueReminders(instant.toISOString()).then((snapshot) => { if (live) { setData(snapshot); setNow(instant); setLoadError(''); } }).catch((error: unknown) => { if (live) setLoadError(error instanceof Error ? error.message : 'Could not load your saved medicines.'); });
    };
    void tick();
    if (simulator) return () => { live = false; };
    const timer = window.setInterval(tick, appConfig.foregroundRefreshMs);
    const handleStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY || event.key === null) void tick(); };
    const handleVisibility = () => { if (!document.hidden) void tick(); };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener('storage', handleStorage); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', handleVisibility); };
  }, [cloud, clock, repository, simulator, variant]);

  useEffect(() => {
    if (!notice || noticeIsError) return;
    const timer = window.setTimeout(() => setNotice(''), 4_500);
    return () => window.clearTimeout(timer);
  }, [notice, noticeIsError]);

  const showNotice = (message: string, error = false) => {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) noticeTrigger.current = document.activeElement;
    setNoticeIsError(error); setNotice(message);
  };
  const dismissNotice = () => {
    setNotice('');
    if (noticeTrigger.current?.isConnected) noticeTrigger.current.focus();
    noticeTrigger.current = null;
  };
  const openAdd = () => {
    if (variant) { showNotice('This is a read-only visual sample. Open the main schedule to add medicines.'); return; }
    if (cloud && !pwa.online) { showNotice('Reconnect to manage your medicines.', true); return; }
    if (loadError || !data) { showNotice('Your saved schedule is not available yet.'); return; }
    setNotice(''); setSheet({ type: 'add' });
  };
  const openManage = () => { if (data && !loadError) { setNotice(''); setSheet({ type: 'manage' }); } };
  const openActions = (id: string) => { setNotice(''); setSheet({ type: 'actions', id }); };
  const openSettings = () => { setNotice(''); setPreferenceError(''); setSheet({ type: 'settings' }); };
  const toggleNotifications = async (enabled: boolean) => {
    if (!data || loadError || preferenceBusy || busyAction || simulationBusy || pwa.busy || (cloud && !pwa.online)) return;
    setPreferenceBusy(true); setPreferenceError('');
    try {
      const instant = clock.now();
      setData(await repository.setNotificationsEnabled(enabled, instant.toISOString())); setNow(instant);
      if (!enabled && !simulator) { void pwa.clearLocalTest(); void push.suspend(); }
      if (!sheet) showNotice(enabled ? 'Notifications are back on.' : 'Notifications paused.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save notification settings.';
      setPreferenceError(message);
      if (!sheet) showNotice(message, true);
    } finally { setPreferenceBusy(false); }
  };
  const markTaken = async (medicine: MedicinePreview) => {
    if (variant) { showNotice('This is a read-only visual sample. Try the local schedule or simulator.'); return; }
    if (busyAction || loadError || (cloud && !pwa.online)) return;
    setBusyAction(true);
    try { const instant = clock.now(); setData(await repository.markTaken(medicine.id, instant.toISOString())); setNow(instant); showNotice('Marked as taken. Proud of you, Lakshu ❤️'); }
    catch (error) { showNotice(error instanceof Error ? error.message : 'Could not mark this medicine as taken.', true); }
    finally { setBusyAction(false); }
  };
  const handleReminderAction = async (action: 'taken' | 'snooze' | 'dismiss') => {
    if (!notification || busyAction) return;
    setBusyAction(true); setNotice('');
    try {
      const instant = clock.now();
      setData(await repository.actOnNotification(notification.id, action, instant.toISOString())); setNow(instant);
      if (action === 'taken') showNotice('Marked as taken. Proud of you, Lakshu ❤️');
      if (action === 'snooze') showNotice('Okay, Ladduu ❤️ I’ll remind you in 10 minutes.');
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Could not perform this reminder action.', true);
      setData(await repository.processDueReminders(clock.now().toISOString()).catch(() => data));
    } finally { setBusyAction(false); }
  };

  const save = async (input: MedicineInput) => {
    if (cloud && !navigator.onLine) throw new Error('Reconnect to save your medicine.');
    const editId = sheet?.type === 'edit' ? sheet.id : undefined;
    const instant = clock.now();
    const updated = await repository.save(input, instant, editId);
    setData(updated); setNow(instant); setSheet(null);
    showNotice(editId ? 'Medicine updated.' : 'Medicine added to your schedule.');
  };
  const remove = async (id: string) => {
    if (cloud && !navigator.onLine) throw new Error('Reconnect to remove your medicine.');
    const instant = clock.now();
    const updated = await repository.remove(id, instant);
    setData(updated); setNow(instant); setSheet(null); showNotice('Medicine removed from your schedule.');
  };
  const loadSamples = async () => {
    if (sampleBusy || !(repository instanceof LocalMedicineRepository)) return;
    setSampleBusy(true);
    try { setData(await repository.loadSamples(clock.now())); showNotice('Fictional sample medicines added.'); }
    catch (error) { showNotice(error instanceof Error ? error.message : 'Could not load the samples.', true); }
    finally { setSampleBusy(false); }
  };

  const setSimulationTime = async (next: Date) => {
    if (!(clock instanceof ManualClock) || simulationBusy) return;
    setSimulationBusy(true);
    const previous = clock.now();
    try {
      clock.set(next); sessionStorage.setItem(SIMULATOR_CLOCK_KEY, clock.now().toISOString());
      const updated = await repository.processDueReminders(clock.now().toISOString());
      setData(updated); setNow(clock.now()); setLoadError(''); setNotice('');
    } catch (error) {
      clock.reset(previous);
      try { sessionStorage.setItem(SIMULATOR_CLOCK_KEY, previous.toISOString()); } catch { /* The simulator reports the original failure. */ }
      throw error;
    } finally { setSimulationBusy(false); }
  };
  const resetSimulation = async (seed: boolean) => {
    if (!(clock instanceof ManualClock) || simulationBusy || !(repository instanceof LocalMedicineRepository)) return;
    setSimulationBusy(true);
    try {
      const initial = simulationStart(); const snapshot = await repository.resetSimulator(initial, seed);
      clock.reset(initial); sessionStorage.setItem(SIMULATOR_CLOCK_KEY, initial.toISOString());
      setData(snapshot); setNow(initial); setLoadError(''); setNotice('');
    } finally { setSimulationBusy(false); }
  };

  return (
    <div className="app-shell" style={reminderHeight ? { '--reminder-height': `${reminderHeight}px` } as CSSProperties : undefined}>
      <AppHeader onAdd={openAdd} onManage={!variant && data && !loadError ? openManage : undefined} onSettings={!variant ? openSettings : undefined} notificationsEnabled={notificationsEnabled} />
      <main className="home-content">
        <section className="greeting" aria-labelledby="greeting-title">
          <p className="date-line">{labels.today}</p>
          <h1 id="greeting-title">{getGreeting(now)}, {appConfig.displayName} <Heart className="greeting-heart" size={19} fill="currentColor" strokeWidth={1.5} aria-hidden="true" /></h1>
          <p className="greeting-subtitle">A little reminder to take care of yourself.</p>
        </section>
        {!variant && data && !data.notificationsEnabled && !loadError && <div className="muted-strip"><BellOff size={18} aria-hidden="true" /><span>Notifications paused</span><button type="button" disabled={preferenceBusy || simulationBusy || busyAction || (cloud && !pwa.online)} onClick={() => void toggleNotifications(true)}>Turn on</button></div>}
        {!variant && !simulator && !pwa.online && <div className="offline-strip" role="status"><WifiOff size={17} aria-hidden="true" /><span>{cloud ? "You're offline. Reconnect to sync and make changes." : data && !loadError ? "You're offline. Your local schedule is still available." : "You're offline. Check your saved schedule when it loads."}</span></div>}
        {simulator && <ReminderSimulator key={now.toISOString()} now={now} data={data} busy={simulationBusy || busyAction} onSetTime={setSimulationTime} onAdvance={(minutes) => setSimulationTime(new Date(clock.now().getTime() + minutes * 60_000))} onReset={resetSimulation} />}
        {loadError && !variant ? <div className="empty-schedule" role="alert"><p>{loadError}</p><button className="empty-button" type="button" onClick={() => window.location.reload()}>Try again</button></div> : !variant && !data ? <p className="loading-schedule" role="status">Loading your schedule…</p> : <>
          <section className="schedule-section" aria-labelledby="today-title">
            <div className="section-heading"><h2 id="today-title">Today</h2><span>{today.length} {today.length === 1 ? 'medicine' : 'medicines'}</span></div>
            <DailyProgress medicines={today} />
            {today.length ? <div className="medicine-list">{sortPreview(today).map((medicine) => <MedicineCard key={medicine.id} medicine={medicine} onTaken={markTaken} taking={busyAction || (cloud && !pwa.online)} onManage={!variant ? openActions : undefined} />)}</div> : <EmptySchedule day="today" onAdd={openAdd} />}
          </section>
          <section className="schedule-section tomorrow-section" aria-labelledby="tomorrow-title">
            <div className="section-heading"><h2 id="tomorrow-title">Tomorrow</h2><span>{labels.tomorrow}</span></div>
            {tomorrow.length ? <ul className="tomorrow-list">{sortPreview(tomorrow).map((medicine) => <TomorrowCard key={medicine.id} medicine={medicine} />)}</ul> : <EmptySchedule day="tomorrow" />}
          </section>
          {!cloud && !variant && !simulator && import.meta.env.DEV && !editors.length && <div className="sample-action"><button className="text-action" type="button" onClick={loadSamples} disabled={sampleBusy}>{sampleBusy ? 'Loading…' : 'Load fictional sample medicines'}</button></div>}
        </>}
        <footer className="demo-note">{!variant && !simulator && <button type="button" className="pwa-settings-link" onClick={openSettings}>Install &amp; notifications</button>}{cloud ? 'Private schedule' : variant ? 'Demo preview · fictional medicine entries' : simulator ? 'Isolated simulator · no device notifications' : 'Local demo · background reminders not connected'}{!cloud && import.meta.env.DEV && !simulator && <div><a className="text-action" href="/?simulator=1">Open reminder simulator</a></div>}{cloud && onSignOut && <div><button className="text-action private-signout" type="button" disabled={signOutBusy} onClick={onSignOut}>{signOutBusy ? 'Signing out...' : 'Sign out'}</button>{signOutError && <p className="field-error" role="alert">{signOutError}</p>}</div>}</footer>
      </main>
      {sheet?.type === 'add' && <MedicineForm today={date} onClose={() => setSheet(null)} onSave={save} />}
      {sheet?.type === 'edit' && selected && <MedicineForm key={selected.id} existing={selected} today={date} onClose={() => setSheet(null)} onSave={save} />}
      {sheet?.type === 'manage' && <ManageMedicines medicines={editors} onChoose={openActions} onAdd={openAdd} onClose={() => setSheet(null)} />}
      {sheet?.type === 'actions' && selected && <MedicineActions medicine={selected} onEdit={() => setSheet({ type: 'edit', id: selected.id })} onDelete={() => setSheet({ type: 'delete', id: selected.id })} onClose={() => setSheet(null)} />}
      {sheet?.type === 'delete' && selected && <DeleteMedicine medicine={selected} onDelete={() => remove(selected.id)} onClose={() => setSheet(null)} />}
      {sheet?.type === 'settings' && <PwaSettings pwa={pwa} notificationsEnabled={notificationsEnabled} preferenceBusy={preferenceBusy || busyAction || simulationBusy} preferenceError={preferenceError} preferenceAvailable={Boolean(data) && !loadError && (!cloud || pwa.online)} simulator={simulator} cloud={cloud} push={cloud ? push : undefined} onToggle={(enabled) => void toggleNotifications(enabled)} onClose={() => setSheet(null)} />}
      {notification && !sheet && <SimulatedReminder key={notification.id} notification={notification} remaining={notifications.length - 1} busy={busyAction} onAction={handleReminderAction} onHeightChange={setReminderHeight} actionError={noticeIsError ? notice : undefined} />}
      {notice && !sheet && !notification && <div className={`preview-notice${noticeIsError ? ' preview-notice--error' : ''}`} role={noticeIsError ? 'alert' : 'status'}><p>{notice}</p><IconButton label="Dismiss message" variant="quiet" onClick={dismissNotice}><X size={19} aria-hidden="true" /></IconButton></div>}
    </div>
  );
}



