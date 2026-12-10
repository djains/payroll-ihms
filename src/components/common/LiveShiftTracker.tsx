import React, { useEffect, useRef, useState } from 'react';
import { View, Platform, PermissionsAndroid, NativeModules } from 'react-native';
import { WebView } from 'react-native-webview';
import { useAuthStore } from '../../store/authStore';
import { useShiftTrackingStore } from '../../store/shiftTrackingStore';
import { useNotificationStore } from '../../store/notificationStore';
import { usePermissionStore } from '../../store/permissionStore';
import { showToast } from '../../store/toastStore';
import { apiClient, API_ENDPOINTS, staffApi } from '../../api';
import { ANDROID_API_KEY, apiConfig } from '../../api/config';
import { reportSiteLeaveAlert } from '../../services/fcmNotificationService';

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

/**
 * 20-Meter Movement Tracker:
 * 1. Base Boundary: Jab tak worker company/assigned unit ke 20 meter ke andar hai,
 *    tab tak koi live tracking record generate nahi hota.
 * 2. Exit Trigger: Jaise hi worker assigned site se > 20 meters bahar nikalta hai,
 *    pehla live tracking record SQL (pay_geolocation_address) me banta hai.
 * 3. Continuous Step Tracking: Uske baad jis jagah pichla record bana tha,
 *    agar worker wahan se aur >= 20 meters dur jata hai, toh agla live track record banta hai.
 */
