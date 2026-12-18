import { Platform } from 'react-native';
import { create } from './createStore';
import * as Keychain from 'react-native-keychain';
import {
  checkAppPermissions,
  requestAppPermissions,
  checkBackgroundLocationPermission,
  requestBackgroundLocationPermission,
  AppPermissionStatus,
} from '../services/permission.service';
import { mobileSettingsApi } from '../api/mobileSettings.api';
import { getDeviceId } from '../utils/deviceId';
import { showToast } from './toastStore';

const PERMISSION_PROMPT_SEEN_KEY = 'ihms_permission_prompt_seen';

interface PermissionStoreState {
  isModalVisible: boolean;
  status: AppPermissionStatus | null;
  isChecking: boolean;
  hasPromptBeenSeen: boolean;

  // Background Location Specific State
  isBackgroundModalVisible: boolean;
  isBackgroundGranted: boolean;

  // Employee Device Lock State
  isDeviceLocked: boolean;
  isDeviceLockChecking: boolean;
  isDeviceLockSupported: boolean;

  // Actions
  checkPermissions: (force?: boolean) => Promise<boolean>;
  requestPermissions: () => Promise<boolean>;
  showModal: () => void;
  hideModal: () => void;
  markAsSeen: () => Promise<void>;
  resetSeenFlag: () => Promise<void>;

  // Background Location Actions (unified with main modal)
  showBackgroundModal: () => void;
  hideBackgroundModal: () => void;
  checkBackgroundPermission: () => Promise<boolean>;
  requestBackgroundPermission: () => Promise<boolean>;

  // Employee Device Lock Actions
  checkDeviceLockStatus: (empCode: string, compCode?: string) => Promise<boolean>;
  lockCurrentDevice: (empCode: string, compCode?: string) => Promise<boolean>;
  resetDeviceLock: () => void;
}

