import { Bell, BellOff, Plus } from 'lucide-react';
import { appConfig } from '../../config/app.config';
import { IconButton } from '../ui/IconButton';

export function AppHeader({ onAdd, onManage, onSettings, notificationsEnabled }: { onAdd: () => void; onManage?: () => void; onSettings?: () => void; notificationsEnabled?: boolean }) {
  const NotificationIcon = notificationsEnabled === false ? BellOff : Bell;
  return (
    <header className="app-header">
      <div className="brand-lockup">
        <img className="brand-icon" src="/icons/icon-192.png" width={34} height={34} alt="" />
        <span className="brand-name">{appConfig.name}</span>
      </div>
      <div className="header-actions">
        {onManage && <button className="manage-button" type="button" onClick={onManage}>Manage</button>}
        {onSettings && <IconButton label={`Notification settings${notificationsEnabled === false ? ' — paused' : ''}`} className={notificationsEnabled === false ? 'notification-settings-button notification-settings-button--muted' : 'notification-settings-button'} variant="quiet" onClick={onSettings}><NotificationIcon size={21} strokeWidth={1.8} aria-hidden="true" /></IconButton>}
        <IconButton label="Add a medicine" onClick={onAdd}><Plus size={24} strokeWidth={2} aria-hidden="true" /></IconButton>
      </div>
    </header>
  );
}