export const LiveShiftTracker: React.FC = () => {
  const { isAuthenticated, currentUser } = useAuthStore();
  const { isShiftActive, workMode, punchInCoords, syncTodayShiftStatus, setShiftActive } = useShiftTrackingStore();
  const webViewRef = useRef<any>(null);

  // Unit Center Coordinates state
  const [unitCoords, setUnitCoords] = useState<{ lat: number; lon: number; radius?: number } | null>(null);

  // References to keep tracking state persistent without causing re-renders
  const lastLoggedRef = useRef<{ lat: number; lon: number } | null>(null);
  const isOutsideUnitRef = useRef<boolean>(false);
  const isSendingRef = useRef<boolean>(false);
  const cachedAddrRef = useRef<string>('');
  const lastReverseGeoTimeRef = useRef<number>(0);
  const lastPingSentTimeRef = useRef<number>(0);
  const loggedAnchorsRef = useRef<Array<{ lat: number; lon: number }>>([]);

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

  // 2. Resolve Assigned Unit GPS Coordinates from store or master_unit API
  useEffect(() => {
    if (!isTrackableWorker || !isShiftActive) return;

    let resolvedLat = currentUser?.assignedUnitLatitude;
    let resolvedLon = currentUser?.assignedUnitLongitude;

    if (resolvedLat && resolvedLon && !isNaN(resolvedLat) && !isNaN(resolvedLon)) {
      setUnitCoords({ lat: resolvedLat, lon: resolvedLon, radius: 50 });
      return;
    }

    // Primary: Fetch live unit coordinates & radius directly from Mobile API
    if (empCode) {
      staffApi.getUnitCoords(empCode).then((res: any) => {
        if (res.success && res.data) {
          const raw = res.data;
          const list = Array.isArray(raw) ? raw : (raw as any).results || [raw];
          const c = list[0];
          if (c) {
            const uLat = parseFloat(c.UNIT_LATTITUDE || c.unit_latitude || c.LATTITUDE || '0');
            const uLon = parseFloat(c.UNIT_LONGTITUDE || c.unit_longitude || c.LONGTITUDE || '0');
            const rad = parseFloat(c.UNIT_DISTANCE || c.unit_distance || c.DISTANCE || c.distance || c.AREA_METERS || c.area_meters || '0');
            if (!isNaN(uLat) && !isNaN(uLon) && uLat !== 0 && uLon !== 0) {
              setUnitCoords({ lat: uLat, lon: uLon, radius: rad > 0 ? rad : 50 });
              return;
            }
          }
        }
      }).catch(() => {});
    }

    // Fallback: Fetch unit coordinates from master_unit / units API
    const userUnit = currentUser?.branchOrUnit || (currentUser as any)?.scope?.unit_code || '';
    if (userUnit) {
      apiClient.get<any>(`${API_ENDPOINTS.UNITS}?search=${encodeURIComponent(userUnit)}`).then((res) => {
        if (res.success && res.data) {
          const list = Array.isArray(res.data) ? res.data : res.data.results || [];
          const found = list.find(
            (u: any) =>
              String(u.unit_code || '').trim().toLowerCase() === userUnit.trim().toLowerCase() ||
              String(u.unit_name || '').trim().toLowerCase() === userUnit.trim().toLowerCase()
          ) || (list.length === 1 ? list[0] : null);

          if (found) {
            const uLat = parseFloat(found.unit_lattitude);
            const uLon = parseFloat(found.unit_longtitude);
            const uRadius = parseFloat(found.allowed_radius || found.geofence_radius || found.radius || '0') || undefined;
            if (!isNaN(uLat) && !isNaN(uLon) && uLat !== 0 && uLon !== 0) {
              setUnitCoords({ lat: uLat, lon: uLon, radius: uRadius });
            }
          }
        }
      }).catch(() => {});
    }
  }, [isTrackableWorker, isShiftActive, currentUser]);

  // 3. Android Native Foreground Service & Background Location Permission
  const useNativeAndroidTracker = Platform.OS === 'android' && Boolean(LiveLocationModule);

  useEffect(() => {
    if (!useNativeAndroidTracker) {
      if (isTrackableWorker && isShiftActive && Platform.OS === 'android') {
        PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION).catch(() => {});
      }
      return;
    }

    if (!isTrackableWorker || !isShiftActive) {
      LiveLocationModule.stopTracking?.().catch(() => {});
      return;
    }

    let cancelled = false;
    const ensurePermissionsAndStart = async () => {
      try {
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

        if (cancelled) return;
        const baseLabel = currentUser?.branchOrUnit || 'Field Location';
        const unitLabel =
          workMode === 'WFH' ? `[WFH] ${baseLabel}` : workMode === 'OFFSITE' ? `[OFFSITE] ${baseLabel}` : baseLabel;
        const baseCoords =
          workMode === 'ONSITE'
            ? unitCoords
            : workMode === 'WFH'
            ? punchInCoords
            : null;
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
          baseCoords?.lon || 0
        );
      } catch (e) {
        console.warn('[LiveShiftTracker] Native tracking start error:', e);
      }
    };

    ensurePermissionsAndStart();

    return () => {
      cancelled = true;
    };
  }, [useNativeAndroidTracker, isTrackableWorker, isShiftActive, workMode, punchInCoords, empCode, unitCoords, currentUser?.branchOrUnit]);

  if (!isTrackableWorker || !isShiftActive || useNativeAndroidTracker) {
    return null;
  }

  /**
   * Send live GPS ping to /api/attendance/tracking/location/
   */
  const sendPingToBackend = async (
    lat: number,
    lon: number,
    _distanceInfo: string,
    accuracy?: number
  ) => {
    if (isSendingRef.current) return;
    isSendingRef.current = true;
    try {
      await apiClient.post<any>(
        '/api/attendance/tracking/location/',
        {
          emp_code: empCode,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lon.toFixed(6)),
          accuracy: typeof accuracy === 'number' ? Number(accuracy.toFixed(1)) : undefined,
          recorded_at: new Date().toISOString(),
        },
        { 'X-API-Key': ANDROID_API_KEY }
      );

      // Record this point and timestamp as the last logged position
      lastLoggedRef.current = { lat, lon };
      lastPingSentTimeRef.current = Date.now();
      if (loggedAnchorsRef.current.length >= 200) loggedAnchorsRef.current.shift();
      loggedAnchorsRef.current.push({ lat, lon });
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

      // 1. Filter out low accuracy GPS readings (> 25 meters) to avoid false distance jumps
      if (data.accuracy && data.accuracy > 25) {
        return;
      }

      // 2. Enforce 30-second minimum cooldown so out-of-location API is not spammed
      const nowMs = Date.now();
      if (lastPingSentTimeRef.current > 0 && nowMs - lastPingSentTimeRef.current < 30_000) {
        return;
      }

      // Dynamic radius fetched from unit config (or WFH 20m, fallback 50m only if unconfigured)
      const dynamicRadius =
        workMode === 'WFH'
          ? 20
          : unitCoords?.radius && unitCoords.radius > 0
          ? unitCoords.radius
          : currentUser?.assignedUnitRadiusMeters && currentUser.assignedUnitRadiusMeters > 0
          ? currentUser.assignedUnitRadiusMeters
          : 50;

      // 3. Check distance from Assigned Base (On-Site unit or WFH punch-in point)
      const activeBase = workMode === 'ONSITE' ? unitCoords : workMode === 'WFH' ? punchInCoords : null;
      if (activeBase && activeBase.lat && activeBase.lon) {
        const distFromUnit = getDistanceInMeters(
          currentLat,
          currentLon,
          activeBase.lat,
          activeBase.lon
        );

        const perimeterRadius = workMode === 'WFH' ? 20 : unitCoords?.radius || 50;

        // CASE 1: Worker base perimeter ke andar hai -> NO RECORD
        if (distFromUnit <= perimeterRadius) {
          isOutsideUnitRef.current = false;
          // Reset last logged location so jab woh bahar niklega, turant naya base ban sake
          lastLoggedRef.current = null;
          return;
        }

        // CASE 2: Worker pehli baar perimeter se bahar nikla (> perimeterRadius + 10m hysteresis prevents boundary jitter)
        if (!isOutsideUnitRef.current) {
          if (distFromUnit > (perimeterRadius + 10)) {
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
            const nearExistingAnchor = loggedAnchorsRef.current.some(
              (a) => getDistanceInMeters(currentLat, currentLon, a.lat, a.lon) <= dynamicRadius
            );
            if (!nearExistingAnchor) {
              await sendPingToBackend(currentLat, currentLon, distText, data.accuracy);
            }
          }
          return;
        }
      }

      // CASE 3: Worker pehle se bahar hai -> Dynamic radius anchor check (no duplicate close points)
      const nearExistingAnchor = loggedAnchorsRef.current.some(
        (a) => getDistanceInMeters(currentLat, currentLon, a.lat, a.lon) <= dynamicRadius
      );
      if (nearExistingAnchor) {
        return;
      }

      if (lastLoggedRef.current) {
        const distFromLastPing = getDistanceInMeters(
          currentLat,
          currentLon,
          lastLoggedRef.current.lat,
          lastLoggedRef.current.lon
        );

        if (distFromLastPing >= dynamicRadius) {
          // Moved >= dynamicRadius outside all existing anchors -> Log new point
          await sendPingToBackend(currentLat, currentLon, `Moved +${Math.round(distFromLastPing)}m`, data.accuracy);
        }
      } else {
        // Fallback if no unit coordinates were configured
        await sendPingToBackend(currentLat, currentLon, 'On-field tracking', data.accuracy);
      }
    } catch {
      // Ignore
    }
  };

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
