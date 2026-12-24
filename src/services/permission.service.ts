import { Platform, PermissionsAndroid, Linking, NativeModules } from 'react-native';

// iOS: LiveLocationModule (ios/IH/NGNativeModules.m) reports real location/camera status.
const IosNative = Platform.OS === 'ios' ? NativeModules.LiveLocationModule : null;

type IosPermState = 'granted' | 'denied' | 'undetermined';

async function getIosStatus(): Promise<{ location: IosPermState; camera: IosPermState }> {
  try {
    if (IosNative?.getPermissionStatus) {
      return await IosNative.getPermissionStatus();
    }
  } catch (e) {
    console.warn('[PermissionService] iOS status error:', e);
  }
  return { location: 'undetermined', camera: 'undetermined' };
}

/**
 * iOS: asks for "While Using the App" location (system prompt only the first time).
 * Returns 'granted', 'denied' or 'undetermined'.
 */
export async function requestIosLocationPermission(): Promise<IosPermState> {
  try {
    if (IosNative?.requestLocationPermission) {
      return await IosNative.requestLocationPermission();
    }
  } catch (e) {
    console.warn('[PermissionService] iOS location request error:', e);
  }
  return 'undetermined';
}

/** iOS: asks for camera access (system prompt only the first time). */
export async function requestIosCameraPermission(): Promise<IosPermState> {
  try {
    if (IosNative?.requestCameraPermission) {
      return await IosNative.requestCameraPermission();
    }
  } catch (e) {
    console.warn('[PermissionService] iOS camera request error:', e);
  }
  return 'undetermined';
}

export interface AppPermissionStatus {
  location: boolean;
  camera: boolean;
  notifications: boolean;
  allGranted: boolean;
}

/**
 * Checks all core permissions required by NG GLOBAL.
 */
export async function checkAppPermissions(): Promise<AppPermissionStatus> {
  if (Platform.OS === 'ios') {
    // Real status. iOS asks for each permission when the feature is first used
    // (punch screen -> location, selfie -> camera), as Apple requires.
    const ios = await getIosStatus();
    const location = ios.location === 'granted';
    const camera = ios.camera === 'granted';
    return { location, camera, notifications: true, allGranted: location && camera };
  }
  if (Platform.OS !== 'android') {
    return {
      location: true,
      camera: true,
      notifications: true,
      allGranted: true,
    };
  }

  try {
    const fineLocation = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
    );
    const coarseLocation = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION
    );
    const camera = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.CAMERA
    );

    let notifications = true;
    if (typeof Platform.Version === 'number' && Platform.Version >= 33) {
      notifications = await PermissionsAndroid.check(
        'android.permission.POST_NOTIFICATIONS' as any
      );
    }

    const locationGranted = fineLocation || coarseLocation;
    const allGranted = locationGranted && camera && notifications;

    return {
      location: locationGranted,
      camera,
      notifications,
      allGranted,
    };
  } catch (error) {
    console.warn('[PermissionService] Error checking permissions:', error);
    return {
      location: false,
      camera: false,
      notifications: false,
      allGranted: false,
    };
  }
}

/**
 * Requests all missing core permissions with system prompt.
 */
export async function requestAppPermissions(): Promise<AppPermissionStatus> {
  if (Platform.OS === 'ios') {
    const loc = await requestIosLocationPermission();
    const cam = await requestIosCameraPermission();
    const location = loc === 'granted';
    const camera = cam === 'granted';
    return { location, camera, notifications: true, allGranted: location && camera };
  }
  if (Platform.OS !== 'android') {
    return {
      location: true,
      camera: true,
      notifications: true,
      allGranted: true,
    };
  }

  try {
    const permsToRequest: any[] = [
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      PermissionsAndroid.PERMISSIONS.CAMERA,
    ];

    if (typeof Platform.Version === 'number' && Platform.Version >= 33) {
      permsToRequest.push('android.permission.POST_NOTIFICATIONS');
    }

    const results = await PermissionsAndroid.requestMultiple(permsToRequest);

    const fineGranted =
      results[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] ===
      PermissionsAndroid.RESULTS.GRANTED;
    const coarseGranted =
      results[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] ===
      PermissionsAndroid.RESULTS.GRANTED;
    const cameraGranted =
      results[PermissionsAndroid.PERMISSIONS.CAMERA] ===
      PermissionsAndroid.RESULTS.GRANTED;

    let notifGranted = true;
    if (typeof Platform.Version === 'number' && Platform.Version >= 33) {
      const resRecord = results as Record<string, string>;
      notifGranted =
        resRecord['android.permission.POST_NOTIFICATIONS'] ===
        PermissionsAndroid.RESULTS.GRANTED;
    }

    const locationGranted = fineGranted || coarseGranted;
    const allGranted = locationGranted && cameraGranted && notifGranted;

    return {
      location: locationGranted,
      camera: cameraGranted,
      notifications: notifGranted,
      allGranted,
    };
  } catch (error) {
    console.warn('[PermissionService] Error requesting permissions:', error);
    return {
      location: false,
      camera: false,
      notifications: false,
      allGranted: false,
    };
  }
}

/**
 * Opens OS App Settings in case user selected 'Don't ask again'.
 */
export async function openAppSettings(): Promise<void> {
  try {
    if (Platform.OS === 'ios') {
      const canOpen = await Linking.canOpenURL('app-settings:');
      if (canOpen) {
        await Linking.openURL('app-settings:');
        return;
      }
    }
    await Linking.openSettings();
  } catch (e) {
    console.warn('[PermissionService] Could not open app settings:', e);
  }
}

/**
 * Checks if ACCESS_BACKGROUND_LOCATION is granted (Android 10+ / API 29+).
 */
export async function checkBackgroundLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (typeof Platform.Version === 'number' && Platform.Version >= 29) {
    try {
      const bgPerm = 'android.permission.ACCESS_BACKGROUND_LOCATION' as any;
      return await PermissionsAndroid.check(bgPerm);
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Requests ACCESS_BACKGROUND_LOCATION (Android 10+ / API 29+).
 */
export async function requestBackgroundLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (typeof Platform.Version === 'number' && Platform.Version >= 29) {
    try {
      const bgPerm = 'android.permission.ACCESS_BACKGROUND_LOCATION' as any;
      const res = await PermissionsAndroid.request(bgPerm);
      return res === PermissionsAndroid.RESULTS.GRANTED;
    } catch (e) {
      console.warn('[PermissionService] Background location request error:', e);
      return false;
    }
  }
  return true;
}
