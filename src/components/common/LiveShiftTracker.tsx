import React, { useEffect, useRef, useState } from 'react';
import { View, Platform, PermissionsAndroid, NativeModules } from 'react-native';
import { WebView } from 'react-native-webview';
import { useAuthStore } from '../../store/authStore';
import { useShiftTrackingStore } from '../../store/shiftTrackingStore';
import { useNotificationStore } from '../../store/notificationStore';
import { usePermissionStore } from '../../store/permissionStore';
import { showToast } from '../../store/toastStore';
import { apiClient, API_ENDPOINTS, staffApi } from '../../api';
import { apiConfig, ANDROID_API_KEY } from '../../api/config';
import { reportSiteLeaveAlert } from '../../services/fcmNotificationService';
import { mobileSettingsApi } from '../../api/mobileSettings.api';
import { isDeviceGpsEnabled } from '../../utils/deviceId';

const { LiveLocationModule } = NativeModules;
const WebViewComponent: any = WebView;

/**
 * High-accuracy continuous GPS watcher inside WebView.
 * Calls watchPosition so any movement is caught in real-time,
 * plus a fallback interval ping.
 */
const TRACKER_HTML = `
<!DOCTYPE html>
<html>
<head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body>
<script>
  function postCoords(pos) {
    if (window.ReactNativeWebView && pos && pos.coords) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'LOCATION',
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy || 0,
        timestamp: pos.timestamp || Date.now()
      }));
    }
  }

  function startWatching() {
    if (!navigator.geolocation) return;
    try {
      navigator.geolocation.watchPosition(
        postCoords,
        function(err) {
          navigator.geolocation.getCurrentPosition(postCoords, function(){}, {
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 5000
          });
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 }
      );
    } catch(e) {}
  }

  window.pingGps = function() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(postCoords, function(){}, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 3000
    });
  };

  startWatching();
  window.pingGps();
</script>
</body>
</html>
`;

/**
 * Haversine formula to compute distance in meters between two lat/lon coordinates
 */
function getDistanceInMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // Earth's radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Same as backend all-points rule (tracking_views.py): no new point within 65m of any saved point
const POINT_RADIUS_METERS = 65;
// Heartbeat only well inside the radius so the backend surely matches the latest point and updates its time
const HEARTBEAT_RADIUS_METERS = 60;
const HEARTBEAT_INTERVAL_MS = 120_000;
const MIN_POINT_GAP_MS = 30_000;
const MAX_ACCURACY_METERS = 18;
const BOUNDARY_HYSTERESIS_METERS = 10;
const CONFIRM_CLUSTER_METERS = 25;
const CONFIRM_SAMPLES = 3;
const WFH_RADIUS_METERS = 20; // backend WFH_RADIUS_M
const DEFAULT_UNIT_RADIUS_METERS = 50; // backend DEFAULT_ONSITE_RADIUS_M
const IOS_TRACK_INTERVAL_MS = 20_000; // iOS foreground tracking: one native fix every 20 s
const IOS_TRACK_MAX_WAIT_MS = 6_000;

/**
 * Live tracking rules (same in the Android background service ShiftTrackingService.kt):
 * 1. Base boundary: ONSITE = unit's registered radius (area_meters), WFH = 20m around the punch-in point,
 *    OFFSITE = no base. Inside the base no record is made.
 * 2. Exit: confirmed by 3 consecutive readings outside radius + 10m, then the first point is sent
 *    (and, for ONSITE, a site-leave alert).
 * 3. Outside: a new point only when the worker is more than 65m from every point the backend created.
 *    Within 65m of the latest point, a ping every 2 minutes only updates that point's time on the backend.
 *    A new area must be confirmed by 3 readings in the same spot, so a single drift jump makes no point.
 */
