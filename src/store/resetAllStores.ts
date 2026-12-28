import { apiClient } from '../api/client';
import { usePermissionStore } from './permissionStore';
import { useShiftTrackingStore } from './shiftTrackingStore';
import { useNotificationStore } from './notificationStore';
import { useOfflineQueueStore } from './offlineQueueStore';
import { useTutorialStore } from './tutorialStore';
import { clearDashboardCache } from '../screens/common/UnifiedDashboardScreen';
import { clearProfileCache } from '../screens/common/ProfileScreen';
import { clearSiteUnitsCache } from '../screens/features/superadmin/SiteUnitsScreen';
import { clearUserManagementCache } from '../screens/features/superadmin/UserManagementScreen';
import { clearShiftMasterCache } from '../screens/features/superadmin/ShiftMasterScreen';

/**
 * Clears all session credentials, store states, and module-level screen caches
 * on logout or session expiry so no previous user's data leaks to the next user.
 */
export function resetAllStores(): void {
  apiClient.setSessionCookie('');
  apiClient.setCsrfToken('');

  usePermissionStore.getState().resetDeviceLock();
  useShiftTrackingStore.getState().setShiftActive(false);
  useNotificationStore.getState().resetScope();
  useOfflineQueueStore.getState().clearQueue();
  useTutorialStore.getState().resetInMemory();

  clearDashboardCache();
  clearProfileCache();
  clearSiteUnitsCache();
  clearUserManagementCache();
  clearShiftMasterCache();
}
