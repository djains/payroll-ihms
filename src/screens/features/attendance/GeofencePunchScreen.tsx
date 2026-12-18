import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  PermissionsAndroid,
  Platform,
  Image,
  ActivityIndicator,
  Modal,
  NativeModules,
  NativeEventEmitter,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchCamera } from 'react-native-image-picker';
import { WebView } from 'react-native-webview';
import Ionicons from 'react-native-vector-icons/Ionicons';

const WebViewComponent: any = WebView;
import { styles } from './GeofencePunchScreen.styles';
import { AppScreenContainer, AppIcon, CustomAlertModal, CustomAlertButton } from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useAuthStore } from '../../../store/authStore';
import { useShiftTrackingStore, WorkMode, getPersistedWorkModeForToday } from '../../../store/shiftTrackingStore';
import { showToast } from '../../../store/toastStore';
import { requestIosLocationPermission, requestIosCameraPermission } from '../../../services/permission.service';
import { staffApi } from '../../../api/staff.api';
import { apiClient } from '../../../api/client';
import { colors } from '../../../theme/colors';
import { ms } from '../../../theme/responsive';
import { useTranslation } from '../../../i18n';

// Fallback radius if not specified by unit master
const DEFAULT_GEOFENCE_RADIUS = 50; // metres

// Native fast + accurate GPS (Android FusedLocation, iOS CoreLocation in ios/IH/NGNativeModules.m),
// with a fake/simulated-location flag on both. Falls back to the WebView geolocation if the module is missing.
const LiveLoc = NativeModules.LiveLocationModule;
const USE_NATIVE_GPS =
  (Platform.OS === 'android' || Platform.OS === 'ios') && typeof LiveLoc?.getAccurateLocation === 'function';
const PUNCH_TARGET_ACCURACY_M = 20; // stop searching once this good
const PUNCH_GPS_MAX_WAIT_MS = 15000; // otherwise use the best fix after this long
const MAX_PUNCH_ACCURACY_ONSITE_M = 50; // geofence decisions need a reasonably good fix
const MAX_PUNCH_ACCURACY_OTHER_M = 100;

type NativeGpsFix = {
  latitude: number;
  longitude: number;
  accuracy: number;
  isMock: boolean;
  final: boolean;
};