export const usePermissionStore = create<PermissionStoreState>((set, get) => ({
  isModalVisible: false,
  status: null,
  isChecking: false,
  hasPromptBeenSeen: false,
  isBackgroundModalVisible: false,
  isBackgroundGranted: false,
  isDeviceLocked: false,
  isDeviceLockChecking: false,
  isDeviceLockSupported: true,

  checkPermissions: async (force = false) => {
    set({ isChecking: true });
    try {
      const status = await checkAppPermissions();
      const bgGranted = await checkBackgroundLocationPermission();

      // Compulsory permissions: Location & Camera (strictly mandatory for geofenced attendance & live selfie verification).
      // iOS: Apple requires asking at the moment a feature needs it (punch -> location, selfie -> camera),
      // so the app is never blocked behind a permission screen there.
      const hasCompulsory = Platform.OS === 'ios' || (status.location && status.camera);

      if (hasCompulsory) {
        // All compulsory permissions are granted
        set({ status, isBackgroundGranted: bgGranted, isChecking: false, isModalVisible: false });
        return true;
      }

      // If compulsory permissions are NOT granted, ALWAYS show modal until user grants them!
      set({
        status,
        isBackgroundGranted: bgGranted,
        isChecking: false,
        isModalVisible: true,
      });
      return false;
    } catch (e) {
      console.warn('[PermissionStore] checkPermissions error:', e);
      set({ isChecking: false });
      return false;
    }
  },

  requestPermissions: async () => {
    try {
      const updatedStatus = await requestAppPermissions();
      const bgGranted = await checkBackgroundLocationPermission();
      const hasCompulsory = Platform.OS === 'ios' || (updatedStatus.location && updatedStatus.camera);

      if (hasCompulsory) {
        await get().markAsSeen();
        set({
          status: updatedStatus,
          isBackgroundGranted: bgGranted,
          isModalVisible: false,
        });
        return true;
      } else {
        // Compulsory permissions are still missing -> keep modal open so user can allow or open settings
        set({
          status: updatedStatus,
          isBackgroundGranted: bgGranted,
          isModalVisible: true,
        });
        return false;
      }
    } catch (e) {
      console.warn('[PermissionStore] requestPermissions error:', e);
      return false;
    }
  },

  markAsSeen: async () => {
    try {
      await Keychain.setGenericPassword('seen', 'true', {
        service: PERMISSION_PROMPT_SEEN_KEY,
      });
      set({ hasPromptBeenSeen: true });
    } catch (e) {
      console.warn('[PermissionStore] Error saving seen flag:', e);
    }
  },

  resetSeenFlag: async () => {
    try {
      await Keychain.resetGenericPassword({
        service: PERMISSION_PROMPT_SEEN_KEY,
      });
      set({ hasPromptBeenSeen: false });
    } catch (e) {
      console.warn('[PermissionStore] Error resetting seen flag:', e);
    }
  },

  showModal: () => set({ isModalVisible: true }),

  hideModal: () => {
    const { status } = get();
    // Modal can only be dismissed if compulsory permissions are granted (iOS: always dismissible)
    if (Platform.OS === 'ios' || (status?.location && status?.camera)) {
      set({ isModalVisible: false });
    }
  },

  // Backward-compatible unified trigger
  showBackgroundModal: () => set({ isModalVisible: true }),
  hideBackgroundModal: () => set({ isModalVisible: false }),

  checkBackgroundPermission: async () => {
    const granted = await checkBackgroundLocationPermission();
    set({ isBackgroundGranted: granted });
    return granted;
  },

  requestBackgroundPermission: async () => {
    const granted = await requestBackgroundLocationPermission();
    set({ isBackgroundGranted: granted });
    return granted;
  },

  checkDeviceLockStatus: async (empCode: string, compCode?: string) => {
    if (!empCode) return false;
    set({ isDeviceLockChecking: true });
    try {
      const [currentDeviceId, res] = await Promise.all([
        getDeviceId(),
        mobileSettingsApi.getSettings(empCode, compCode),
      ]);
      if (!res.success && (res.statusCode === 404 || res.statusCode === 405 || res.statusCode === 501 || (res.statusCode !== undefined && res.statusCode >= 500))) {
        // Live backend does not have mobile-settings deployed yet -> fail open so login/app is not blocked.
        set({ isDeviceLocked: true, isDeviceLockSupported: false, isDeviceLockChecking: false });
        return true;
      }
      const data = res.data?.data;
      const lockedOnThisDevice = Boolean(
        res.success &&
          data &&
          Number(data.is_device_locked) === 1 &&
          data.device_id &&
          data.device_id === currentDeviceId
      );
      set({ isDeviceLocked: lockedOnThisDevice, isDeviceLockSupported: true, isDeviceLockChecking: false });
      return lockedOnThisDevice;
    } catch {
      set({ isDeviceLockChecking: false });
      return get().isDeviceLocked;
    }
  },

  lockCurrentDevice: async (empCode: string, compCode?: string) => {
    if (!empCode) return false;
    set({ isDeviceLockChecking: true });
    try {
      const deviceId = await getDeviceId();
      const res = await mobileSettingsApi.bindDevice(empCode, deviceId, compCode);
      if (res.success) {
        set({ isDeviceLocked: true, isDeviceLockSupported: true, isDeviceLockChecking: false });
        showToast({ type: 'success', title: 'Device Locked', message: 'Device locked successfully.' });
        return true;
      }
      if (res.statusCode === 404 || res.statusCode === 405 || res.statusCode === 501 || (res.statusCode !== undefined && res.statusCode >= 500)) {
        set({ isDeviceLocked: true, isDeviceLockSupported: false, isDeviceLockChecking: false });
        return true;
      }
      showToast({ type: 'error', title: 'Lock Failed', message: res.error || 'Could not lock device. Please try again.' });
      set({ isDeviceLockChecking: false });
      return false;
    } catch {
      showToast({ type: 'error', title: 'Error', message: 'Network error while locking device.' });
      set({ isDeviceLockChecking: false });
      return false;
    }
  },

  resetDeviceLock: () => set({ isDeviceLocked: false, isDeviceLockSupported: true, isDeviceLockChecking: false }),
}));
