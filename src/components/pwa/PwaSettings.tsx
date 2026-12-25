import { Bell, BellOff, CheckCircle2, Download, Smartphone, WifiOff, CloudOff } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import type { PwaController } from '../../pwa/usePwa';
import type { CloudPushController } from '../../pwa/useCloudPush';
import { canRequestNotifications, canSendLocalTest } from '../../pwa/capabilities';

interface PwaSettingsProps {
  pwa: PwaController;
  onClose: () => void;
  notificationsEnabled: boolean;
  preferenceBusy: boolean;
  preferenceError: string;
  onToggle: (enabled: boolean) => void;
  simulator: boolean;
  cloud?: boolean;
  push?: CloudPushController;
  preferenceAvailable: boolean;
}

export function PwaSettings({ pwa, onClose, notificationsEnabled, preferenceBusy, preferenceError, onToggle, simulator, preferenceAvailable, cloud = false, push }: PwaSettingsProps) {
  const installed = pwa.standalone || pwa.installed;
  const development = pwa.worker === 'development';
  const permissionText = development ? 'Built preview required' : pwa.permission === 'denied' ? 'Blocked by browser' : pwa.permission === 'granted' ? 'Allowed' : pwa.permission === 'unsupported' ? 'Unavailable' : 'Not enabled';
  const offlineText = pwa.worker === 'ready' ? 'Offline access ready' : pwa.worker === 'preparing' ? 'Preparing offline access' : development ? 'Available in built app' : 'Offline access unavailable';
  const disabled = !preferenceAvailable || preferenceBusy || pwa.busy || Boolean(push?.busy);
  const ReminderIcon = notificationsEnabled ? Bell : BellOff;

  return (
    <Sheet title="Notifications & app" onClose={onClose}>
      <div className="pwa-settings">
        <section className="notification-preference" aria-labelledby="reminders-heading">
          <button type="button" className="notification-switch-row" role="switch" aria-label="Medicine notifications" aria-checked={notificationsEnabled} aria-describedby="notification-preference-description" disabled={disabled} onClick={() => onToggle(!notificationsEnabled)}>
            <span className="preference-icon"><ReminderIcon size={21} strokeWidth={1.9} aria-hidden="true" /></span>
            <span className="notification-switch-copy"><strong id="reminders-heading">Medicine notifications</strong><span>{notificationsEnabled ? 'On' : 'Paused'}</span></span>
            <span className="notification-switch-track" data-on={notificationsEnabled} aria-hidden="true"><span /></span>
          </button>
          <p id="notification-preference-description" className="pwa-detail">{notificationsEnabled ? (cloud ? 'Medicine reminders and the daily 8 AM good morning greeting are on. Connect this device below to receive them.' : 'Reminders are active. Pause them whenever you need a little quiet.') : (cloud ? 'Medicine reminders and the good morning greeting are paused. Your schedule and Taken actions still work.' : 'Reminders are paused. Your schedule and Taken actions still work. Turn them back on for future reminders.')}</p>
          {preferenceError && <p className="field-error" role="alert">{preferenceError}</p>}
        </section>
        {simulator ? <p className="pwa-detail simulator-preference-note">This setting applies only to the isolated simulator.</p> : <>
          <section className="pwa-setting" aria-labelledby="pwa-notification-title">
            <div className="pwa-setting-heading"><Bell size={19} aria-hidden="true" /><div><h3 id="pwa-notification-title">Device permission</h3><p>{permissionText}</p></div>{pwa.permission === 'granted' && !development && <CheckCircle2 className="pwa-good" size={19} aria-label="Allowed" />}</div>
            {!notificationsEnabled ? <p className="pwa-detail">Turn medicine notifications back on to enable or test device notifications. Your browser's permission is unchanged.</p> : <>
              {development ? <p className="pwa-detail">Use the built preview to try a device notification.</p> : pwa.permission === 'denied' ? <p className="pwa-detail">Allow notifications in your browser's site settings, then return here.</p> : pwa.permission === 'unsupported' ? <p className="pwa-detail">Use a supported browser over HTTPS to allow device notifications.</p> : pwa.worker !== 'ready' ? <p className="pwa-detail">{pwa.worker === 'preparing' ? 'Preparing the app…' : 'Device setup is unavailable. Reopen when connected.'}</p> : null}
              {canRequestNotifications(pwa.permission, pwa.worker) && <button type="button" className="primary-button pwa-action" disabled={disabled} onClick={() => void pwa.requestPermission()}>Allow notifications</button>}
              {canSendLocalTest(pwa.permission, pwa.worker) && <button type="button" className="secondary-button pwa-action" disabled={disabled} onClick={() => void pwa.sendTest()}>{cloud ? 'Send local test' : 'Send test notification'}</button>}
            </>}
            {!cloud && <p className="pwa-detail">Background medicine reminders are not connected yet.</p>}
          </section>
          {cloud && push && <section className="pwa-setting" aria-labelledby="push-device-title">
            <div className="pwa-setting-heading"><Smartphone size={19} aria-hidden="true" /><div><h3 id="push-device-title">Reminder device</h3><p>{push.status?.connected ? 'This device is connected' : push.status?.otherDevice ? 'Another device is connected' : 'Not connected'}</p></div>{push.status?.connected && <CheckCircle2 className="pwa-good" size={19} aria-label="Connected" />}</div>
            {push.status?.connected ? <button type="button" className="secondary-button pwa-action" disabled={push.busy || !pwa.online} onClick={()=>void push.disconnect()}>{push.busy ? 'Working...' : 'Disconnect this device'}</button> :
              <button type="button" className="primary-button pwa-action" disabled={disabled || !notificationsEnabled || !push.ready || !pwa.online} onClick={()=>void push.connect()}>{push.busy ? 'Connecting...' : push.status?.otherDevice ? 'Switch reminders to this device' : 'Connect this device'}</button>}
            <p className="pwa-detail">{push.status?.otherDevice ? 'Connecting here will disconnect your other reminder device.' : 'Allow device permission and connect once. Background delivery depends on connectivity and device settings.'}</p>
            {push.status && <button type="button" className="notification-switch-row push-privacy-row" role="switch" aria-checked={push.status.namesEnabled} disabled={push.busy || !pwa.online} onClick={()=>void push.setNames(!push.status?.namesEnabled)}>
              <span className="notification-switch-copy"><strong>Show medicine names</strong><span>{push.status.namesEnabled ? 'Names may appear on the lock screen' : 'Names hidden on the lock screen'}</span></span>
              <span className="notification-switch-track" data-on={push.status.namesEnabled} aria-hidden="true"><span /></span>
            </button>}
            {push.feedback && <p className={push.failed ? 'field-error' : 'pwa-detail'} role={push.failed ? 'alert' : 'status'}>{push.feedback}</p>}
          </section>}
          <section className="pwa-setting" aria-labelledby="pwa-install-title">
            <div className="pwa-setting-heading"><Smartphone size={19} aria-hidden="true" /><div><h3 id="pwa-install-title">Install Little Care</h3><p>{installed ? 'Ready on your home screen' : 'Add to your home screen'}</p></div>{installed && <CheckCircle2 className="pwa-good" size={19} aria-label="Installed" />}</div>
            {development ? <p className="pwa-detail">Installation is available in the built preview.</p> : installed ? <p className="pwa-detail">{pwa.standalone ? 'You are using the standalone app.' : 'Open Little Care from your home screen.'}</p> : pwa.canInstall ? <button type="button" className="secondary-button pwa-action" disabled={pwa.busy} onClick={() => void pwa.install()}><Download size={17} aria-hidden="true" /> Install Little Care</button> : <p className="pwa-detail">In Chrome, open the menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong> if available.</p>}
          </section>
          <section className="pwa-setting" aria-labelledby="pwa-offline-title">
            <div className="pwa-setting-heading"><CloudOff size={19} aria-hidden="true" /><div><h3 id="pwa-offline-title">Offline access</h3><p>{offlineText}</p></div>{pwa.worker === 'ready' && <CheckCircle2 className="pwa-good" size={19} aria-label="Ready" />}</div>
            <p className="pwa-detail">{pwa.worker === 'ready' ? (cloud ? 'The app shell opens offline. Your private schedule needs an internet connection.' : 'Your saved schedule is available offline on this device.') : 'A connected load of the built app is required first.'}</p>
            {pwa.updateReady && <p className="pwa-detail pwa-update">An update is ready. Close all Little Care windows and reopen.</p>}
          </section>
          {!pwa.online && <p className="pwa-detail pwa-update"><WifiOff size={16} aria-hidden="true" /> {cloud ? 'You are offline. Reconnect to sync and make changes.' : 'You are offline. Changes are stored locally.'}</p>}
          {pwa.feedback && <p className="pwa-feedback" role="status">{pwa.feedback}</p>}
          <p className="pwa-privacy">{cloud ? 'Private account · schedule stored in Supabase' : 'Local demo · no secure medical storage or account yet.'}</p>
        </>}
      </div>
    </Sheet>
  );
}


