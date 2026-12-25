import type { NotificationPermissionState } from '../types/reminder.types.ts';

export type WorkerState = 'development' | 'unsupported' | 'preparing' | 'ready' | 'error';

export function notificationPermission(secure: boolean, workerSupported: boolean, notificationSupported: boolean, permission?: string): NotificationPermissionState {
  if (!secure || !workerSupported || !notificationSupported) return 'unsupported';
  if (permission === 'granted' || permission === 'denied') return permission;
  return 'default';
}

export function canRequestNotifications(state: NotificationPermissionState, worker: WorkerState): boolean {
  return state === 'default' && worker === 'ready';
}

export function canSendLocalTest(state: NotificationPermissionState, worker: WorkerState): boolean {
  return state === 'granted' && worker === 'ready';
}