export const LiveShiftTracker: React.FC = () => {
  const { isAuthenticated, currentUser } = useAuthStore();
  const { isShiftActive, workMode, punchInCoords, syncTodayShiftStatus, setShiftActive } = useShiftTrackingStore();
  const webViewRef = useRef<any>(null);

  // Unit Center Coordinates state (radius = unit's registered radius)
  const [unitCoords, setUnitCoords] = useState<{ lat: number; lon: number; radius: number } | null>(null);
  // True once every unit lookup has finished (found or not), so ONSITE tracking starts with the real radius
  const [unitLookupDone, setUnitLookupDone] = useState(false);

  // References to keep tracking state persistent without causing re-renders
  const isOutsideUnitRef = useRef<boolean>(false);
  const outsideStreakRef = useRef<number>(0);
  const isSendingRef = useRef<boolean>(false);
  const lastPingSentTimeRef = useRef<number>(0);
  // Points the backend actually created (status "ok") in the current backend session
  const anchorsRef = useRef<Array<{ lat: number; lon: number }>>([]);
  const sessionIdRef = useRef<number>(0);
  const pendingRef = useRef<{ lat: number; lon: number; count: number } | null>(null);

  const empCode = currentUser?.empCode || currentUser?.username || '';
  const role = currentUser?.role;
  const isTrackableWorker =
    isAuthenticated &&
    Boolean(empCode) &&
    role !== 'SUPER_ADMIN' &&
    role !== 'ADMIN' &&
    role !== 'CLIENT';

  // 1. Sync Today's Shift Active status
  useEffect(() => {
    if (!isTrackableWorker) {
      setShiftActive(false);
      return;
    }
    syncTodayShiftStatus(empCode);
  }, [isTrackableWorker, empCode, syncTodayShiftStatus, setShiftActive]);

  // 2. Resolve assigned unit GPS coordinates + registered radius
  const loginUnitLat = currentUser?.assignedUnitLatitude;
  const loginUnitLon = currentUser?.assignedUnitLongitude;
  const loginUnitRadius = currentUser?.assignedUnitRadiusMeters;
  const userUnit = currentUser?.branchOrUnit || (currentUser as any)?.scope?.unit_code || '';

  useEffect(() => {
    if (!isTrackableWorker || !isShiftActive) return;
    let cancelled = false;
    setUnitLookupDone(false);

    const isValid = (lat: number, lon: number) => !isNaN(lat) && !isNaN(lon) && lat !== 0 && lon !== 0;

    const resolveUnit = async () => {
      // 1. Mobile API: unit coordinates + registered radius (UNIT_DISTANCE = pay_unit_master.area_meters).
      //    Always called, even when login already has the coordinates, because only this API has the radius.
      let apiRadius = 0;
      if (empCode) {
        try {
          const res: any = await staffApi.getUnitCoords(empCode);
          if (res.success && res.data) {
            const raw = res.data;
            const list = Array.isArray(raw) ? raw : (raw as any).results || [raw];
            const c = list[0];
            if (c) {
              const uLat = parseFloat(c.UNIT_LATTITUDE || c.unit_latitude || c.LATTITUDE || '0');
              const uLon = parseFloat(c.UNIT_LONGTITUDE || c.unit_longitude || c.LONGTITUDE || '0');
              const rad = parseFloat(c.UNIT_DISTANCE || c.unit_distance || c.DISTANCE || c.distance || c.AREA_METERS || c.area_meters || '0');
              apiRadius = rad > 0 ? rad : 0;
              if (isValid(uLat, uLon)) {
                if (!cancelled) setUnitCoords({ lat: uLat, lon: uLon, radius: apiRadius || DEFAULT_UNIT_RADIUS_METERS });
                return;
              }
            }
          }
        } catch {}
      }

      const radius =
        apiRadius || (loginUnitRadius && loginUnitRadius > 0 ? loginUnitRadius : 0) || DEFAULT_UNIT_RADIUS_METERS;

      // 2. Coordinates from login data
      if (loginUnitLat && loginUnitLon && isValid(loginUnitLat, loginUnitLon)) {
        if (!cancelled) setUnitCoords({ lat: loginUnitLat, lon: loginUnitLon, radius });
        return;
      }

      // 3. Last resort: units master API (only when the mobile API gave no coordinates)
      if (userUnit) {
        try {
          const res = await apiClient.get<any>(`${API_ENDPOINTS.UNITS}?search=${encodeURIComponent(userUnit)}`);
          if (res.success && res.data) {
            const list = Array.isArray(res.data) ? res.data : res.data.results || [];
            const found =
              list.find(
                (u: any) =>
                  String(u.unit_code || '').trim().toLowerCase() === userUnit.trim().toLowerCase() ||
                  String(u.unit_name || '').trim().toLowerCase() === userUnit.trim().toLowerCase()
              ) || (list.length === 1 ? list[0] : null);
            if (found) {
              const uLat = parseFloat(found.unit_lattitude);
              const uLon = parseFloat(found.unit_longtitude);
              const masterRadius = parseFloat(
                found.area_meters || found.allowed_radius || found.geofence_radius || found.radius || '0'
              );
              if (isValid(uLat, uLon) && !cancelled) {
                setUnitCoords({ lat: uLat, lon: uLon, radius: masterRadius > 0 ? masterRadius : radius });
              }
            }
          }
        } catch {}
      }
    };

    resolveUnit().finally(() => {
      if (!cancelled) setUnitLookupDone(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isTrackableWorker, isShiftActive, empCode, loginUnitLat, loginUnitLon, loginUnitRadius, userUnit]);

  // 3. Android Native Foreground Service & Background Location Permission
  // Use native background tracking service on both Android & iOS (CoreLocation NSURLSession upload)
  const useNativeAndroidTracker = Boolean(LiveLocationModule?.startTracking);
  // iOS: only use JS foreground polling when native startTracking is unavailable
  const useNativeIosTracker =
    Platform.OS === 'ios' &&
    !useNativeAndroidTracker &&
    typeof LiveLocationModule?.getAccurateLocation === 'function';
  const handleMessageRef = useRef<((event: any) => Promise<void>) | null>(null);
  const lastGpsOffAlertRef = useRef<number>(0);

  useEffect(() => {
    if (!isTrackableWorker || !isShiftActive || Platform.OS !== 'android') return;
    let active = true;
    const checkGps = async () => {
      const enabled = await isDeviceGpsEnabled();
      if (!active || enabled) return;
      const now = Date.now();
      if (now - lastGpsOffAlertRef.current < 5 * 60 * 1000) return;
      lastGpsOffAlertRef.current = now;
      mobileSettingsApi
        .reportGpsOff(
          empCode,
          currentUser?.name || empCode,
          currentUser?.companyId || (currentUser?.scope as any)?.comp_code || '',
          currentUser?.branchOrUnit || ''
        )
        .catch(() => {});
    };
    checkGps();
    const timer = setInterval(checkGps, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isTrackableWorker, isShiftActive, empCode, currentUser]);

  useEffect(() => {
    if (!useNativeAndroidTracker) {
      if (isTrackableWorker && isShiftActive && Platform.OS === 'android') {
        PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION).catch(() => {});
      }
      return;
    }

    if (!isTrackableWorker || !isShiftActive) {
      Promise.resolve(LiveLocationModule?.stopTracking?.()).catch(() => {});
      return;
    }

    let cancelled = false;
    const ensurePermissionsAndStart = async () => {
      try {
        if (Platform.OS === 'android') {
          let fineGranted = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
          );
          if (!fineGranted) {
            const res = await PermissionsAndroid.request(
              PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
            );
            fineGranted = res === PermissionsAndroid.RESULTS.GRANTED;
          }
          if (!fineGranted || cancelled) return;

          // Android 10+ (API 29+) requires ACCESS_BACKGROUND_LOCATION for tracking after app close.
          // Show unified permission disclosure modal if permission is not yet granted.
          if (typeof Platform.Version === 'number' && Platform.Version >= 29) {
            const bgPerm = 'android.permission.ACCESS_BACKGROUND_LOCATION' as any;
            const bgGranted = await PermissionsAndroid.check(bgPerm);
            if (!bgGranted) {
              usePermissionStore.getState().showModal();
            }
          }
        } else {
          // iOS: verify/request native CoreLocation permission (WhenInUse -> Always)
          const perm = await LiveLocationModule.getPermissionStatus?.();
          if (perm?.location !== 'granted') {
            const locRes = await LiveLocationModule.requestLocationPermission?.();
            if (locRes !== 'granted' || cancelled) return;
          }
        }

        if (cancelled) return;
        // ONSITE: wait until the unit lookup finished so the service starts with the registered radius
        if (workMode === 'ONSITE' && !unitLookupDone) return;
        const baseLabel = currentUser?.branchOrUnit || 'Field Location';
        const unitLabel =
          workMode === 'WFH' ? `[WFH] ${baseLabel}` : workMode === 'OFFSITE' ? `[OFFSITE] ${baseLabel}` : baseLabel;
        const baseCoords =
          workMode === 'ONSITE'
            ? unitCoords
            : workMode === 'WFH'
            ? punchInCoords
            : null;
        const baseRadius =
          workMode === 'ONSITE'
            ? unitCoords?.radius || DEFAULT_UNIT_RADIUS_METERS
            : workMode === 'WFH'
            ? WFH_RADIUS_METERS
            : 0;
        const empName = currentUser?.name || empCode;
        const compCode = currentUser?.companyId || '';
        await LiveLocationModule.startTracking(
          empCode,
          empName,
          compCode,
          apiConfig.getBaseUrl(),
          ANDROID_API_KEY,
          unitLabel,
          baseCoords?.lat || 0,
          baseCoords?.lon || 0,
          baseCoords ? baseRadius : 0
        );
      } catch (e) {
        console.warn('[LiveShiftTracker] Native tracking start error:', e);
      }
    };

    ensurePermissionsAndStart();

    return () => {
      cancelled = true;
    };
  }, [useNativeAndroidTracker, isTrackableWorker, isShiftActive, workMode, punchInCoords, empCode, unitCoords, unitLookupDone, currentUser?.branchOrUnit]);

  useEffect(() => {
    if (!useNativeIosTracker || !isTrackableWorker || !isShiftActive) return;
    let stopped = false;
    const poll = () => {
      LiveLocationModule.getAccurateLocation(MAX_ACCURACY_METERS, IOS_TRACK_MAX_WAIT_MS)
        .then((fix: any) => {
          if (stopped || !fix) return;
          handleMessageRef.current?.({
            nativeEvent: {
              data: JSON.stringify({
                type: 'LOCATION',
                latitude: fix.latitude,
                longitude: fix.longitude,
                accuracy: fix.accuracy,
                timestamp: fix.time || Date.now(),
              }),
            },
          });
        })
        .catch(() => {});
    };
    poll();
    const timer = setInterval(poll, IOS_TRACK_INTERVAL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [useNativeIosTracker, isTrackableWorker, isShiftActive]);

  if (!isTrackableWorker || !isShiftActive || useNativeAndroidTracker) {
    return null;
  }

  /**
   * Send live GPS ping to /api/attendance/tracking/location/
   */
  const sendPingToBackend = async (lat: number, lon: number, accuracy?: number) => {
    if (isSendingRef.current) return;
    isSendingRef.current = true;
    // Counted from the attempt, so a failing server is retried after the gap, not on every reading
    lastPingSentTimeRef.current = Date.now();
    try {
      const res = await apiClient.post<any>(
        '/api/attendance/tracking/location/',
        {
          emp_code: empCode,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lon.toFixed(6)),
          accuracy: typeof accuracy === 'number' ? Number(accuracy.toFixed(1)) : undefined,
          recorded_at: new Date().toISOString(),
        }
      );
      if (res.success && res.data && typeof res.data === 'object') {
        const respSessionId = Number(res.data.session_id) || 0;
        // A new backend session (new punch-in) means the old points no longer exist there
        if (respSessionId > 0 && respSessionId !== sessionIdRef.current) {
          sessionIdRef.current = respSessionId;
          anchorsRef.current = [];
        }
        // Only a point the backend really created becomes an anchor ("skipped" = time update / filtered)
        if (res.data.status === 'ok') {
          if (anchorsRef.current.length >= 200) anchorsRef.current.shift();
          anchorsRef.current.push({ lat, lon });
        }
      }
    } catch {
      // Silent fail so tracking never disrupts UI
    } finally {
      isSendingRef.current = false;
    }
  };

  /**
   * Handle incoming GPS coordinate from WebView
   */
  const handleMessage = async (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type !== 'LOCATION' || !data.latitude || !data.longitude) return;

      const currentLat = parseFloat(data.latitude);
      const currentLon = parseFloat(data.longitude);
      if (isNaN(currentLat) || isNaN(currentLon) || currentLat === 0 || currentLon === 0) return;

      // 1. Drop low-accuracy readings (> 18m: indoor Wi-Fi/cell fixes that cause drift)
      const accuracy = typeof data.accuracy === 'number' ? data.accuracy : undefined;
      if (accuracy && accuracy > MAX_ACCURACY_METERS) {
        return;
      }
      const nowMs = Date.now();

      // 2. Base boundary (ONSITE unit registered radius / WFH 20m). Inside = no record at all.
      let justExited = false;
      const activeBase = workMode === 'ONSITE' ? unitCoords : workMode === 'WFH' ? punchInCoords : null;
      if (activeBase && activeBase.lat && activeBase.lon) {
        const distFromUnit = getDistanceInMeters(
          currentLat,
          currentLon,
          activeBase.lat,
          activeBase.lon
        );

        const perimeterRadius =
          workMode === 'WFH' ? WFH_RADIUS_METERS : unitCoords?.radius || DEFAULT_UNIT_RADIUS_METERS;

        // CASE 1: Worker base perimeter ke andar hai -> NO RECORD
        if (distFromUnit <= perimeterRadius) {
          isOutsideUnitRef.current = false;
          outsideStreakRef.current = 0;
          pendingRef.current = null;
          return;
        }

        // CASE 2: Worker pehli baar perimeter se bahar nikla (+10m band, confirmed by consecutive readings)
        if (!isOutsideUnitRef.current) {
          if (distFromUnit <= perimeterRadius + BOUNDARY_HYSTERESIS_METERS) {
            outsideStreakRef.current = 0;
            return;
          }
          outsideStreakRef.current += 1;
          if (outsideStreakRef.current < CONFIRM_SAMPLES) return;
          outsideStreakRef.current = 0;
          if (workMode === 'ONSITE') {
            reportSiteLeaveAlert({
              empCode,
              empName: currentUser?.name || empCode,
              compCode: currentUser?.companyId || '',
              unitName: currentUser?.branchOrUnit || 'Assigned Site',
              distanceMeters: distFromUnit,
              allowedRadiusMeters: perimeterRadius,
              latitude: currentLat,
              longitude: currentLon,
            }).catch(() => {});
          }
          isOutsideUnitRef.current = true;
          const distText = `${Math.round(distFromUnit)}m from site`;
          useNotificationStore.getState().addNotification({
            title: 'Duty Boundary Warning',
            message: `You have moved outside your designated post perimeter (${distText}). Please return to your post immediately.`,
            type: 'warning',
            category: 'GEOFENCE',
            distanceInfo: distText,
            targetScreen: 'UnifiedDashboard',
          });
          showToast({
            type: 'warning',
            title: 'Duty Boundary Warning',
            message: `You are ${distText}. Please return to your duty post immediately.`,
            duration: 4500,
          });
          justExited = true;
        }
      }

      // CASE 3: Outside the base -> one point per 65m area
      const anchors = anchorsRef.current;
      const lastAnchor = anchors.length > 0 ? anchors[anchors.length - 1] : null;
      const nearAnyAnchor = anchors.some(
        (a) => getDistanceInMeters(currentLat, currentLon, a.lat, a.lon) <= POINT_RADIUS_METERS
      );
      if (nearAnyAnchor) {
        // Within 65m of an existing point: no new point. Near the latest point, refresh its time every 2 min
        // (backend updates the latest point's recorded_at instead of inserting).
        pendingRef.current = null;
        if (
          lastAnchor &&
          getDistanceInMeters(currentLat, currentLon, lastAnchor.lat, lastAnchor.lon) <= HEARTBEAT_RADIUS_METERS &&
          nowMs - lastPingSentTimeRef.current >= HEARTBEAT_INTERVAL_MS
        ) {
          await sendPingToBackend(currentLat, currentLon, accuracy);
        }
        return;
      }

      if (lastPingSentTimeRef.current > 0 && nowMs - lastPingSentTimeRef.current < MIN_POINT_GAP_MS) {
        return;
      }

      // New area: confirm with 3 readings in the same spot (a single drift jump never makes a point).
      // The exit reading itself was already confirmed above.
      if (!justExited) {
        const pending = pendingRef.current;
        if (
          !pending ||
          getDistanceInMeters(currentLat, currentLon, pending.lat, pending.lon) > CONFIRM_CLUSTER_METERS
        ) {
          pendingRef.current = { lat: currentLat, lon: currentLon, count: 1 };
          return;
        }
        pending.count += 1;
        if (pending.count < CONFIRM_SAMPLES) return;
      }
      pendingRef.current = null;
      await sendPingToBackend(currentLat, currentLon, accuracy);
    } catch {
      // Ignore
    }
  };

  handleMessageRef.current = handleMessage;

  if (useNativeIosTracker) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: -9999, width: 10, height: 10, opacity: 0.01, overflow: 'hidden' }}
    >
      <WebViewComponent
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: TRACKER_HTML, baseUrl: 'https://localhost' }}
        onMessage={handleMessage}
        javaScriptEnabled
        domStorageEnabled
        geolocationEnabled
      />
    </View>
  );
};
