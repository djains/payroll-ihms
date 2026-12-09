import { Platform, PermissionsAndroid, Vibration } from 'react-native';
import notifee, { AndroidImportance } from '@notifee/react-native';
import {
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  getInitialNotification,
  onTokenRefresh,
  requestPermission,
  setBackgroundMessageHandler,
  AuthorizationStatus,
} from '@react-native-firebase/messaging';
import { apiClient } from '../api/client';
import { ANDROID_API_KEY } from '../api/config';
import { useNotificationStore } from '../store/notificationStore';

const CHANNEL_ID = 'ihms_alerts_v2';

let isInitialized = false;
let unsubscribeOnMessage: (() => void) | null = null;
let unsubscribeOnRefresh: (() => void) | null = null;
let unsubscribeOnOpen: (() => void) | null = null;

function pushFcmToNotificationStore(remoteMessage: any): void {
  const title =
    remoteMessage?.notification?.title ||
    (remoteMessage?.data?.title as string) ||
    'IHMS Alert';
  const body =
    remoteMessage?.notification?.body ||
    (remoteMessage?.data?.body as string) ||
    '';
  if (!title && !body) return;

  const rawType = String(remoteMessage?.data?.type || '').toUpperCase();
  const category =
    rawType === 'SITE_LEAVE'
      ? 'GEOFENCE'
      : rawType === 'PUNCH_IN_REMINDER'
      ? 'PUNCH_IN'
      : rawType === 'PUNCH_OUT_REMINDER'
      ? 'PUNCH_OUT'
      : 'NOTICE';
  const type = rawType === 'SITE_LEAVE' ? 'warning' : 'info';

  useNotificationStore.getState().addNotification({
    title,
    message: body,
    type,
    category,
    empCode: remoteMessage?.data?.emp_code
      ? String(remoteMessage.data.emp_code)
      : undefined,
    targetScreen:
      rawType === 'PUNCH_IN_REMINDER' || rawType === 'PUNCH_OUT_REMINDER'
        ? 'GeofencePunch'
        : 'UnifiedDashboard',
  });
}

async function ensureNotificationChannel(): Promise<string> {
  if (Platform.OS === 'android') {
    await notifee.createChannel({
      id: CHANNEL_ID,
      name: 'IHMS Alerts & Reminders',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibration: true,
      vibrationPattern: [300, 500, 300, 500],
    });
  }
  return CHANNEL_ID;
}

async function checkNotificationPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      if (Platform.Version >= 33) {
        const granted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
        );
        console.log('[FCM] Android POST_NOTIFICATIONS check:', granted);
        return granted;
      }
      return true;
    }

    const messagingInstance = getMessaging();
    const authStatus = await requestPermission(messagingInstance);
    console.log('[FCM] Firebase requestPermission status:', authStatus);
    return (
      authStatus === AuthorizationStatus.AUTHORIZED ||
      authStatus === AuthorizationStatus.PROVISIONAL
    );
  } catch (err) {
    console.warn('[FCM] checkNotificationPermission error:', err);
    return false;
  }
}

async function displayLocalNotification(remoteMessage: any): Promise<void> {
  pushFcmToNotificationStore(remoteMessage);

  const title =
    remoteMessage.notification?.title ||
    (remoteMessage.data?.title as string) ||
    'IHMS Alert';
  const body =
    remoteMessage.notification?.body ||
    (remoteMessage.data?.body as string) ||
    '';
  if (!body && !title) return;

  try {
    Vibration.vibrate([0, 400, 200, 400]);
  } catch {}

  const channelId = await ensureNotificationChannel();
  await notifee.displayNotification({
    title,
    body,
    data: remoteMessage.data,
    android: {
      channelId,
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [300, 500, 300, 500],
      pressAction: { id: 'default' },
    },
  });
}

export async function syncFcmTokenToBackend(params: {
  empCode: string;
  compCode?: string;
  role?: string;
  fcmToken: string;
}): Promise<void> {
  try {
    console.log('[FCM] Syncing token to backend for:', params.empCode, 'role:', params.role || 'EMPLOYEE');
    const response = await apiClient.post(
      '/api/mobile/fcm-token/',
      {
        emp_code: params.empCode,
        comp_code: params.compCode || '',
        role: params.role || 'EMPLOYEE',
        fcm_token: params.fcmToken,
        platform: Platform.OS,
      },
      { 'X-API-Key': ANDROID_API_KEY }
    );
    console.log('[FCM] Token sync response:', response);
  } catch (err) {
    // Non-blocking: backend endpoint may not be deployed yet
    console.warn('[FCM] Token sync failed:', err);
  }
}

