import { useEffect, useRef, useState } from 'react';
import { canRequestNotifications, canSendLocalTest, notificationPermission, type WorkerState } from './capabilities';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const supportsWorker = () => window.isSecureContext && 'serviceWorker' in navigator;
const supportsNotifications = () => typeof Notification !== 'undefined' && typeof ServiceWorkerRegistration !== 'undefined' && 'showNotification' in ServiceWorkerRegistration.prototype;
const currentPermission = () => notificationPermission(window.isSecureContext, supportsWorker(), supportsNotifications(), typeof Notification !== 'undefined' ? Notification.permission : undefined);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const initialWorker = (): WorkerState => import.meta.env.DEV ? 'development' : supportsWorker() ? 'preparing' : 'unsupported';

export function usePwa(enabled: boolean) {
  const [worker, setWorker] = useState<WorkerState>(initialWorker);
  const [permission, setPermission] = useState(currentPermission);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [standalone, setStandalone] = useState(isStandalone);
  const [installed, setInstalled] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const registration = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const media = window.matchMedia('(display-mode: standalone)');
    const refresh = () => { setOnline(navigator.onLine); setPermission(currentPermission()); setStandalone(isStandalone()); };
    const handlePrompt = (event: Event) => { if (!import.meta.env.DEV) { event.preventDefault(); setInstallPrompt(event as InstallPrompt); } };
    const handleInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    const onVisibility = () => { if (!document.hidden) refresh(); };
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    document.addEventListener('visibilitychange', onVisibility);
    media.addEventListener('change', refresh);
    let permissionStatus: PermissionStatus | undefined;
    if (navigator.permissions && supportsNotifications()) {
      void navigator.permissions.query({ name: 'notifications' }).then((status) => { if (live) { permissionStatus = status; status.addEventListener('change', refresh); refresh(); } }).catch(() => { /* Focus refresh is the fallback. */ });
    }
    return () => {
      live = false;
      window.removeEventListener('online', refresh); window.removeEventListener('offline', refresh); window.removeEventListener('focus', refresh);
      window.removeEventListener('beforeinstallprompt', handlePrompt); window.removeEventListener('appinstalled', handleInstalled);
      document.removeEventListener('visibilitychange', onVisibility); media.removeEventListener('change', refresh);
      permissionStatus?.removeEventListener('change', refresh);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || import.meta.env.DEV || !supportsWorker()) return;
    let live = true;
    let reg: ServiceWorkerRegistration | undefined;
    const observed = new Set<ServiceWorker>();
    const refresh = () => {
      if (!live || !reg) return;
      for (const candidate of [reg.installing, reg.waiting, reg.active]) {
        if (candidate && !observed.has(candidate)) { candidate.addEventListener('statechange', refresh); observed.add(candidate); }
      }
      setUpdateReady(Boolean(reg.waiting && reg.active));
      if (reg.active?.state === 'activated') setWorker('ready');
      else if (!reg.installing && !reg.waiting && (!reg.active || [...observed].some((item) => item.state === 'redundant'))) setWorker('error');
    };
    navigator.serviceWorker.addEventListener('controllerchange', refresh);
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((result) => {
      if (!live) return;
      reg = result; registration.current = result;
      result.addEventListener('updatefound', refresh); refresh();
    }).catch(() => { if (live) setWorker('error'); });
    return () => {
      live = false; registration.current = null;
      navigator.serviceWorker.removeEventListener('controllerchange', refresh);
      reg?.removeEventListener('updatefound', refresh);
      observed.forEach((item) => item.removeEventListener('statechange', refresh));
    };
  }, [enabled]);

  const install = async () => {
    if (!installPrompt || busy) return;
    setBusy(true); setFeedback('');
    try {
      await installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === 'accepted') setFeedback('Open Little Care from your home screen once installation finishes.');
      else setFeedback('No worries. You can install later from your browser menu.');
    } catch { setFeedback('The installation prompt is unavailable. Use your browser menu instead.'); }
    finally { setInstallPrompt(null); setBusy(false); }
  };

  const requestPermission = async () => {
    if (busy || !canRequestNotifications(currentPermission(), worker)) return;
    setBusy(true); setFeedback('');
    try {
      const result = await Notification.requestPermission();
      setPermission(currentPermission());
      if (result === 'granted') setFeedback('Notifications are allowed. You can send yourself a local test.');
      else if (result === 'denied') setFeedback('Notifications are blocked. You can change this in browser site settings.');
      else setFeedback('Permission was not granted. You can enable it later.');
    } catch { setFeedback('Could not request notification permission. Check your browser settings.'); }
    finally { setBusy(false); }
  };

  const sendTest = async () => {
    const activeRegistration = registration.current;
    if (busy || !canSendLocalTest(currentPermission(), worker) || !activeRegistration?.active) return;
    setBusy(true); setFeedback('');
    try {
      await activeRegistration.showNotification('Little Care', { body: 'Your notification test is ready. This is only a test.', icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', tag: 'little-care-local-test' });
      setFeedback('Test submitted to your device. Check your notification panel.');
    } catch { setFeedback('Could not display a test notification. Check your device and browser settings.'); }
    finally { setPermission(currentPermission()); setBusy(false); }
  };

  const clearLocalTest = async () => {
    setFeedback('');
    try {
      const activeRegistration = registration.current;
      if (activeRegistration?.active) {
        const notifications = await activeRegistration.getNotifications({ tag: 'little-care-local-test' });
        notifications.forEach((notification) => notification.close());
      }
    } catch { /* Existing OS notifications may be unavailable to this browser. */ }
  };

  return { worker, permission, online, standalone, installed, canInstall: Boolean(installPrompt) && !standalone && !installed, updateReady, busy, feedback, install, requestPermission, sendTest, clearLocalTest };
}

export type PwaController = ReturnType<typeof usePwa>;