/** Haversine formula – returns distance in metres between two GPS coords */
function haversineMeters(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): number {
  const R = 6371000;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(Δφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const GeofencePunchScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16);
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  // Unit / Geofence anchor coords from assigned unit in MySQL (Strictly from master_unit, 0 means not yet configured)
  const [unitLat, setUnitLat] = useState<number>(
    (currentUser as any)?.assignedUnitLatitude ? Number((currentUser as any).assignedUnitLatitude) : 0
  );
  const [unitLon, setUnitLon] = useState<number>(
    (currentUser as any)?.assignedUnitLongitude ? Number((currentUser as any).assignedUnitLongitude) : 0
  );
  const [geofenceRadius, setGeofenceRadius] = useState<number>(DEFAULT_GEOFENCE_RADIUS);
  const [unitName, setUnitName] = useState<string>(currentUser?.branchOrUnit || '');
  const [_unitCode, setUnitCode] = useState<string>((currentUser as any)?.scope?.unit_code || '');
  const [_clientCode, setClientCode] = useState<string>((currentUser as any)?.scope?.client_code || '');
  const [clientName, setClientName] = useState<string>('');
  const [locationArea, setLocationArea] = useState<string>('');
  const [locationCity, setLocationCity] = useState<string>('');
  const [_clientWiseState, setClientWiseState] = useState<string>('');
  const [_deptCode, setDeptCode] = useState<string>('');
  const [inTime, setInTime] = useState<string>('');
  const [_workingHours, setWorkingHours] = useState<string>('');
  const [shiftType, setShiftType] = useState<string>('');
  const [shiftWindow, setShiftWindow] = useState<{ from?: string; to?: string } | null>(null);
  const storeWorkMode = useShiftTrackingStore((s) => s.workMode);
  const [selectedMode, setSelectedMode] = useState<WorkMode>(storeWorkMode || 'ONSITE');
  const [resolvedCurrentAddress, setResolvedCurrentAddress] = useState<string>('');

  useEffect(() => {
    setSelectedMode(storeWorkMode || 'ONSITE');
  }, [storeWorkMode]);

  // Accordion dropdown state for Site & Shift details
  // Middle tabs: face verification / live location map
  const [punchTab, setPunchTab] = useState<'map' | 'face'>('face');
  const [pagerWidth, setPagerWidth] = useState<number>(0);
  // Responsive layout: compact on short screens / large system font, centred column on tablets
  const { width: winWidth, height: winHeight, fontScale } = useWindowDimensions();
  const isCompact = winHeight < 700 || fontScale > 1.15;
  const isWide = winWidth >= 600;
  const colStyle = isWide ? { width: '100%' as const, maxWidth: 560, alignSelf: 'center' as const } : null;
  const pagerRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  // Sync fresh unit coordinates and employee site profile directly from live MySQL backend
  useEffect(() => {
    const fetchUnitCoords = async () => {
      try {
        const empCode = currentUser?.empCode || currentUser?.username || '';
        const userUnitCode = (currentUser as any)?.scope?.unit_code || currentUser?.branchOrUnit || '';

        let gotLiveRadius = false;
        // 0. Fetch live Master Unit coordinates & Geofence Distance directly from Mobile API (Accessible by staff)
        if (empCode) {
          try {
            const mCoordsRes = await staffApi.getUnitCoords(empCode);
            if (mCoordsRes.success && mCoordsRes.data) {
              const rawData = mCoordsRes.data;
              const coordsList = Array.isArray(rawData) ? rawData : (rawData as any).results || [rawData];
              const cObj = coordsList[0];
              if (cObj) {
                const latVal = parseFloat(cObj.UNIT_LATTITUDE || cObj.unit_latitude || cObj.LATTITUDE || cObj.latitude || '0');
                const lonVal = parseFloat(cObj.UNIT_LONGTITUDE || cObj.unit_longitude || cObj.LONGTITUDE || cObj.longitude || '0');
                const distVal = parseFloat(cObj.UNIT_DISTANCE || cObj.unit_distance || cObj.DISTANCE || cObj.distance || cObj.AREA_METERS || cObj.area_meters || '0');
                const uName = cObj.UNIT_NAME || cObj.unit_name;
                const uCode = cObj.UNIT_CODE || cObj.unit_code;
                const uAddr = cObj.UNIT_ADDRESS || cObj.unit_address || cObj.ADDRESS || cObj.address;

                if (!isNaN(latVal) && !isNaN(lonVal) && latVal !== 0 && lonVal !== 0) {
                  setUnitLat(latVal);
                  setUnitLon(lonVal);
                }
                if (!isNaN(distVal) && distVal > 0) {
                  setGeofenceRadius(distVal);
                  gotLiveRadius = true;
                }
                if (uName) setUnitName(uName);
                if (uCode) setUnitCode(uCode);
                if (uAddr) setLocationArea(uAddr);
              }
            }
          } catch (mErr) {
            console.warn('[Punch] Mobile unit coords error:', mErr);
          }
        }

        // 1. Fetch live Master Unit directly from SQL master_unit
        let resolvedUnitObj: any = null;
        const targetLower = userUnitCode.trim().toLowerCase();
        try {
          const unitsRes = await apiClient.get<any>(`/api/masters/units/`);
          if (unitsRes.success && unitsRes.data) {
            const uList = Array.isArray(unitsRes.data) ? unitsRes.data : unitsRes.data.results || [];
            resolvedUnitObj =
              uList.find(
                (u: any) =>
                  String(u.unit_code || '').trim().toLowerCase() === targetLower ||
                  String(u.unit_name || '').trim().toLowerCase() === targetLower
              ) || (uList.length === 1 ? uList[0] : null);
          }
        } catch {}

        if (resolvedUnitObj) {
          const uObj = resolvedUnitObj;
          if (uObj.unit_name) setUnitName(uObj.unit_name);
          if (uObj.unit_code) setUnitCode(uObj.unit_code);
          if (uObj.client_code) setClientCode(uObj.client_code);
          if (uObj.unit_city) setLocationCity(uObj.unit_city);
          if (uObj.state_name) setClientWiseState(uObj.state_name);
          const area = uObj.unit_add1 || uObj.unit_add2 || uObj.unit_city || 'Premises Address';
          setLocationArea(area);

          if (uObj.area_meters && !gotLiveRadius) {
            const rad = parseFloat(uObj.area_meters);
            if (!isNaN(rad) && rad > 0) setGeofenceRadius(rad);
          }
          const uLat = parseFloat(uObj.unit_lattitude);
          const uLon = parseFloat(uObj.unit_longtitude);
          if (!isNaN(uLat) && !isNaN(uLon) && uLat !== 0 && uLon !== 0) {
            setUnitLat(uLat);
            setUnitLon(uLon);
          }

          if (uObj.shift_type) {
            setShiftType(uObj.shift_type === 'General' ? 'General Shift' : uObj.shift_type);
          }
          if (uObj.in_time && uObj.out_time) {
            setInTime(`${uObj.in_time} - ${uObj.out_time}`);
            if (uObj.working_hours) setWorkingHours(`${uObj.working_hours} Hrs`);
          } else if (uObj.in_time) {
            setInTime(uObj.in_time);
          }
        }

        // 1.1 Fetch Assigned Shift for Employee directly from Mobile API (/api/mobile/GetEmployeeShift/)
        if (empCode) {
          try {
            const today = new Date();
            const curMonth = today.getMonth() + 1;
            const curYear = today.getFullYear();
            const shiftUrl = `/api/mobile/GetEmployeeShift/?emp_code=${empCode}&month=${curMonth}&year=${curYear}`;
            console.log(`[API CALL] 🌐 GET ${shiftUrl}`);
            const shiftRes = await staffApi.getEmployeeShift(empCode, curMonth, curYear);
            console.log(`[API RESPONSE] 📥 GET ${shiftUrl}:`, {
              success: shiftRes.success,
              today: shiftRes.data?.today,
              shiftsCount: shiftRes.data?.shifts?.length ?? 0,
            });
            if (shiftRes.success && shiftRes.data) {
              const data = shiftRes.data;
              const shiftList: any[] = data.shifts || [];
              const todayInfo = data.today;

              // Helper to format HH:MM or HH:MM:SS to 12-hour AM/PM
              const formatTime12h = (tStr?: string) => {
                if (!tStr) return '';
                const s = String(tStr).trim();
                const m = s.match(/(\d{1,2}):(\d{2})/);
                if (!m) return s;
                let hh = parseInt(m[1], 10);
                const mm = m[2];
                const ampm = hh >= 12 ? 'PM' : 'AM';
                hh = hh % 12 || 12;
                return `${String(hh).padStart(2, '0')}:${mm} ${ampm}`;
              };

              // Helper to calculate working hours difference
              const calcHours = (fromStr?: string, toStr?: string) => {
                if (!fromStr || !toStr) return null;
                const m1 = fromStr.match(/(\d{1,2}):(\d{2})/);
                const m2 = toStr.match(/(\d{1,2}):(\d{2})/);
                if (!m1 || !m2) return null;
                const min1 = parseInt(m1[1], 10) * 60 + parseInt(m1[2], 10);
                let min2 = parseInt(m2[1], 10) * 60 + parseInt(m2[2], 10);
                if (min2 < min1) min2 += 24 * 60; // overnight shift
                const diffH = (min2 - min1) / 60;
                return diffH > 0 ? `${diffH.toFixed(1)} Hrs` : null;
              };

              let activeShiftObj: any = null;

              // Match today's shift from shift list
              if (todayInfo && todayInfo.shift_id) {
                const targetId = String(todayInfo.shift_id);
                activeShiftObj = shiftList.find((s: any) => String(s.id) === targetId);
              }

              if (!activeShiftObj && shiftList.length > 0) {
                activeShiftObj = shiftList[0];
              }

              if (activeShiftObj) {
                const sName = activeShiftObj.shift_name || (todayInfo?.shift_name || 'General Shift');
                setShiftType(sName);

                const sFrom = activeShiftObj.shift_from || todayInfo?.shift_from;
                const sTo = activeShiftObj.shift_to || todayInfo?.shift_to;
                if (sFrom || sTo) setShiftWindow({ from: sFrom, to: sTo });

                if (sFrom && sTo) {
                  setInTime(`${formatTime12h(sFrom)} - ${formatTime12h(sTo)}`);
                  const computedHours = calcHours(sFrom, sTo);
                  if (activeShiftObj.working_hours) {
                    setWorkingHours(`${activeShiftObj.working_hours} Hrs`);
                  } else if (computedHours) {
                    setWorkingHours(computedHours);
                  }
                } else if (sFrom) {
                  setInTime(formatTime12h(sFrom));
                }
              } else if (todayInfo) {
                if (todayInfo.shift_name) setShiftType(todayInfo.shift_name);
                if (todayInfo.shift_from || todayInfo.shift_to) {
                  setShiftWindow({ from: todayInfo.shift_from, to: todayInfo.shift_to });
                }
                if (todayInfo.shift_from && todayInfo.shift_to) {
                  setInTime(`${formatTime12h(todayInfo.shift_from)} - ${formatTime12h(todayInfo.shift_to)}`);
                  const computedHours = calcHours(todayInfo.shift_from, todayInfo.shift_to);
                  if (computedHours) setWorkingHours(computedHours);
                }
              }
            }
          } catch (shiftErr) {
            console.warn('[PunchShift] GetEmployeeShift error:', shiftErr);
          }
        }

        // 1.2 Fetch Employee Master shift details (e.g. shift_type / in_time from pay_employee_master)
        if (empCode) {
          try {
            const userDetailsUrl = `/api/mobile/GetUserDetails/?userName=${encodeURIComponent(empCode)}`;
            console.log(`[API CALL] 🌐 GET ${userDetailsUrl}`);
            const uDetRes = await apiClient.get<any>(userDetailsUrl);
            if (uDetRes.success && uDetRes.data) {
              const uList = Array.isArray(uDetRes.data) ? uDetRes.data : [uDetRes.data];
              const uDet = uList[0];
              console.log(`[API RESPONSE] 📥 GET ${userDetailsUrl}:`, {
                SHIFT_TIME: uDet?.SHIFT_TIME,
                REPORTING_TO: uDet?.REPORTING_TO,
                DEPT_CODE: uDet?.DEPT_CODE,
                UNIT_NAME: uDet?.UNIT_NAME,
              });
              if (uDet?.SHIFT_TIME && String(uDet.SHIFT_TIME).trim()) {
                const st = String(uDet.SHIFT_TIME).trim();
                if (st.toLowerCase() !== 'flexible') {
                  setInTime((prev) => (prev && prev !== 'Not Set' && !prev.toLowerCase().includes('flexible') ? prev : st));
                }
              }
              if (uDet?.REPORTING_TO && !isNaN(parseFloat(String(uDet.REPORTING_TO)))) {
                setWorkingHours((prev) => (prev && prev !== '—' ? prev : `${uDet.REPORTING_TO} Hrs`));
              }
            }
          } catch {}

          try {
            const empUrl = `/api/hr/employees/?search=${encodeURIComponent(empCode)}`;
            console.log(`[API CALL] 🌐 GET ${empUrl}`);
            const empRes = await apiClient.get<any>(empUrl);
            if (empRes.success && empRes.data) {
              const empList = Array.isArray(empRes.data) ? empRes.data : empRes.data.results || [];
              const empRec = empList.find((e: any) => String(e.emp_code).toLowerCase() === empCode.toLowerCase()) || empList[0];
              if (empRec) {
                console.log(`[API RESPONSE] 📥 GET ${empUrl}:`, {
                  shift_type: empRec.shift_type,
                  in_time: empRec.in_time,
                  working_hours: empRec.working_hours,
                  department: empRec.department || empRec.dept_name || empRec.dept_code,
                });
                if (empRec.shift_type && empRec.shift_type.trim()) {
                  const st = empRec.shift_type.trim();
                  if (st.toLowerCase() !== 'flexible') {
                    setShiftType(st);
                  }
                }
                if (empRec.in_time && empRec.in_time.trim()) {
                  const it = empRec.in_time.trim();
                  if (it.toLowerCase() !== 'flexible') {
                    setInTime((prev) => (prev && prev !== 'Not Set' && !prev.toLowerCase().includes('flexible') ? prev : it));
                  }
                }
                if (empRec.working_hours && empRec.working_hours.trim()) {
                  setWorkingHours(`${empRec.working_hours} Hrs`);
                }
              }
            }
          } catch (eErr) {
            console.warn('[Punch] Error fetching employee record for shift:', eErr);
          }

          // 1.3 Fetch Attendance Policy & Policy Shifts (/api/attendance/assignments/ & /api/attendance/policies/)
          try {
            const assignRes = await apiClient.get<any>(
              `/api/attendance/assignments/?emp_code=${encodeURIComponent(empCode)}`
            );
            if (assignRes.success && assignRes.data) {
              const aList = Array.isArray(assignRes.data) ? assignRes.data : (assignRes.data as any).results || [];
              const myAssign = aList.find((a: any) => String(a.emp_code).toLowerCase() === empCode.toLowerCase()) || aList[0];
              if (myAssign?.policy_id) {
                const pid = myAssign.policy_id;
                const polRes = await apiClient.get<any>(
                  `/api/attendance/policies/?policy_id=${encodeURIComponent(pid)}`
                );
                if (polRes.success && polRes.data) {
                  const pList = Array.isArray(polRes.data) ? polRes.data : (polRes.data as any).results || [];
                  const pol = pList.find((p: any) => String(p.policy_id).trim() === String(pid).trim()) || pList[0];
                  if (pol) {
                    if (pol.policy_name) {
                      setShiftType((prev) => (!prev || prev === 'Not Set' || prev.toLowerCase().includes('flexible') ? pol.policy_name : prev));
                    }
                    if (pol.working_hours) {
                      setWorkingHours((prev) => (prev && prev !== '—' ? prev : `${parseFloat(pol.working_hours).toFixed(1)} Hrs`));
                    }
                    const pShifts = pol.shifts || [];
                    if (pShifts.length > 0) {
                      const s0 = pShifts[0];
                      const formatH = (hVal: any) => {
                        const h = parseInt(String(hVal || '0'), 10);
                        if (isNaN(h)) return String(hVal);
                        const period = h >= 12 ? 'PM' : 'AM';
                        const h12 = h % 12 === 0 ? 12 : h % 12;
                        return `${String(h12).padStart(2, '0')}:00 ${period}`;
                      };
                      if (s0.in_time && s0.out_time) {
                        const shiftRange = `${formatH(s0.in_time)} - ${formatH(s0.out_time)}`;
                        setInTime(shiftRange);
                      } else if (s0.in_time) {
                        setInTime(formatH(s0.in_time));
                      }
                    }
                  }
                }
              }
            }
          } catch (polErr) {
            console.warn('[Punch] Error fetching attendance policy shift:', polErr);
          }

          // Fallback: If currentUser.name is just username/code, resolve authentic name from attendance logs
          if (!currentUser?.name || currentUser.name === currentUser.username) {
            try {
              const logRes = await apiClient.get<any>(
                `/api/attendance/android-logs/?emp_code=${encodeURIComponent(empCode)}`
              );
              if (logRes.success && logRes.data) {
                const lList = Array.isArray(logRes.data) ? logRes.data : (logRes.data as any).results || [];
                const lMatch = lList.find((l: any) => String(l.emp_code).toLowerCase() === empCode.toLowerCase()) || lList[0];
                if (lMatch?.emp_name && lMatch.emp_name.trim()) {
                  useAuthStore.getState().updateCurrentUser({ name: lMatch.emp_name.trim() });
                }
              }
            } catch {}
          }
        }

        // 2. Fetch Live Client Master details directly from SQL /api/masters/clients/
        try {
          const clientsRes = await apiClient.get<any>(`/api/masters/clients/`);
          if (clientsRes.success && clientsRes.data) {
            const cList = Array.isArray(clientsRes.data) ? clientsRes.data : clientsRes.data.results || [];
            if (cList.length > 0 && cList[0].client_name) {
              setClientName(cList[0].client_name);
            }
          }
        } catch {}

        // 3. Department & Designation from user session / profile
        const userDesig = currentUser?.designation || (currentUser as any)?.role || 'OPERATIONS';
        setDeptCode(userDesig);

        console.log(`[PUNCH CONFIG] Shift: ${shiftType || 'General'} (${inTime || 'Flexible'}) | Dept: ${userDesig || 'OPERATIONS'} | Unit: ${resolvedUnitObj?.unit_name || userUnitCode}`);
      } catch (err) {
        console.warn('[Punch] Error syncing live SQL unit details:', err);
      }
    };
    fetchUnitCoords();
  }, [currentUser]);

  // Real device GPS state (Starts as NULL so dummy coords are never shown as user's location)
  const [currentLat, setCurrentLat] = useState<number | null>(null);
  const [currentLon, setCurrentLon] = useState<number | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState<boolean>(true);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsImproving, setGpsImproving] = useState<boolean>(false);
  const [isMockLocation, setIsMockLocation] = useState<boolean>(false);
  // Accuracy of the fix currently shown; the map HTML rebuilds on every change, so only real improvements apply
  const shownAccuracyRef = useRef<number | null>(null);

  // Fullscreen map modal state
  const [isMapModalVisible, setIsMapModalVisible] = useState<boolean>(false);

  // Camera / selfie state (Gallery removed completely as requested)
  const [capturedImageUri, setCapturedImageUri] = useState<string | null>(null);
  const [capturedImageAt, setCapturedImageAt] = useState<number | null>(null);
  const [capturedImageBase64, setCapturedImageBase64] = useState<string | null>(null);
  const [capturedImageName, setCapturedImageName] = useState<string | null>(null);
  const [capturedImageType, setCapturedImageType] = useState<string>('image/jpeg');
  const [cameraLoading, setCameraLoading] = useState<boolean>(false);

  // Punch submission state
  const [punchLoading, setPunchLoading] = useState<boolean>(false);

  // Global Custom Alert Card State (Replacing native system Alert.alert)
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    title: string;
    message?: string;
    type?: 'info' | 'warning' | 'success' | 'danger';
    buttons?: CustomAlertButton[];
  }>({
    visible: false,
    title: '',
  });

  const showAlert = (
    title: string,
    message?: string,
    type: 'info' | 'warning' | 'success' | 'danger' = 'info',
    buttons?: CustomAlertButton[]
  ) => {
    setAlertConfig({
      visible: true,
      title,
      message,
      type,
      buttons: buttons || [
        {
          text: isHindi ? 'ठीक है' : 'OK',
          onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
        },
      ],
    });
  };

  // Live clock
  const [currentTime, setCurrentTime] = useState(new Date().toLocaleTimeString());
  useEffect(() => {
    const t = setInterval(() => setCurrentTime(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(t);
  }, []);

  // Today's shift punch status (disables IN if already marked, disables OUT if IN not yet marked)
  const [shiftPunchState, setShiftPunchState] = useState<{
    hasPunchedIn: boolean;
    hasPunchedOut: boolean;
    inTimeStr?: string;
    outTimeStr?: string;
    loading: boolean;
  }>({
    hasPunchedIn: false,
    hasPunchedOut: false,
    loading: true,
  });

  const fetchTodayPunchStatus = async () => {
    try {
      const empCode = currentUser?.empCode || currentUser?.username || '';
      if (!empCode) return;

      const res = await staffApi.getLivePunchLogs(empCode);
      if (res.success && res.data) {
        const logsList = (res.data as any).results || res.data;
        if (Array.isArray(logsList)) {
          const now = new Date();
          const curY = now.getFullYear();
          const curM = now.getMonth();
          const curD = now.getDate();
          const todayDash = `${curY}-${String(curM + 1).padStart(2, '0')}-${String(curD).padStart(2, '0')}`;
          const todaySlash = `${String(curD).padStart(2, '0')}/${String(curM + 1).padStart(2, '0')}/${curY}`;

          // Canonical helper to check all possible backend date column keys
          const getLogDateStr = (log: any) =>
            String(
              log.date_time ||
              log.Date_Time ||
              log.camera_intime ||
              log.Camera_intime ||
              log.attendances_intime ||
              log.Attendances_intime ||
              log.punch_date ||
              log.in_time ||
              log.date ||
              ''
            ).trim();

          // Find punch logged on TODAY
          const todayPunch = logsList.find((log: any) => {
            const raw = getLogDateStr(log);
            return raw.startsWith(todayDash) || raw.includes(todaySlash);
          });

          // Night Shift Support: Check for active night shift from yesterday (within last 18 hours)
          let punchToUse = todayPunch;
          if (!todayPunch) {
            const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
            const yestY = yesterday.getFullYear();
            const yestM = yesterday.getMonth();
            const yestD = yesterday.getDate();
            const yestDash = `${yestY}-${String(yestM + 1).padStart(2, '0')}-${String(yestD).padStart(2, '0')}`;
            const yestSlash = `${String(yestD).padStart(2, '0')}/${String(yestM + 1).padStart(2, '0')}/${yestY}`;

            const yestPunch = logsList.find((log: any) => {
              const raw = getLogDateStr(log);
              return raw.startsWith(yestDash) || raw.includes(yestSlash);
            });

            if (yestPunch) {
              const yestIn = yestPunch.camera_intime || yestPunch.Camera_intime || yestPunch.attendances_intime || yestPunch.in_time;
              const yestOut = yestPunch.camera_outtime || yestPunch.Camera_outtime || yestPunch.attendances_outtime || yestPunch.out_time;

              if (yestIn && (!yestOut || yestOut === '--:--')) {
                // Ongoing Night Shift: User punched IN yesterday evening/night and has not punched OUT yet
                try {
                  const inD = new Date(String(yestIn).replace(' ', 'T'));
                  const diffHours = (now.getTime() - inD.getTime()) / (1000 * 60 * 60);
                  if (diffHours >= 0 && diffHours < 12) {
                    punchToUse = yestPunch;
                  }
                } catch {
                  punchToUse = yestPunch;
                }
              } else if (yestIn && yestOut && yestOut !== '--:--') {
                // Night shift already ended this morning: Enforce 2-hour cooldown before opening next shift punch IN
                try {
                  const outD = new Date(String(yestOut).replace(' ', 'T'));
                  const diffSinceOut = (now.getTime() - outD.getTime()) / (1000 * 60 * 60);
                  if (diffSinceOut >= 0 && diffSinceOut < 2) {
                    punchToUse = yestPunch;
                  }
                } catch {}
              }
            }
          }

          if (punchToUse) {
            const rawIn =
              punchToUse.camera_intime ||
              punchToUse.Camera_intime ||
              punchToUse.attendances_intime ||
              punchToUse.in_time;
            const rawOut =
              punchToUse.camera_outtime ||
              punchToUse.Camera_outtime ||
              punchToUse.attendances_outtime ||
              punchToUse.out_time;

            const formatT12 = (val: string) => {
              if (!val) return '';
              const s = String(val).trim();
              const hasPM = /\bPM\b/i.test(s);
              const hasAM = /\bAM\b/i.test(s);
              const timeMatch = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
              if (timeMatch) {
                let hh = parseInt(timeMatch[1], 10);
                const mm = timeMatch[2];
                let ampm = '';
                if (hasPM) {
                  ampm = 'PM';
                  hh = hh % 12 || 12;
                } else if (hasAM) {
                  ampm = 'AM';
                  hh = hh % 12 || 12;
                } else {
                  ampm = hh >= 12 ? 'PM' : 'AM';
                  hh = hh % 12 || 12;
                }
                return `${String(hh).padStart(2, '0')}:${mm} ${ampm}`;
              }
              return s.length >= 5 ? s.substring(11, 16) : '';
            };

            const inFormatted = formatT12(rawIn);
            const outFormatted = formatT12(rawOut);

            console.log(`[PUNCH STATUS] 🔗 Source: GET /api/attendance/android-logs/?emp_code=${empCode}`);
            console.log(`[PUNCH STATUS] ✅ Today Punch: IN=${inFormatted || '--:--'} | OUT=${outFormatted || '--:--'} | Duty: ${rawOut ? 'COMPLETED' : 'ACTIVE'}`);

            const rawAddr = String(punchToUse.address || punchToUse.ADDRESS || '').trim().toUpperCase();
            const persistedMode = await getPersistedWorkModeForToday(empCode);
            const resolvedMode: WorkMode = rawAddr.startsWith('[WFH]')
              ? 'WFH'
              : rawAddr.startsWith('[OFFSITE]')
              ? 'OFFSITE'
              : persistedMode || useShiftTrackingStore.getState().workMode || 'ONSITE';
            setSelectedMode(resolvedMode);
            useShiftTrackingStore.getState().setWorkMode(resolvedMode, empCode);

            useShiftTrackingStore.getState().setShiftActive(Boolean(rawIn) && !Boolean(rawOut));

            setShiftPunchState({
              hasPunchedIn: Boolean(rawIn),
              hasPunchedOut: Boolean(rawOut),
              inTimeStr: inFormatted,
              outTimeStr: outFormatted,
              loading: false,
            });
            return;
          } else {
            useShiftTrackingStore.getState().setShiftActive(false);
            console.log(`[PUNCH STATUS] 🔗 Source: GET /api/attendance/android-logs/?emp_code=${empCode}`);
            console.log(`[PUNCH STATUS] ⚠️ Today Punch: Not marked yet (Ready to punch IN)`);
          }
        }
      }
      setShiftPunchState((prev) => ({ ...prev, loading: false }));
    } catch (e) {
      console.warn('[PUNCH STATUS] ❌ Error:', e);
      setShiftPunchState((prev) => ({ ...prev, loading: false }));
    }
  };

  useEffect(() => {
    fetchTodayPunchStatus();
  }, [currentUser?.empCode, currentUser?.username]);

  const compactWebViewRef = useRef<any>(null);
  const modalWebViewRef = useRef<any>(null);

  // ─── Request Permissions ─────────────────────────────────────────────
  const requestAndroidPermissions = async (): Promise<boolean> => {
    if (Platform.OS === 'ios') {
      // iOS shows its own "Allow While Using App" prompt the first time.
      const loc = await requestIosLocationPermission();
      if (loc !== 'granted') {
        const msg = isHindi
          ? 'लोकेशन अनुमति बंद है। कृपया Settings > NG Global > Location में "While Using the App" चुनें।'
          : 'Location access is off. Please turn it on in Settings > NG Global > Location ("While Using the App").';
        setGpsLoading(false);
        setGpsError(msg);
        showToast({
          type: 'error',
          title: isHindi ? 'GPS अनुमति नहीं दी गई' : 'Location Permission Needed',
          message: msg,
          duration: 4000,
        });
        return false;
      }
      setTimeout(() => {
        refreshGpsLocation();
      }, 300);
      return true;
    }
    if (Platform.OS !== 'android') return true;
    try {
      const perms = [
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        PermissionsAndroid.PERMISSIONS.CAMERA,
      ];
      const result = await PermissionsAndroid.requestMultiple(perms);
      const fineGranted = result[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED;
      const coarseGranted = result[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED;
      const camGranted = result[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED;

      if (!fineGranted && !coarseGranted) {
        setGpsLoading(false);
        setGpsError(
          isHindi
            ? 'GPS अनुमति नहीं दी गई है। कृपया लोकेशन अनुमति दें।'
            : 'GPS permission not given. Please allow Location permission.'
        );
        showToast({
          type: 'error',
          title: isHindi ? 'GPS अनुमति नहीं दी गई' : 'GPS Permission Not Given',
          message: isHindi
            ? 'लोकेशन अनुमति बंद है। कृपया GPS अनुमति दें।'
            : 'Location permission is off. Please allow GPS permission.',
          duration: 3500,
        });
      } else {
        // Trigger a fresh, accurate GPS fetch once permissions are confirmed
        setTimeout(() => {
          refreshGpsLocation();
        }, 400);
      }

      return fineGranted && camGranted;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    requestAndroidPermissions();
  }, []);

  // ─── Receive Live GPS from WebView ───────────────────────────────────
  const onMapMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (USE_NATIVE_GPS && (data.type === 'LOCATION' || data.type === 'GPS_ERROR')) {
        return; // native GPS is the single source on Android
      }
      if (data.type === 'LOCATION' && data.latitude && data.longitude) {
        const lat = parseFloat(data.latitude);
        const lon = parseFloat(data.longitude);
        const acc = data.accuracy ? Math.round(parseFloat(data.accuracy)) : null;

        setCurrentLat(lat);
        setCurrentLon(lon);
        setGpsAccuracy(acc);

        const dist = (unitLat !== 0 && unitLon !== 0) ? haversineMeters(lat, lon, unitLat, unitLon) : null;
        setDistanceMeters(dist);
        setGpsLoading(false);
        setGpsError(null);
        console.log('[GPS Device] Real coordinates received:', lat, lon, '| Dist:', dist, 'm | Acc:', acc, 'm');
      } else if (data.type === 'GPS_ERROR') {
        const isDenied = data.code === 1;
        const msg = isDenied
          ? (isHindi
            ? 'GPS अनुमति नहीं दी गई है। कृपया लोकेशन अनुमति दें।'
            : 'GPS permission not given. Please allow Location permission.')
          : (isHindi
            ? 'GPS बंद या अनुपलब्ध है। कृपया डिवाइस की लोकेशन चालू करें।'
            : 'GPS is off or unavailable. Please turn ON device Location.');
        setGpsLoading(false);
        setGpsError(msg);
        showToast({
          type: 'error',
          title: isDenied
            ? (isHindi ? 'GPS अनुमति अस्वीकृत' : 'GPS Permission Denied')
            : (isHindi ? 'GPS बंद है' : 'GPS is Off'),
          message: msg,
          duration: 3500,
        });
      } else if (data.type === 'OPEN_MAP') {
        setIsMapModalVisible(true);
      }
    } catch (err) {
      console.warn('[GPS Map] Error parsing message:', err);
    }
  };

  // Distance to the unit always follows the latest fix and the latest unit coordinates
  useEffect(() => {
    if (currentLat === null || currentLon === null) return;
    setDistanceMeters(
      unitLat !== 0 && unitLon !== 0 ? haversineMeters(currentLat, currentLon, unitLat, unitLon) : null
    );
  }, [currentLat, currentLon, unitLat, unitLon]);

  // ─── Native GPS fixes (cached fix instantly, then improving GPS readings) ─────
  const applyNativeFix = (fix: NativeGpsFix) => {
    if (!fix || typeof fix.latitude !== 'number' || typeof fix.longitude !== 'number') return;
    const acc = fix.accuracy >= 0 ? Math.round(fix.accuracy) : null;
    const shown = shownAccuracyRef.current;
    // Skip readings that are not clearly better (avoids reloading the map every second)
    if (!fix.final && !fix.isMock && shown !== null && acc !== null && acc > shown - 3) return;
    if (fix.final && !fix.isMock && shown !== null && acc !== null && acc > shown) return;
    shownAccuracyRef.current = acc;
    setCurrentLat(fix.latitude);
    setCurrentLon(fix.longitude);
    setGpsAccuracy(acc);
    setIsMockLocation(Boolean(fix.isMock));
    setGpsLoading(false);
    setGpsError(null);
  };

  useEffect(() => {
    if (!USE_NATIVE_GPS) return;
    const emitter = new NativeEventEmitter(LiveLoc);
    const sub = emitter.addListener('GpsFixUpdate', (fix: any) => applyNativeFix(fix as NativeGpsFix));
    return () => {
      sub.remove();
      LiveLoc.cancelAccurateLocation?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Force Refresh Location ──────────────────────────────────────────
  const refreshGpsLocation = () => {
    setGpsError(null);
    if (USE_NATIVE_GPS) {
      // Keep the current fix on screen while a better one is searched; a fresh search may replace it
      shownAccuracyRef.current = null;
      if (currentLat === null) setGpsLoading(true);
      setGpsImproving(true);
      LiveLoc.getAccurateLocation(PUNCH_TARGET_ACCURACY_M, PUNCH_GPS_MAX_WAIT_MS)
        .then((fix: NativeGpsFix) => applyNativeFix({ ...fix, final: true }))
        .catch((err: any) => {
          if (currentLat !== null) return; // an earlier fix is still usable
          const isDenied = err?.code === 'NO_PERMISSION';
          const msg = isDenied
            ? (isHindi
              ? 'GPS अनुमति नहीं दी गई है। कृपया लोकेशन अनुमति दें।'
              : 'GPS permission not given. Please allow Location permission.')
            : (isHindi
              ? 'GPS बंद या अनुपलब्ध है। कृपया डिवाइस की लोकेशन चालू करें।'
              : 'GPS is off or unavailable. Please turn ON device Location.');
          setGpsLoading(false);
          setGpsError(msg);
        })
        .finally(() => setGpsImproving(false));
      return;
    }
    setGpsLoading(true);
    const js = `if (window.refreshLocation) { window.refreshLocation(); } true;`;
    compactWebViewRef.current?.injectJavaScript(js);
    modalWebViewRef.current?.injectJavaScript(js);
  };

  // ─── Open Front Camera for Selfie Only (NO Gallery) ─────────────────
  const openCamera = async () => {
    if (Platform.OS === 'ios') {
      const cam = await requestIosCameraPermission();
      if (cam === 'denied') {
        showToast({
          type: 'error',
          title: isHindi ? 'कैमरा अनुमति नहीं दी गई' : 'Camera Permission Needed',
          message: isHindi
            ? 'सेल्फी के लिए Settings > NG Global > Camera चालू करें।'
            : 'Turn on Settings > NG Global > Camera to take the attendance selfie.',
          duration: 4000,
        });
        return;
      }
    }
    if (Platform.OS === 'android') {
      const camGranted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
      if (camGranted !== PermissionsAndroid.RESULTS.GRANTED) {
        showToast({
          type: 'error',
          title: isHindi ? 'कैमरा अनुमति नहीं दी गई' : 'Camera Permission Not Given',
          message: isHindi
            ? 'कैमरा अनुमति बंद है। सेल्फी लेने के लिए कृपया कैमरा अनुमति दें।'
            : 'Camera permission is off. Please allow Camera permission to take selfie.',
          duration: 3500,
        });
        return;
      }
    }

    setCameraLoading(true);

    try {
      const response = await launchCamera({
        mediaType: 'photo',
        cameraType: 'front',
        maxWidth: 1024,
        maxHeight: 1024,
        quality: 0.6,
        saveToPhotos: false,
        includeBase64: true,
      });

      setCameraLoading(false);

      if (response.didCancel) {
        return;
      }

      if (response.errorCode) {
        showAlert(
          isHindi ? 'कैमरा सूचना' : 'Camera Notice',
          response.errorMessage || (isHindi ? 'कैमरा शुरू नहीं हो सका। कृपया पुनः प्रयास करें।' : 'Camera could not be launched. Please try again.'),
          'warning',
          [
            {
              text: isHindi ? 'रद्द करें' : 'Cancel',
              style: 'cancel',
              onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
            },
            {
              text: isHindi ? 'पुनः प्रयास करें' : 'Retry',
              onPress: () => {
                setAlertConfig((prev) => ({ ...prev, visible: false }));
                openCamera();
              },
            },
          ]
        );
        return;
      }

      const asset = response.assets?.[0];
      if (asset?.uri) {
        setCapturedImageUri(asset.uri);
      setCapturedImageAt(Date.now());
        setCapturedImageBase64(asset.base64 || null);
        setCapturedImageName(asset.fileName || `punch_${Date.now()}.jpg`);
        setCapturedImageType(asset.type || 'image/jpeg');
        showToast({
          type: 'success',
          title: isHindi ? 'सेल्फी सत्यापित' : 'Selfie Verified',
          message: isHindi ? 'चेहरा सफलतापूर्वक कैप्चर हो गया।' : 'Face captured successfully.',
        });
      }
    } catch (camErr: any) {
      setCameraLoading(false);
      showAlert(
        isHindi ? 'कैमरा त्रुटि' : 'Camera Error',
        camErr?.message || (isHindi ? 'कैमरा हार्डवेयर खुल नहीं सका। कृपया ऐप अनुमतियाँ जांचें।' : 'Unable to open camera hardware. Please check app permissions.'),
        'danger'
      );
    }
  };

  // Night shift post-midnight Punch-IN lock:
  // If assigned shift is a night shift and current time is 00:00..11:59 (after 11:59 PM date change)
  // without an active Punch-IN, block new Punch-IN until next shift window opens.
  const isNightShiftPunchInBlocked = React.useMemo(() => {
    if (shiftPunchState.hasPunchedIn) return false;
    const parseMinutes = (t?: string): number | null => {
      if (!t) return null;
      const m = String(t).trim().match(/(\d{1,2}):(\d{2})/);
      if (!m) return null;
      return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    };
    const fromMin = parseMinutes(shiftWindow?.from);
    const toMin = parseMinutes(shiftWindow?.to);
    const isOvernight = fromMin !== null && toMin !== null && toMin < fromMin;
    const isEveningStart = fromMin !== null && fromMin >= 17 * 60;
    const isNightName = shiftType.toLowerCase().includes('night');
    if (!isOvernight && !isEveningStart && !isNightName) return false;

    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const morningCutoffMin = toMin !== null && isOvernight ? Math.max(toMin, 12 * 60) : 12 * 60;
    return nowMin >= 0 && nowMin < morningCutoffMin;
  }, [shiftPunchState.hasPunchedIn, shiftWindow, shiftType]);

  // ─── Submit Punch to Backend ─────────────────────────────────────────
  const handlePunch = async (type: 'IN' | 'OUT') => {
    // 0. Shift IN/OUT state check: Disable IN if already punched IN, disable OUT if IN not yet marked
    if (type === 'IN' && isNightShiftPunchInBlocked) {
      showAlert(
        isHindi ? 'नाइट शिफ्ट पंच IN बंद है' : 'Night Shift Punch-IN Closed',
        isHindi
          ? 'रात 11:59 PM के बाद दिन बदलने पर (12:00 AM से) नाइट शिफ्ट का नया पंच IN बंद हो जाता है।\n\nअगली शिफ्ट के समय दोबारा प्रयास करें।'
          : 'Night shift Punch-IN is closed after 11:59 PM (from 12:00 AM onwards) once the date changes.\n\nPlease punch IN during your next shift window.',
        'warning'
      );
      return;
    }

    if (type === 'IN' && shiftPunchState.hasPunchedIn) {
      showAlert(
        isHindi ? 'पंच IN पहले ही दर्ज हो चुका है' : 'Punch IN Already Recorded',
        isHindi
          ? `आप आज की शिफ्ट के लिए ${shiftPunchState.inTimeStr || 'पहले'} पर पंच IN कर चुके हैं।\n\nशिफ्ट समाप्त होने पर कृपया पंच OUT दर्ज करें।`
          : `You have already punched IN for today's shift at ${shiftPunchState.inTimeStr || 'earlier today'}.\n\nPlease mark Punch OUT when your shift ends.`,
        'warning'
      );
      return;
    }

    if (type === 'OUT' && !shiftPunchState.hasPunchedIn) {
      showAlert(
        isHindi ? 'पहले पंच IN आवश्यक है' : 'Punch IN Required First',
        isHindi
          ? 'आपने अभी तक आज का पंच IN दर्ज नहीं किया है। कृपया पंच OUT करने से पहले पंच IN दर्ज करें।'
          : 'You have not marked Punch IN for today yet. Please record Punch IN before punching out.',
        'warning'
      );
      return;
    }

    const isGeofenceBypassed = selectedMode !== 'ONSITE';

    // 1. Check GPS lock
    if (currentLat === null || currentLon === null || (!isGeofenceBypassed && distanceMeters === null)) {
      showAlert(
        isHindi ? 'GPS सिग्नल प्राप्त हो रहा है' : 'GPS Signal Acquiring',
        isHindi
          ? 'पंच करने से पहले कृपया डिवाइस GPS सैटेलाइट लॉक के लिए कुछ क्षण प्रतीक्षा करें।'
          : 'Please wait a moment for device GPS satellite lock before punching.',
        'warning'
      );
      return;
    }

    // 1b. Fake GPS apps are never accepted
    if (isMockLocation) {
      showAlert(
        isHindi ? 'नकली GPS पाया गया' : 'Fake GPS Detected',
        isHindi
          ? 'आपके फ़ोन में नकली लोकेशन (Mock Location) चालू है। कृपया उसे बंद करके दोबारा कोशिश करें।'
          : 'A fake / mock location app is active on your phone. Please turn it off and try again.',
        'danger'
      );
      return;
    }

    // 1c. Weak GPS fix: warn via non-blocking toast without blocking punch-in
    const maxPunchAccuracy = selectedMode === 'ONSITE' ? MAX_PUNCH_ACCURACY_ONSITE_M : MAX_PUNCH_ACCURACY_OTHER_M;
    if (gpsAccuracy !== null && gpsAccuracy > maxPunchAccuracy) {
      showToast({
        type: 'warning',
        title: isHindi ? 'GPS सिग्नल कमज़ोर है' : 'Weak GPS Signal',
        message: isHindi
          ? `लोकेशन की सटीकता ±${gpsAccuracy}m है (सुझाव: ±${maxPunchAccuracy}m)।`
          : `Location accuracy is ±${gpsAccuracy}m (recommended: ±${maxPunchAccuracy}m).`,
      });
    }

    // 2. Geofence check (Bypassed for WFH and Offsite / Field Visit)
    const activeRadius = geofenceRadius || DEFAULT_GEOFENCE_RADIUS;
    if (!isGeofenceBypassed && distanceMeters !== null && distanceMeters > activeRadius) {
      showAlert(
        isHindi ? 'जियोफेंस सीमा से बाहर' : 'Outside Geofence Perimeter',
        isHindi
          ? `आप वर्तमान में ${unitName} से ${distanceMeters}m दूर हैं।\n\nकंपनी नीति के अनुसार उपस्थिति दर्ज करने के लिए आपका ${activeRadius}m के भीतर होना आवश्यक है।`
          : `You are currently ${distanceMeters}m away from ${unitName}.\n\nCompany policy requires you to be within ${activeRadius}m to record attendance.`,
        'danger',
        [
          {
            text: isHindi ? 'ठीक है' : 'OK',
            style: 'cancel',
            onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
          },
          {
            text: isHindi ? 'GPS रीफ्रेश करें' : 'Refresh GPS',
            onPress: () => {
              setAlertConfig((prev) => ({ ...prev, visible: false }));
              refreshGpsLocation();
            },
          },
        ]
      );
      return;
    }

    // 3. Selfie check (must be present and captured within the last 2 minutes)
    if (!capturedImageUri || !capturedImageAt || Date.now() - capturedImageAt > 2 * 60 * 1000) {
      if (capturedImageUri) {
        setCapturedImageUri(null);
        setCapturedImageAt(null);
      }
      showAlert(
        isHindi ? 'ताज़ा सेल्फी आवश्यक है' : 'Fresh Selfie Required',
        isHindi
          ? 'उपस्थिति दर्ज करने के लिए कृपया अभी फ्रंट कैमरे से एक ताज़ा सेल्फी लें।'
          : 'Please take a fresh front-camera selfie at punch time before submitting attendance.',
        'warning',
        [
          {
            text: isHindi ? 'सेल्फी लें' : 'Take Selfie',
            onPress: () => {
              setAlertConfig((prev) => ({ ...prev, visible: false }));
              openCamera();
            },
          },
        ]
      );
      return;
    }

    setPunchLoading(true);
    const empCode = currentUser?.empCode || currentUser?.username || 'UNKNOWN';

    try {
      let currentAddrText = resolvedCurrentAddress;
      if (isGeofenceBypassed && !currentAddrText && currentLat && currentLon) {
        try {
          currentAddrText = await new Promise<string>((resolve) => {
            const xhr = new XMLHttpRequest();
            xhr.open(
              'GET',
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${currentLat}&lon=${currentLon}&zoom=18&addressdetails=1`,
              true
            );
            xhr.timeout = 3000;
            xhr.setRequestHeader('User-Agent', 'IHMS-Mobile-App/1.0');
            xhr.onload = () => {
              try {
                if (xhr.status >= 200 && xhr.status < 300 && xhr.responseText) {
                  const gJson: any = JSON.parse(xhr.responseText);
                  if (gJson?.display_name) {
                    const addr = String(gJson.display_name).trim().slice(0, 180);
                    setResolvedCurrentAddress(addr);
                    resolve(addr);
                    return;
                  }
                }
              } catch {}
              resolve('');
            };
            xhr.onerror = () => resolve('');
            xhr.ontimeout = () => resolve('');
            xhr.send();
          });
        } catch {}
      }

      let finalAddress = unitName;
      if (selectedMode === 'WFH') {
        finalAddress = currentAddrText
          ? `[WFH] ${currentAddrText}`
          : `[WFH] ${locationCity || 'Work From Home'}`;
      } else if (selectedMode === 'OFFSITE') {
        finalAddress = currentAddrText
          ? `[OFFSITE] ${currentAddrText}`
          : `[OFFSITE] ${locationCity || 'Field / Client Visit'}`;
      }

      const clickType = type === 'IN' ? 'Attendances_cameraintime' : 'Attendances_cameraouttime';
      const payload: any = {
        emp_code: empCode,
        attendances_click: clickType,
        photo_base64: capturedImageBase64 || '',
        unit_unitlatitude: String(unitLat),
        unit_unitlongtitude: String(unitLon),
        unit_emplatitude: String(currentLat),
        unit_emplongtitude: String(currentLon),
        unit_distance: String(distanceMeters ?? 0),
        unit_empaddress: String(finalAddress).slice(0, 250),
        work_mode: selectedMode,
        comp_code: currentUser?.companyId || (currentUser?.scope as any)?.comp_code || '',
      };

      console.log(`[PUNCH] 🚀 Submitting ${clickType} (${selectedMode}) punch for ${empCode}`);

      const res = await staffApi.recordPunch(payload);
      console.log(`[PUNCH] 📥 Result: Success=${Boolean(res?.success)}`);

      if (res.success || (res.data as any)?.status === 'ok') {
        const msg =
          (res.data as any)?.message ||
          (isHindi ? `शिफ्ट पंच ${type} सफलतापूर्वक दर्ज हो गया!` : `Shift Punch ${type} recorded successfully!`);
        if (type === 'IN') {
          setShiftPunchState((prev) => ({
            ...prev,
            hasPunchedIn: true,
            inTimeStr: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }));
          useShiftTrackingStore.getState().setWorkMode(selectedMode, empCode);
          useShiftTrackingStore.getState().setPunchInCoords(
            currentLat && currentLon ? { lat: currentLat, lon: currentLon } : null
          );
          useShiftTrackingStore.getState().setShiftActive(true);
        } else {
          setShiftPunchState((prev) => ({
            ...prev,
            hasPunchedOut: true,
            outTimeStr: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }));
          useShiftTrackingStore.getState().setPunchInCoords(null);
          useShiftTrackingStore.getState().setShiftActive(false);
        }
        showAlert(
          isHindi ? `पंच ${type} दर्ज हुआ` : `Punch ${type} Recorded`,
          msg,
          'success',
          [
            {
              text: isHindi ? 'ठीक है' : 'OK',
              onPress: () => {
                setAlertConfig((prev) => ({ ...prev, visible: false }));
                goBack();
              },
            },
          ]
        );
      } else {
        const errMsg =
          typeof res.error === 'string'
            ? res.error
            : (res.error as any)?.detail || (res.data as any)?.detail || (isHindi ? 'पंच सबमिट करना विफल रहा।' : 'Punch submission failed.');
        showAlert(isHindi ? 'पंच विफल' : 'Punch Failed', errMsg, 'danger');
      }
    } catch (err: any) {
      console.error('[PUNCH] Network error:', err);
      showAlert(
        isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        err?.message || (isHindi ? 'सर्वर से संपर्क नहीं हो सका। कृपया कनेक्शन जांचें।' : 'Could not reach server. Check connection.'),
        'danger'
      );
    } finally {
      setPunchLoading(false);
    }
  };

    const activeRadius = geofenceRadius || DEFAULT_GEOFENCE_RADIUS;
    const insideGeofence = distanceMeters !== null && distanceMeters <= activeRadius;
    const isModeBypassed = selectedMode !== 'ONSITE';
    const canSatisfyLocation = insideGeofence || isModeBypassed;

    // ─── Real-Time Leaflet OpenStreetMap HTML Generator ──────────────────
    const safeUnitName = String(unitName || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    const buildMapHtml = (isInteractive: boolean) => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body, html, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #e2e8f0; }
    .pulse-ring {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #2563eb;
      border: 3px solid #ffffff;
      box-shadow: 0 0 10px rgba(37, 99, 235, 0.9);
      animation: pulsate 1.8s infinite;
    }
    @keyframes pulsate {
      0% { transform: scale(0.9); opacity: 1; }
      50% { transform: scale(1.15); opacity: 0.85; }
      100% { transform: scale(0.9); opacity: 1; }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map', {
      zoomControl: ${isInteractive ? 'true' : 'false'},
      attributionControl: false,
      dragging: ${isInteractive ? 'true' : 'false'},
      touchZoom: ${isInteractive ? 'true' : 'false'}
    }).setView([${isModeBypassed && currentLat !== null ? currentLat : unitLat}, ${isModeBypassed && currentLon !== null ? currentLon : unitLon}], 17);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);

    ${
      !isModeBypassed
        ? `
    // Dynamic Geofence Perimeter Circle around Assigned Unit (On-Site only)
    var circle = L.circle([${unitLat}, ${unitLon}], {
      color: '${insideGeofence ? '#10b981' : '#ef4444'}',
      fillColor: '${insideGeofence ? '#10b981' : '#ef4444'}',
      fillOpacity: 0.22,
      weight: 2,
      radius: ${activeRadius}
    }).addTo(map);

    // Unit Marker (Office Flag)
    var unitIcon = L.divIcon({
      html: '<div style="background-color:#0284c7;color:white;padding:4px 8px;border-radius:6px;font-size:11px;font-weight:bold;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">🏢 ${safeUnitName}</div>',
      iconSize: [100, 26],
      iconAnchor: [50, 13]
    });
    L.marker([${unitLat}, ${unitLon}], { icon: unitIcon }).addTo(map);
    `
        : ''
    }

    var userMarker = null;
    var guideLine = null;

    var userIcon = L.divIcon({
      className: '',
      html: '<div class="pulse-ring"></div>',
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });

    function updatePosition(lat, lon, acc) {
      if (!userMarker) {
        userMarker = L.marker([lat, lon], { icon: userIcon }).addTo(map);
      } else {
        userMarker.setLatLng([lat, lon]);
      }

      ${
        !isModeBypassed
          ? `
      if (!guideLine) {
        guideLine = L.polyline([[lat, lon], [${unitLat}, ${unitLon}]], {
          color: '#64748b',
          dashArray: '5, 8',
          weight: 2
        }).addTo(map);
      } else {
        guideLine.setLatLngs([[lat, lon], [${unitLat}, ${unitLon}]]);
      }

      var bounds = L.latLngBounds([[lat, lon], [${unitLat}, ${unitLon}]]);
      map.fitBounds(bounds, { padding: [35, 35], maxZoom: 18 });
      `
          : `
      map.setView([lat, lon], 17);
      `
      }
    }

    ${currentLat !== null && currentLon !== null ? `updatePosition(${currentLat}, ${currentLon}, ${gpsAccuracy || 5});` : ''}

    // Geolocation fetcher (Triggered once on screen load or manual refresh)
    window.refreshLocation = function() {
      if (!navigator.geolocation) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'GPS_ERROR', message: 'Geolocation unsupported' }));
        }
        return;
      }
      function onSuccess(pos) {
        var uLat = pos.coords.latitude;
        var uLon = pos.coords.longitude;
        var uAcc = pos.coords.accuracy;
        updatePosition(uLat, uLon, uAcc);
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'LOCATION',
            latitude: uLat,
            longitude: uLon,
            accuracy: uAcc
          }));
        }
      }
      function onError(err) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'GPS_ERROR',
            code: err.code,
            message: err.message
          }));
        }
      }
      navigator.geolocation.getCurrentPosition(
        onSuccess,
        function(err) {
          if (err.code === 3) {
            // Indoor fallback to Wi-Fi/Cell network location if satellite lock times out
            navigator.geolocation.getCurrentPosition(
              onSuccess,
              onError,
              { enableHighAccuracy: false, timeout: 8000, maximumAge: 5000 }
            );
          } else {
            onError(err);
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    };

    ${currentLat === null && !USE_NATIVE_GPS ? `
    // Initial fetch on first mount only when coordinates are not yet acquired
    window.refreshLocation();
    ` : ''}

    ${!isInteractive ? `
    // Tap to open full map
    document.addEventListener('click', function() {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'OPEN_MAP' }));
      }
    });
    ` : ''}
  </script>
</body>
</html>
  `;

  const punchReady = Boolean(capturedImageUri) && currentLat !== null && canSatisfyLocation;

  // GPS line
  const gpsLine = gpsLoading && currentLat === null
    ? { text: isHindi ? 'GPS लॉक हो रहा है…' : 'Acquiring GPS lock…', color: '#B45309', icon: 'locate-outline' }
    : gpsError
    ? { text: isHindi ? 'GPS सिग्नल कमजोर / बंद है' : 'GPS signal weak / disabled', color: '#C62828', icon: 'alert-circle-outline' }
    : {
        text:
          (isHindi ? 'GPS सक्रिय' : 'GPS Active') +
          (gpsAccuracy ? ` • ±${gpsAccuracy}m` : '') +
          (gpsImproving ? (isHindi ? ' • सुधार रहा है…' : ' • improving…') : ''),
        color: '#15803D',
        icon: 'location',
      };

  // Geofence line
  const geofenceLine = isModeBypassed
    ? {
        text: selectedMode === 'WFH'
          ? (isHindi ? 'घर से काम • GPS तैयार' : 'Work From Home • GPS Ready')
          : (isHindi ? 'ऑफसाइट / फील्ड विज़िट • GPS तैयार' : 'Offsite / Field Visit • GPS Ready'),
        ok: true,
      }
    : distanceMeters === null
    ? { text: isHindi ? 'यूनिट की दूरी की गणना हो रही है…' : 'Calculating distance to unit…', ok: false }
    : insideGeofence
    ? {
        text: isHindi
          ? `${geofenceRadius}m सीमा के भीतर • ${distanceMeters}m दूर`
          : `Inside ${geofenceRadius}m zone • ${distanceMeters}m away`,
        ok: true,
      }
    : {
        text: isHindi
          ? `${geofenceRadius}m सीमा से बाहर • ${distanceMeters}m दूर`
          : `Outside ${geofenceRadius}m zone • ${distanceMeters}m away`,
        ok: false,
      };

  const pageTabs = [
    {
      key: 'face' as const,
      icon: 'scan-outline',
      label: isHindi ? 'फोटो सत्यापन' : 'Photo Verification',
      done: Boolean(capturedImageUri),
    },
    {
      key: 'map' as const,
      icon: 'map-outline',
      label: isHindi ? 'लाइव लोकेशन' : 'Live Location',
      done: currentLat !== null && canSatisfyLocation,
    },
  ];

  useEffect(() => {
    if (pagerWidth > 0 && punchTab === 'map') {
      requestAnimationFrame(() => pagerRef.current?.scrollTo({ x: pagerWidth, animated: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagerWidth]);

  const goToPage = (key: 'map' | 'face') => {
    setPunchTab(key);
    if (pagerWidth > 0) {
      pagerRef.current?.scrollTo({ x: key === 'face' ? 0 : pagerWidth, animated: true });
    }
  };

  return (
    <AppScreenContainer
      backgroundColor={colors.background}
      contentContainerStyle={styles.container}
      edges={['top', 'bottom']}
    >
      {/* ================= FIXED TOP ================= */}
      <View style={[styles.fixedTop, isCompact && styles.fixedTopCompact, colStyle]}>
        {/* Clean top header (same as Attendance History screen) */}
        <View style={[styles.topHeader, isCompact && styles.topHeaderCompact]}>
          <View style={styles.topHeaderLeft}>
            <TouchableOpacity onPress={goBack} activeOpacity={0.75} accessibilityLabel="Back" style={styles.topBackBtn}>
              <Ionicons name="chevron-back" size={ms(20)} color="#C62828" />
            </TouchableOpacity>
            <View>
              <Text style={styles.topTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{isHindi ? 'उपस्थिति पंच' : 'Attendance Punch'}</Text>
              {!isCompact && (
                <Text style={styles.topSubtitle} numberOfLines={1}>
                  {isHindi ? 'लाइव लोकेशन और फोटो सत्यापन' : 'Live Location & Photo Verification'}
                </Text>
              )}
            </View>
          </View>
          <TouchableOpacity
            onPress={refreshGpsLocation}
            activeOpacity={0.7}
            accessibilityLabel={isHindi ? 'GPS रीफ्रेश करें' : 'Refresh GPS'}
            style={styles.topBackBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="refresh" size={ms(17)} color="#C62828" />
          </TouchableOpacity>
        </View>

        {/* Work mode: On-Site / WFH / Offsite (locked while a shift is active) */}
        <View style={[styles.modeRow, isCompact && styles.modeRowCompact]}>
          {(
            [
              { key: 'ONSITE', icon: 'business-outline', label: isHindi ? 'ऑन-साइट' : 'On-Site' },
              { key: 'WFH', icon: 'home-outline', label: isHindi ? 'घर से काम' : 'WFH' },
              { key: 'OFFSITE', icon: 'car-outline', label: isHindi ? 'ऑफसाइट' : 'Offsite' },
            ] as const
          ).map((item) => {
            const isActive = selectedMode === item.key;
            const locked = shiftPunchState.hasPunchedIn && !shiftPunchState.hasPunchedOut;
            return (
              <TouchableOpacity
                key={item.key}
                activeOpacity={locked ? 1 : 0.75}
                disabled={locked}
                onPress={() => setSelectedMode(item.key)}
                style={[styles.modeBtn, isCompact && styles.modeBtnCompact, isActive && styles.modeBtnActive, locked && !isActive && { opacity: 0.45 }]}
              >
                <Ionicons name={item.icon} size={ms(14)} color={isActive ? '#FFFFFF' : '#C62828'} />
                <Text
                  style={[styles.modeBtnText, isActive && styles.modeBtnTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {item.label}
                </Text>
                {locked && isActive ? <Ionicons name="lock-closed" size={ms(11)} color="#FFFFFF" /> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Page switcher (tap or swipe) */}
        <View style={styles.tabBar}>
          {pageTabs.map((tab) => {
            const isActive = punchTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabBtn, isCompact && styles.tabBtnCompact, isActive && styles.tabBtnActive]}
                activeOpacity={0.8}
                onPress={() => goToPage(tab.key)}
              >
                <Ionicons name={tab.icon} size={ms(15)} color={isActive ? '#FFFFFF' : '#4B5563'} />
                <Text style={[styles.tabText, isActive && styles.tabTextActive]} numberOfLines={1}>
                  {tab.label}
                </Text>
                <View style={[styles.tabDot, { backgroundColor: tab.done ? '#22C55E' : '#F59E0B' }]} />
              </TouchableOpacity>
            );
          })}
        </View>

        <Text
          style={{
            fontSize: ms(10.5),
            color: '#64748B',
            fontWeight: '500',
            textAlign: 'center',
            paddingHorizontal: 8,
            marginTop: 4,
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {isHindi
            ? 'फोटो और लाइव लोकेशन बदलने के लिए स्वाइप करें'
            : 'Swipe left or right to switch Photo & Live Location'}
        </Text>
      </View>

      {/* ================= SWIPE PAGES (fill the remaining height, fixed layout) ================= */}
      <View
        style={styles.pager}
        onLayout={(e) => setPagerWidth(Math.round(e.nativeEvent.layout.width))}
      >
        {pagerWidth > 0 && (
          <ScrollView
            ref={pagerRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            bounces={false}
            overScrollMode="never"
            onMomentumScrollEnd={(e) => {
              const page = Math.round(e.nativeEvent.contentOffset.x / pagerWidth);
              setPunchTab(page === 0 ? 'face' : 'map');
            }}
            style={{ flex: 1 }}
          >
            {/* PAGE 1: Photo verification */}
            <View style={[styles.page, isCompact && styles.pageCompact, { width: pagerWidth }]}>
              <View style={[styles.pageCard, colStyle]}>
                <View style={styles.faceFrame}>
                  {capturedImageUri ? (
                    <Image source={{ uri: capturedImageUri }} style={styles.faceImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.facePlaceholder}>
                      <View style={[styles.faceRing, isCompact && styles.faceRingCompact]}>
                        <Ionicons name="person" size={isCompact ? ms(36) : ms(50)} color="rgba(198,40,40,0.35)" />
                      </View>
                      <Text style={styles.facePlaceholderText} numberOfLines={2}>
                        {isHindi
                          ? 'शिफ्ट एंट्री के लिए अपना चेहरा फ्रेम के बीच में रखें'
                          : 'Center your face inside the frame to verify shift entry'}
                      </Text>
                    </View>
                  )}
                  <View style={[styles.faceCorner, styles.faceCornerTL, capturedImageUri && styles.faceCornerOk]} />
                  <View style={[styles.faceCorner, styles.faceCornerTR, capturedImageUri && styles.faceCornerOk]} />
                  <View style={[styles.faceCorner, styles.faceCornerBL, capturedImageUri && styles.faceCornerOk]} />
                  <View style={[styles.faceCorner, styles.faceCornerBR, capturedImageUri && styles.faceCornerOk]} />

                  {capturedImageUri ? (
                    <View style={styles.faceOverlay}>
                      <Text style={styles.faceOverlayTitle}>{isHindi ? 'सेल्फी कैप्चर हुई' : 'Selfie Captured'}</Text>
                      <Text style={styles.faceOverlaySub} numberOfLines={1}>
                        {new Date().toLocaleDateString('en-GB')} {currentTime} • {unitName}
                      </Text>
                      <Text style={styles.faceOverlaySub} numberOfLines={1}>
                        GPS: {currentLat ? `${currentLat.toFixed(5)}N, ${currentLon?.toFixed(5)}E` : (isHindi ? 'लॉक की प्रतीक्षा' : 'Pending Lock')}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {!isCompact && (
                <View style={styles.faceCaptureInfo}>
                  <Text style={styles.faceCaptureTitle}>{isHindi ? 'लाइव फेस कैप्चर' : 'LIVE FACE CAPTURE'}</Text>
                  <View style={styles.faceCaptureRow}>
                    <Ionicons name="location" size={ms(11)} color="#6B7280" />
                    <Text style={styles.faceCaptureSub} numberOfLines={1}>
                      {isHindi ? 'GPS और समय' : 'GPS & Timestamp'}: {currentTime} | {unitName}
                    </Text>
                  </View>
                </View>
                )}

                <TouchableOpacity
                  style={[capturedImageUri ? styles.retakeOutlineBtn : styles.cameraBtn, isCompact && styles.cameraBtnCompact]}
                  activeOpacity={0.8}
                  onPress={openCamera}
                  disabled={cameraLoading}
                >
                  {cameraLoading ? (
                    <ActivityIndicator size="small" color={capturedImageUri ? '#C62828' : '#FFFFFF'} />
                  ) : (
                    <>
                      <Ionicons name="camera" size={ms(17)} color={capturedImageUri ? '#C62828' : '#FFFFFF'} />
                      <Text style={capturedImageUri ? styles.retakeOutlineText : styles.cameraBtnText}>
                        {capturedImageUri
                          ? (isHindi ? 'फोटो फिर से लें' : 'Retake Photo')
                          : (isHindi ? 'कैमरा खोलें और कैप्चर करें' : 'Open Camera & Capture')}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* PAGE 2: Live location */}
            <View style={[styles.page, isCompact && styles.pageCompact, { width: pagerWidth }]}>
              <View style={[styles.pageCard, colStyle]}>
                <View style={styles.mapBox}>
                  <WebViewComponent
                    key={`compact-${selectedMode}-${unitLat}-${unitLon}-${geofenceRadius}`}
                    ref={compactWebViewRef}
                    originWhitelist={['*']}
                    source={{ html: buildMapHtml(false), baseUrl: 'https://localhost' }}
                    style={styles.mapWebView}
                    javaScriptEnabled={true}
                    domStorageEnabled={true}
                    geolocationEnabled={true}
                    scrollEnabled={false}
                    onMessage={onMapMessage}
                  />
                  {/* Transparent touch layer: tap opens the full map, horizontal swipe changes the page */}
                  <TouchableOpacity
                    style={StyleSheet.absoluteFill}
                    activeOpacity={1}
                    onPress={() => setIsMapModalVisible(true)}
                  />
                  <View pointerEvents="none" style={styles.mapTitleTag}>
                    <Text style={styles.mapTitleTagText}>{isHindi ? 'लाइव ट्रैकिंग मैप' : 'Live Tracking Map'}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.mapExpandBtn}
                    activeOpacity={0.75}
                    onPress={() => setIsMapModalVisible(true)}
                    accessibilityLabel={isHindi ? 'फुल स्क्रीन' : 'Full Screen'}
                  >
                    <Ionicons name="expand" size={ms(15)} color="#C62828" />
                  </TouchableOpacity>
                  <View pointerEvents="none" style={styles.mapInfoTag}>
                    <Text style={styles.mapInfoTitle} numberOfLines={1}>{unitName}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(3) }}>
                      <Ionicons name="location" size={ms(10)} color="#C62828" />
                      <Text style={styles.mapInfoSub} numberOfLines={1}>
                        {[locationArea, locationCity].filter(Boolean).join(', ') || (isHindi ? 'साइट' : 'Site')}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.mapStatusRow}>
                  <View style={[styles.mapStatusDot, { backgroundColor: geofenceLine.ok ? '#16A34A' : '#C62828' }]} />
                  <Text
                    style={[styles.mapStatusText, { color: geofenceLine.ok ? '#15803D' : '#C62828' }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {geofenceLine.text}
                  </Text>
                  <TouchableOpacity style={styles.mapRefreshPill} activeOpacity={0.7} onPress={refreshGpsLocation}>
                    <Ionicons name="refresh" size={ms(12)} color="#C62828" />
                    <Text style={styles.mapRefreshText}>{isHindi ? 'रीफ्रेश' : 'Refresh'}</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.mapGpsRow}>
                  <Ionicons name={gpsLine.icon} size={ms(12)} color={gpsLine.color} />
                  <Text style={[styles.mapGpsText, { color: gpsLine.color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {gpsLine.text}
                    {currentLat !== null && currentLon !== null
                      ? `  •  ${currentLat.toFixed(5)}, ${currentLon.toFixed(5)}`
                      : ''}
                  </Text>
                </View>
              </View>
            </View>
          </ScrollView>
        )}

        {/* Page dots */}
        <View pointerEvents="none" style={[styles.pageDots, { marginBottom: 8 }]}>
          {pageTabs.map((tab) => (
            <View key={`dot-${tab.key}`} style={[styles.pageDot, punchTab === tab.key && styles.pageDotActive]} />
          ))}
        </View>
      </View>

      {/* ================= FIXED BOTTOM: PUNCH IN / PUNCH OUT ================= */}
      <View style={[styles.bottomBar, isCompact && styles.bottomBarCompact, { paddingBottom: 14 }]}>
        <View style={[styles.bottomStatusRow, isCompact && styles.bottomStatusRowCompact, colStyle]}>
          <View style={styles.bottomTimeChip}>
            <Ionicons name="log-in-outline" size={ms(12)} color="#15803D" />
            <Text style={styles.bottomTimeText}>IN {shiftPunchState.inTimeStr || '--:--'}</Text>
          </View>
          <View style={styles.bottomTimeChip}>
            <Ionicons name="log-out-outline" size={ms(12)} color="#C62828" />
            <Text style={styles.bottomTimeText}>OUT {shiftPunchState.outTimeStr || '--:--'}</Text>
          </View>
          <Text
            style={[styles.bottomHint, { color: punchReady ? '#15803D' : '#B45309' }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {punchReady
              ? (isHindi ? '✓ पंच के लिए तैयार' : '✓ Ready to punch')
              : !capturedImageUri
              ? (isHindi ? 'सेल्फी बाकी है' : 'Selfie pending')
              : (isHindi ? 'लोकेशन जांच बाकी' : 'Location pending')}
          </Text>
        </View>

        <View style={[styles.bottomBtnRow, colStyle]}>
          {/* Punch IN (disabled once punched in) */}
          <TouchableOpacity
            style={[
              styles.punchBtn,
              isCompact && styles.punchBtnCompact,
              styles.punchInBtn,
              (shiftPunchState.hasPunchedIn || isNightShiftPunchInBlocked || !capturedImageUri || currentLat === null || !canSatisfyLocation) && styles.punchBtnDim,
            ]}
            activeOpacity={shiftPunchState.hasPunchedIn || isNightShiftPunchInBlocked ? 1 : 0.88}
            disabled={shiftPunchState.hasPunchedIn || punchLoading}
            onPress={() => handlePunch('IN')}
          >
            {punchLoading && !shiftPunchState.hasPunchedIn ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons
                  name={shiftPunchState.hasPunchedIn ? 'checkmark-circle' : isNightShiftPunchInBlocked ? 'lock-closed' : 'finger-print'}
                  size={ms(20)}
                  color="#FFFFFF"
                />
                <View style={{ flexShrink: 1 }}>
                  <Text style={styles.punchBtnTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {shiftPunchState.hasPunchedIn
                      ? (isHindi ? 'पंच IN हो गया' : 'PUNCHED IN')
                      : (isHindi ? 'पंच IN' : 'PUNCH IN')}
                  </Text>
                  <Text style={styles.punchBtnSub} numberOfLines={1}>
                    {shiftPunchState.hasPunchedIn
                      ? (shiftPunchState.inTimeStr || (isHindi ? 'शिफ्ट सक्रिय' : 'Shift Active'))
                      : isNightShiftPunchInBlocked
                      ? (isHindi ? '11:59 PM के बाद बंद' : 'Closed after 11:59 PM')
                      : (isHindi ? 'शिफ्ट प्रारंभ' : 'Shift Start')}
                  </Text>
                </View>
              </>
            )}
          </TouchableOpacity>

          {/* Punch OUT (supports re-punch OUT) */}
          <TouchableOpacity
            style={[
              styles.punchBtn,
              isCompact && styles.punchBtnCompact,
              styles.punchOutBtn,
              (!shiftPunchState.hasPunchedIn || !capturedImageUri || currentLat === null || !canSatisfyLocation) && styles.punchBtnDim,
            ]}
            activeOpacity={!shiftPunchState.hasPunchedIn ? 1 : 0.88}
            disabled={!shiftPunchState.hasPunchedIn || punchLoading}
            onPress={() => handlePunch('OUT')}
          >
            {punchLoading && shiftPunchState.hasPunchedIn ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons
                  name={shiftPunchState.hasPunchedOut ? 'refresh' : 'log-out-outline'}
                  size={ms(20)}
                  color="#FFFFFF"
                />
                <View style={{ flexShrink: 1 }}>
                  <Text style={styles.punchBtnTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {shiftPunchState.hasPunchedOut
                      ? (isHindi ? 'फिर से OUT' : 'RE-PUNCH OUT')
                      : (isHindi ? 'पंच OUT' : 'PUNCH OUT')}
                  </Text>
                  <Text style={styles.punchBtnSub} numberOfLines={1}>
                    {shiftPunchState.hasPunchedOut
                      ? (shiftPunchState.outTimeStr
                        ? `${shiftPunchState.outTimeStr} • ${isHindi ? 'अपडेट' : 'Update'}`
                        : (isHindi ? 'अपडेट करें' : 'Tap to update'))
                      : !shiftPunchState.hasPunchedIn
                      ? (isHindi ? 'पहले IN आवश्यक' : 'Requires IN first')
                      : (isHindi ? 'शिफ्ट समाप्त' : 'Shift End')}
                  </Text>
                </View>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Fullscreen Interactive Map Modal ── */}
      <Modal
        visible={isMapModalVisible}
        animationType="slide"
        statusBarTranslucent={true}
        onRequestClose={() => setIsMapModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalHeader, { paddingTop: topInset, height: ms(54) + topInset }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.modalHeaderTitle} numberOfLines={1}>
                {isHindi ? '🗺️ लाइव लोकेशन रडार' : '🗺️ Live Location Radar'}
              </Text>
              <Text style={styles.unitSubtitle} numberOfLines={1}>
                {isHindi ? 'ज़ूम करने के लिए पिंच करें • देखने के लिए ड्रैग करें' : 'Pinch to zoom • Drag to explore'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              activeOpacity={0.7}
              onPress={() => setIsMapModalVisible(false)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <AppIcon name="close" size={18} color="#0F172A" />
            </TouchableOpacity>
          </View>

          <View style={styles.modalMapArea}>
            <WebViewComponent
              key={`modal-${selectedMode}-${unitLat}-${unitLon}-${geofenceRadius}`}
              ref={modalWebViewRef}
              originWhitelist={['*']}
              source={{ html: buildMapHtml(true), baseUrl: 'https://localhost' }}
              style={styles.mapWebView}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              geolocationEnabled={true}
              scrollEnabled={true}
              onMessage={onMapMessage}
            />
          </View>

          <View style={[styles.modalBottomBar, { paddingBottom: bottomInset + ms(8) }]}>
            <View style={styles.modalBottomInfo}>
              <Text style={styles.modalBottomDistance} numberOfLines={1}>
                {isModeBypassed
                  ? selectedMode === 'WFH'
                    ? (isHindi ? '🏠 घर से काम मोड' : '🏠 Work From Home Mode')
                    : (isHindi ? '🚗 ऑफसाइट / फील्ड विज़िट मोड' : '🚗 Offsite / Field Visit Mode')
                  : `${insideGeofence ? (isHindi ? '✓ जियोफेंस के भीतर' : '✓ Inside Geofence') : (isHindi ? '✗ जियोफेंस से बाहर' : '✗ Outside Geofence')} (${distanceMeters ?? '...'}m)`}
              </Text>
              <Text style={styles.modalBottomCoords} numberOfLines={1}>
                {isModeBypassed
                  ? `GPS: ${currentLat?.toFixed(5) ?? '--'}, ${currentLon?.toFixed(5) ?? '--'}`
                  : `${isHindi ? 'साइट' : 'Site'}: ${unitName} • GPS: ${currentLat?.toFixed(5) ?? '--'}, ${currentLon?.toFixed(5) ?? '--'}`}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.gpsRefreshBtn}
              activeOpacity={0.7}
              onPress={refreshGpsLocation}
            >
              <AppIcon name="refresh" size={14} color={colors.primary} />
              <Text style={styles.gpsRefreshBtnText}>{isHindi ? 'पुनः केंद्रित करें' : 'Recenter'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Global Custom Alert Card Modal (Replaces native system Alert.alert) */}
      <CustomAlertModal
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        type={alertConfig.type}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig((prev) => ({ ...prev, visible: false }))}
      />
    </AppScreenContainer>
  );
};