export async function initFcmNotifications(user: {
  empCode?: string | null;
  username?: string | null;
  companyId?: string | null;
  role?: string | null;
}): Promise<void> {
  const empCode = user.empCode || user.username || '';
  if (!empCode) {
    console.warn('[FCM] Skipping init: empCode/username missing');
    return;
  }

  const hasPerm = await checkNotificationPermission();
  console.log('[FCM] Notification permission granted:', hasPerm);

  const messagingInstance = getMessaging();

  try {
    const token = await getToken(messagingInstance);
    console.log('[FCM] Device FCM Token:', token);
    if (token) {
      await syncFcmTokenToBackend({
        empCode,
        compCode: user.companyId || undefined,
        role: user.role || undefined,
        fcmToken: token,
      });
    } else {
      console.warn('[FCM] getToken() returned empty token');
    }
  } catch (err) {
    // Ignore token fetch errors on emulators without Play Services
    console.warn('[FCM] Failed to get FCM token:', err);
  }

  if (!hasPerm) return;

  await ensureNotificationChannel();

  if (isInitialized) return;
  isInitialized = true;

  unsubscribeOnRefresh = onTokenRefresh(messagingInstance, async (newToken: string) => {
    console.log('[FCM] Token refreshed:', newToken);
    await syncFcmTokenToBackend({
      empCode,
      compCode: user.companyId || undefined,
      role: user.role || undefined,
      fcmToken: newToken,
    });
  });

  unsubscribeOnMessage = onMessage(messagingInstance, async (remoteMessage: any) => {
    console.log('[FCM] Foreground message received:', remoteMessage);
    await displayLocalNotification(remoteMessage);
  });

  unsubscribeOnOpen = onNotificationOpenedApp(messagingInstance, (remoteMessage: any) => {
    if (remoteMessage) {
      pushFcmToNotificationStore(remoteMessage);
    }
  });

  getInitialNotification(messagingInstance)
    .then((remoteMessage: any) => {
      if (remoteMessage) {
        pushFcmToNotificationStore(remoteMessage);
      }
    })
    .catch(() => {});
}

export async function unregisterFcmToken(): Promise<void> {
  cleanupFcmListeners();
  try {
    const messagingInstance = getMessaging();
    await (messagingInstance as any).deleteToken();
  } catch {
    // Ignore if token already cleared
  }
}

export function cleanupFcmListeners(): void {
  unsubscribeOnMessage?.();
  unsubscribeOnRefresh?.();
  unsubscribeOnOpen?.();
  unsubscribeOnMessage = null;
  unsubscribeOnRefresh = null;
  unsubscribeOnOpen = null;
  isInitialized = false;
}

export function registerBackgroundFcmHandler(): void {
  try {
    const messagingInstance = getMessaging();
    setBackgroundMessageHandler(messagingInstance, async (remoteMessage: any) => {
      try {
        Vibration.vibrate([0, 400, 200, 400]);
      } catch {}
      pushFcmToNotificationStore(remoteMessage);
    });
  } catch {
    // Prevent startup crash if native Firebase module is not ready
  }
}

export async function reportSiteLeaveAlert(params: {
  empCode: string;
  empName?: string;
  compCode?: string;
  unitName?: string;
  distanceMeters: number;
  allowedRadiusMeters: number;
  latitude: number;
  longitude: number;
}): Promise<void> {
  try {
    await apiClient.post(
      '/api/mobile/site-leave-alert/',
      {
        emp_code: params.empCode,
        emp_name: params.empName || params.empCode,
        comp_code: params.compCode || '',
        unit_name: params.unitName || 'Assigned Site',
        distance_meters: Math.round(params.distanceMeters),
        allowed_radius_meters: Math.round(params.allowedRadiusMeters),
        latitude: params.latitude.toFixed(6),
        longitude: params.longitude.toFixed(6),
      },
      { 'X-API-Key': ANDROID_API_KEY }
    );
  } catch {
    // Non-blocking
  }
}
