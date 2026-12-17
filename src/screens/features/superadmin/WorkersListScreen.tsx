import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Image,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Modal,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Linking,
  Share,
  LayoutAnimation,
  UIManager,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './WorkersListScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  AppIcon,
  AppButton,
  CustomAlertModal,
  CustomAlertButton,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { WebView } from 'react-native-webview';

const WebViewComponent: any = WebView;
import { apiClient, staffApi, superadminApi, API_ENDPOINTS } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { useAuthStore } from '../../../store/authStore';
import { useTranslation } from '../../../i18n';

interface WorkerItem {
  id?: number;
  emp_code: string;
  emp_name: string;
  emp_mobile_no?: string;
  emp_email_id?: string;
  comp_code?: string;
  unit_code?: string;
  client_code?: string;
  designation_code?: string;
  role?: string;
  employee_type?: string;
  joining_date?: string;
  location_city?: string;
  location?: string;
  status?: string;
  shift_type?: string;
  photo?: string;
  emp_photo?: string;
  profile_photo?: string;
  avatar?: string;
  image_url?: string;
}

// Performance profiler for Workers Directory APIs
const timedWorkersApi = async <T,>(name: string, fn: () => Promise<T>): Promise<T> => {
  const t0 = Date.now();
  try {
    const res: any = await fn();
    const cost = Date.now() - t0;
    let detail = '';
    if (res?.success && res?.data) {
      const list = Array.isArray(res.data) ? res.data : res.data?.results;
      if (Array.isArray(list)) {
        detail = ` | Fetched ${list.length} records`;
      } else if (typeof res.data === 'object') {
        detail = ' | OK';
      }
    } else if (res && !res.success) {
      detail = ` | Failed (${res.statusCode || ''}): ${res.error || 'Unknown error'}`;
    }
    console.log(`[Workers Directory API] ⏱️ ${name} -> ${cost}ms${detail}`);
    return res;
  } catch (err) {
    const cost = Date.now() - t0;
    console.warn(`[Workers Directory API] ❌ ${name} failed after ${cost}ms:`, err);
    throw err;
  }
};


const formatJoiningDate = (rawDate?: string): string => {
  if (!rawDate) return '—';
  try {
    const clean = rawDate.split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3) {
      const year = parts[0];
      const monthIdx = parseInt(parts[1], 10) - 1;
      const day = parts[2];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (monthIdx >= 0 && monthIdx < 12) {
        return day + ' ' + months[monthIdx] + ' ' + year;
      }
    }
    return clean;
  } catch {
    return rawDate;
  }
};

const formatPunchTime = (rawStr: any): string => {
  if (!rawStr) return '';
  const s = String(rawStr).trim();
  if (!s || s === '--:--' || s.toLowerCase() === 'recorded' || s.toLowerCase() === 'null') return '';
  if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(s)) return s.toUpperCase();
  const timePart = s.includes(' ') || s.includes('T') ? s.split(/[ T]/)[1] : s;
  if (timePart) {
    const parts = timePart.split(':');
    const hh = parseInt(parts[0], 10);
    const mm = parseInt(parts[1], 10);
    if (!isNaN(hh) && !isNaN(mm)) {
      const ampm = hh >= 12 ? 'PM' : 'AM';
      const h12 = hh % 12 || 12;
      return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ampm}`;
    }
  }
  return s.length >= 5 ? s.substring(0, 5) : s;
};

const resolveWorkerPunchInfo = (logs: any[]) => {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const todayDash = `${yyyy}-${mm}-${dd}`;
  const todaySlash = `${dd}/${mm}/${yyyy}`;

  if (!Array.isArray(logs) || logs.length === 0) {
    return { isPresent: false, inTime: '', outTime: '', punchDate: todaySlash, dateStr: todaySlash };
  }

  // Filter logs strictly for TODAY'S punches only
  const isFromToday = (l: any) => {
    const raw = String(
      l.date_time || l.Date_Time || l.camera_intime || l.Camera_intime || l.attendances_intime || l.datecurrent || l.offline_date || ''
    ).trim();
    return raw.startsWith(todayDash) || raw.includes(todaySlash);
  };

  const todayLogs = logs.filter(isFromToday);

  // If worker has no punches for today, reset completely to Not Present / Absent
  if (todayLogs.length === 0) {
    return {
      isPresent: false,
      inTime: '',
      outTime: '',
      punchDate: todaySlash,
      dateStr: todaySlash,
    };
  }

  const activeLog = todayLogs[0];
  let inTime = '';
  let outTime = '';

  const rawIn =
    activeLog.camera_intime ||
    activeLog.Camera_intime ||
    activeLog.attendances_intime ||
    activeLog.Attendances_intime ||
    activeLog.in_time ||
    (activeLog.punch_type?.toLowerCase() === 'in' ? activeLog.punch_time : null) ||
    activeLog.date_time;

  const rawOut =
    activeLog.camera_outtime ||
    activeLog.Camera_outtime ||
    activeLog.attendances_outtime ||
    activeLog.Attendances_outtime ||
    activeLog.out_time ||
    (activeLog.punch_type?.toLowerCase() === 'out' ? activeLog.punch_time : null);

  inTime = formatPunchTime(rawIn);
  outTime = formatPunchTime(rawOut);

  // Fallback: check other logs for today if punches were saved as separate rows
  if (!inTime) {
    for (const l of todayLogs) {
      if (String(l.attendances_click || l.punch_type || '').toLowerCase().includes('in')) {
        inTime = formatPunchTime(l.punch_time || l.datecurrent || l.date_time);
        if (inTime) break;
      }
    }
  }
  if (!outTime) {
    for (const l of todayLogs) {
      const rOut =
        l.camera_outtime ||
        l.Camera_outtime ||
        l.attendances_outtime ||
        l.Attendances_outtime ||
        l.out_time;
      if (rOut) {
        outTime = formatPunchTime(rOut);
        if (outTime) break;
      }
      if (String(l.attendances_click || l.punch_type || '').toLowerCase().includes('out')) {
        outTime = formatPunchTime(l.punch_time || l.datecurrent || l.date_time);
        if (outTime) break;
      }
    }
  }

  return {
    isPresent: !!inTime,
    inTime,
    outTime,
    punchDate: todaySlash,
    dateStr: todaySlash,
  };
};

interface MapRoutePoint {
  id: string;
  label: string;
  title: string;
  type: 'start' | 'waypoint' | 'end';
  lat: number;
  lng: number;
  time: string;
  address: string;
}

const generateRouteMapHtml = (
  points: MapRoutePoint[],
  basePoint?: { lat: number; lng: number } | null,
  baseRadius?: number | null,
  isHindi?: boolean
): string => {
  if (!points || points.length === 0) {
    return `<!DOCTYPE html><html><body style="display:flex;align-items:center;justify-content:center;height:100vh;margin:0;font-family:sans-serif;color:#64748B;background:#F8FAFC;"><p style="font-size:12px;font-weight:700;">${isHindi ? 'प्लॉट करने के लिए कोई निर्देशांक नहीं' : 'No coordinates to plot'}</p></body></html>`;
  }

  const safeBaseJson = JSON.stringify(
    basePoint && baseRadius ? { lat: basePoint.lat, lng: basePoint.lng, radius: baseRadius } : null
  );

  const safePointsJson = JSON.stringify(
    points.map((p) => ({
      label: p.label,
      title: p.title,
      type: p.type,
      lat: p.lat,
      lng: p.lng,
      time: p.time,
      address: (p.address || '').replace(/"/g, "'"),
    }))
  );

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, #map { width: 100%; height: 100%; background: #F8FAFC; }
    .custom-pin {
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      color: #FFFFFF;
      font-weight: 800;
      font-size: 11px;
      font-family: system-ui, -apple-system, sans-serif;
      box-shadow: 0 3px 8px rgba(0,0,0,0.32);
      border: 2px solid #FFFFFF;
    }
    .pin-start {
      background: linear-gradient(135deg, #10B981, #047857);
      width: 28px;
      height: 28px;
    }
    .pin-waypoint {
      background: linear-gradient(135deg, #3B82F6, #1D4ED8);
      width: 24px;
      height: 24px;
      font-size: 10px;
    }
    .pin-end {
      background: linear-gradient(135deg, #EF4444, #B91C1C);
      width: 28px;
      height: 28px;
    }
    .leaflet-popup-content-wrapper {
      border-radius: 10px;
      padding: 4px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.18);
      font-family: system-ui, -apple-system, sans-serif;
    }
    .popup-box {
      font-size: 12px;
      line-height: 1.4;
      color: #1E293B;
    }
    .popup-title {
      font-weight: 800;
      font-size: 13px;
      margin-bottom: 2px;
    }
    .popup-time {
      font-weight: 700;
      color: #2563EB;
      margin-bottom: 3px;
      font-size: 11px;
    }
    .popup-addr {
      color: #64748B;
      font-size: 11px;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var points = ${safePointsJson};
    var baseFence = ${safeBaseJson};
    var map = L.map('map', {
      zoomControl: false,
      attributionControl: false
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    if (baseFence && baseFence.lat && baseFence.lng && baseFence.radius) {
      L.circle([baseFence.lat, baseFence.lng], {
        radius: baseFence.radius,
        color: '#C62828',
        fillColor: '#C62828',
        fillOpacity: 0.12,
        weight: 1.5
      }).addTo(map);
    }

    var latlngs = [];
    var markers = [];

    points.forEach(function(p) {
      var ll = [p.lat, p.lng];
      latlngs.push(ll);

      var pinClass = 'custom-pin ';
      if (p.type === 'start') {
        pinClass += 'pin-start';
      } else if (p.type === 'end') {
        pinClass += 'pin-end';
      } else {
        pinClass += 'pin-waypoint';
      }

      var icon = L.divIcon({
        className: '',
        html: '<div class="' + pinClass + '">' + p.label + '</div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14]
      });

      var marker = L.marker(ll, { icon: icon }).addTo(map);
      var popupHtml = '<div class="popup-box">' +
        '<div class="popup-title">' + p.title + '</div>' +
        (p.time ? '<div class="popup-time">🕒 ' + p.time + '</div>' : '') +
        (p.address ? '<div class="popup-addr">📍 ' + p.address + '</div>' : '') +
        '</div>';
      marker.bindPopup(popupHtml);
      markers.push(marker);
    });

    if (latlngs.length > 1) {
      var bounds = L.latLngBounds(latlngs);
      map.fitBounds(bounds, { padding: [35, 35], maxZoom: 17 });

      function drawFallbackLine() {
        L.polyline(latlngs, {
          color: '#1E40AF',
          weight: 6,
          opacity: 0.25
        }).addTo(map);
        L.polyline(latlngs, {
          color: '#2563EB',
          weight: 3.5,
          opacity: 0.9,
          dashArray: '8, 6'
        }).addTo(map);
      }

      // Snap route along actual roads using OSRM (Blinkit/Zomato style) with straight-line fallback
      try {
        var sampled = latlngs;
        if (latlngs.length > 25) {
          sampled = [latlngs[0]];
          var step = Math.ceil((latlngs.length - 2) / 23);
          for (var i = 1; i < latlngs.length - 1; i += step) {
            sampled.push(latlngs[i]);
          }
          sampled.push(latlngs[latlngs.length - 1]);
        }
        var coordsParam = sampled.map(function(c) { return c[1] + ',' + c[0]; }).join(';');
        var ctrl = new AbortController();
        var tId = setTimeout(function() { ctrl.abort(); }, 4000);
        fetch('https://router.project-osrm.org/route/v1/driving/' + coordsParam + '?overview=full&geometries=geojson', { signal: ctrl.signal })
          .then(function(r) { clearTimeout(tId); return r.json(); })
          .then(function(data) {
            if (data && data.routes && data.routes[0] && data.routes[0].geometry && data.routes[0].geometry.coordinates) {
              var roadLatLngs = data.routes[0].geometry.coordinates.map(function(pt) { return [pt[1], pt[0]]; });
              L.polyline(roadLatLngs, {
                color: '#1E40AF',
                weight: 7,
                opacity: 0.28
              }).addTo(map);
              L.polyline(roadLatLngs, {
                color: '#2563EB',
                weight: 4.5,
                opacity: 0.95
              }).addTo(map);
            } else {
              drawFallbackLine();
            }
          })
          .catch(function() {
            clearTimeout(tId);
            drawFallbackLine();
          });
      } catch (e) {
        drawFallbackLine();
      }
    } else if (latlngs.length === 1) {
      map.setView(latlngs[0], 16);
      markers[0].openPopup();
    }
  </script>
</body>
</html>`;
};

export const WorkersListScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentUser } = useAuthStore();
  const { goBack, navigate } = useNavigation();
  const insets = useSafeAreaInsets();

  const [workers, setWorkers] = useState<WorkerItem[]>([]);
  const [unitNameMap, setUnitNameMap] = useState<Record<string, string>>({});
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>({});
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('ALL');
  const [unitDropdownOpen, setUnitDropdownOpen] = useState<boolean>(false);
  const [unitDropdownSearch, setUnitDropdownSearch] = useState<string>('');

  // Expandable live attendance logs per worker
  const [attendanceData, setAttendanceData] = useState<
    Record<string, { loading: boolean; logs: any[]; fetched: boolean }>
  >({});

  // Collapsible dropdown worker cards state
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

  const toggleCardExpand = (empCode: string) => {
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedCards((prev) => ({
      ...prev,
      [empCode]: !prev[empCode],
    }));
  };

  // Assign Shift Modal State
  const [assignShiftModalVisible, setAssignShiftModalVisible] = useState(false);
  const [selectedWorkerForShift, setSelectedWorkerForShift] = useState<WorkerItem | null>(null);
  const [availableShifts, setAvailableShifts] = useState<any[]>([]);
  const [loadingAvailableShifts, setLoadingAvailableShifts] = useState(false);
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null);
  const [savingShiftAssignment, setSavingShiftAssignment] = useState(false);
  const [assignedShiftsMap, setAssignedShiftsMap] = useState<Record<string, string>>({});
  const [promotingEmpCode, setPromotingEmpCode] = useState<string | null>(null);

  // Send Credentials Modal State
  const [sendCredsModalVisible, setSendCredsModalVisible] = useState(false);
  const [selectedWorkerForCreds, setSelectedWorkerForCreds] = useState<WorkerItem | null>(null);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [tempPassword, setTempPassword] = useState('Staff@123');

  // Send Salary Slip Modal State
  const [sendSlipModalVisible, setSendSlipModalVisible] = useState(false);
  const [selectedWorkerForSlip, setSelectedWorkerForSlip] = useState<WorkerItem | null>(null);
  const [slipMonth, setSlipMonth] = useState<number>(new Date().getMonth() + 1);
  const [slipYear, setSlipYear] = useState<number>(new Date().getFullYear());
  const [slipRecipientEmail, setSlipRecipientEmail] = useState('');
  const [fetchingSlipData, setFetchingSlipData] = useState(false);
  const [workerSlipData, setWorkerSlipData] = useState<any | null>(null);

  // Live Tracking Modal State (strictly SQL-backed via /api/attendance/android-logs-portal/current-location/)
  const [trackingModalVisible, setTrackingModalVisible] = useState(false);
  const [selectedWorkerForTracking, setSelectedWorkerForTracking] = useState<WorkerItem | null>(null);
  const [trackingLogs, setTrackingLogs] = useState<any[]>([]);
  const [loadingTracking, setLoadingTracking] = useState(false);
  const [trackingDaysRange, setTrackingDaysRange] = useState<1 | 7 | 30>(7);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [trackingMeta, setTrackingMeta] = useState<{
    mode?: string;
    basePoint?: { lat: number; lng: number } | null;
    baseRadius?: number | null;
    geofenceFlag?: string | null;
  } | null>(null);
  const [todayPunchStatus, setTodayPunchStatus] = useState<'not_punched' | 'active' | 'ended' | null>(null);
  const [todayPunchLabel, setTodayPunchLabel] = useState<string>('');
  const [todayPunchRecord, setTodayPunchRecord] = useState<any | null>(null);
  const [resolvedAddressesMap, setResolvedAddressesMap] = useState<Record<string, string>>({});

  // Custom Global Alert State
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

  const fetchWorkers = async () => {
    try {
      const allWorkers: WorkerItem[] = [];
      let page = 1;
      let hasNext = true;

      while (hasNext && page <= 50) {
        const res = await timedWorkersApi(
          `Employees List (GET /api/hr/employees/?page=${page})`,
          () => apiClient.get<any>(`${API_ENDPOINTS.EMPLOYEES}?page=${page}`)
        );
        if (!res.success || !res.data) {
          break;
        }
        const raw = res.data;
        if (Array.isArray(raw)) {
          allWorkers.push(...raw);
          hasNext = false;
        } else {
          if (Array.isArray(raw.results)) {
            allWorkers.push(...raw.results);
          }
          hasNext = Boolean(raw.next);
          page += 1;
        }
      }

      setWorkers(allWorkers);

      // Build shift map: shift_type from employee record as baseline
      const shiftMap: Record<string, string> = {};
      allWorkers.forEach((w) => {
        if (w.emp_code && w.shift_type && String(w.shift_type).trim()) {
          shiftMap[String(w.emp_code).trim().toUpperCase()] = String(w.shift_type).trim();
        }
      });
      setAssignedShiftsMap(shiftMap);

      // Enrich from shift-calendar: process endpoint returns current month grid
      // with embedded shifts[] (id->name) and results[].days.dayNN = shift_id
      const now = new Date();
      const todayKey = `day${String(now.getDate()).padStart(2, '0')}`;
      apiClient.get<any>(
        `/api/masters/shift-calendar/process/?month=${now.getMonth() + 1}&year=${now.getFullYear()}`
      ).then((calRes) => {
        if (!calRes.success || !calRes.data) return;
        const data = calRes.data;
        // id -> shift_name lookup from embedded shifts array
        const idToName: Record<number, string> = {};
        (Array.isArray(data.shifts) ? data.shifts : []).forEach((s: any) => {
          if (s.id && s.shift_name) idToName[Number(s.id)] = String(s.shift_name).trim();
        });
        const rows: any[] = Array.isArray(data.results) ? data.results : [];
        const enriched: Record<string, string> = { ...shiftMap };
        rows.forEach((row: any) => {
          const empKey = String(row.emp_code || '').trim().toUpperCase();
          if (!empKey) return;
          const daysObj = row.days || {};
          const sid = Number(daysObj[todayKey] || 0);
          if (sid > 0 && idToName[sid]) {
            enriched[empKey] = idToName[sid];
          }
        });
        setAssignedShiftsMap(enriched);
      }).catch(() => {});

      // Fetch unit names so the Select Unit dropdown displays "CODE (Unit Name)"
      superadminApi
        .getUnits()
        .then((uRes) => {
          if (uRes.success && uRes.data) {
            const uList = Array.isArray(uRes.data) ? uRes.data : (uRes.data as any).results || [];
            const nextMap: Record<string, string> = {};
            uList.forEach((u: any) => {
              const code = String(u.unit_code || '').trim();
              const name = String(u.unit_name || '').trim();
              if (code && name) nextMap[code] = name;
            });
            if (Object.keys(nextMap).length > 0) setUnitNameMap(nextMap);
          }
        })
        .catch(() => {});
      // Fetch employee profile/passport photos in one bulk call for worker avatars
      try {
        const docsRes = await apiClient.get<any>(`${API_ENDPOINTS.EMPLOYEE_DOCUMENTS}?page_size=500`);
        if (docsRes.success && docsRes.data) {
          const dList: any[] = Array.isArray(docsRes.data)
            ? docsRes.data
            : docsRes.data.results || [];
          const nextAvatars: Record<string, string> = {};
          dList.forEach((d: any) => {
            const code = String(d.emp_code || '').trim().toLowerCase();
            const docKey = String(d.document_type || d.image_name || '').toLowerCase();
            const fileUrl = d.file || d.file_url || d.image_path || d.image_url || '';
            if (code && fileUrl && (docKey.includes('photo') || docKey.includes('passport'))) {
              nextAvatars[code] = fileUrl;
            }
          });
          if (Object.keys(nextAvatars).length > 0) {
            setAvatarMap(nextAvatars);
          }
        }
      } catch {
        // fallback to deterministic /media/employee_documents/ or initials
      }
    } catch (e) {
      console.warn('[WorkersListScreen] Error fetching employees:', e);
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message: isHindi
          ? 'बैकएंड से कर्मचारियों की सूची लोड नहीं हो सकी।'
          : 'Could not load workers list from backend.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchWorkers();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchWorkers();
  };

  const handleToggleAttendance = async (empCode: string) => {
    const existing = attendanceData[empCode];
    if (existing && existing.fetched) {
      // Toggle visibility off by removing or collapsing
      setAttendanceData((prev) => ({
        ...prev,
        [empCode]: { ...existing, fetched: !existing.fetched },
      }));
      return;
    }

    setAttendanceData((prev) => ({
      ...prev,
      [empCode]: { loading: true, logs: [], fetched: true },
    }));

    try {
      const res = await timedWorkersApi(`Punch Logs (${empCode}) (GET /api/attendance/android-logs/)`, () =>
        staffApi.getLivePunchLogs(empCode)
      );
      let logs: any[] = [];
      if (res.success && res.data) {
        const d = res.data;
        logs = Array.isArray(d) ? d : Array.isArray(d.results) ? d.results : [];
      }
      setAttendanceData((prev) => ({
        ...prev,
        [empCode]: { loading: false, logs, fetched: true },
      }));
    } catch (err) {
      console.warn('[WorkersList] Error fetching attendance for', empCode, err);
      setAttendanceData((prev) => ({
        ...prev,
        [empCode]: { loading: false, logs: [], fetched: true },
      }));
    }
  };

  const handleOpenAssignShift = async (worker: WorkerItem) => {
    setSelectedWorkerForShift(worker);
    setSelectedShiftId(null);
    setAssignShiftModalVisible(true);
    setLoadingAvailableShifts(true);
    try {
      console.log('[ShiftAssign] Fetching shifts for unit:', worker.unit_code);
      const res = await timedWorkersApi(`Shifts for Unit ${worker.unit_code} (GET /api/masters/shifts/)`, () =>
        superadminApi.getShifts(worker.unit_code)
      );
      console.log('[ShiftAssign] GET /api/masters/shifts/ response:', {
        success: res.success,
        statusCode: res.statusCode,
        error: res.error,
        count: Array.isArray(res.data) ? res.data.length : (res.data as any)?.results?.length ?? 0,
      });
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        setAvailableShifts(list);
        if (list.length > 0) {
          setSelectedShiftId(list[0].id);
        }
      } else {
        setAvailableShifts([]);
      }
    } catch {
      setAvailableShifts([]);
    } finally {
      setLoadingAvailableShifts(false);
    }
  };

  const handleSaveShiftAssignment = async () => {
    if (!selectedWorkerForShift || !selectedShiftId) {
      showToast({
        type: 'error',
        title: isHindi ? 'चयन अनुपलब्ध' : 'Selection Missing',
        message: isHindi ? 'कृपया एक शिफ्ट चुनें।' : 'Please select a shift.',
      });
      return;
    }

    const chosenShift = availableShifts.find((s) => s.id === selectedShiftId);
    setSavingShiftAssignment(true);

    try {
      const today = new Date();
      const month = today.getMonth() + 1;
      const year = today.getFullYear();
      const monthDays = new Date(year, month, 0).getDate();

      // Populate full month with this shift
      const daysPayload: Record<string, number> = {};
      for (let d = 1; d <= monthDays; d++) {
        daysPayload[`day${String(d).padStart(2, '0')}`] = selectedShiftId;
      }

      const calendarPayload = {
        emp_code: selectedWorkerForShift.emp_code,
        unit_code: selectedWorkerForShift.unit_code || '',
        month,
        year,
        days: daysPayload,
      };
      console.log('[ShiftAssign] POST /api/masters/shift-calendar/update_row/ payload:', {
        emp_code: calendarPayload.emp_code,
        unit_code: calendarPayload.unit_code,
        month: calendarPayload.month,
        year: calendarPayload.year,
        shiftId: selectedShiftId,
        daysCount: Object.keys(daysPayload).length,
      });

      const res = await timedWorkersApi(`Save Shift Calendar (POST /api/masters/shift-calendar/update_row/)`, () =>
        apiClient.post<any>('/api/masters/shift-calendar/update_row/', calendarPayload)
      );
      console.log('[ShiftAssign] POST /api/masters/shift-calendar/update_row/ response:', {
        success: res.success,
        statusCode: res.statusCode,
        data: res.data,
        error: res.error,
      });

      // Shift is saved in shift-calendar, not in employee.shift_type (read-only endpoint).
      // Update local state directly from chosen shift so UI reflects immediately.
      if (res.success && chosenShift) {
        const shiftName = chosenShift.shift_name || '';
        const empKey = String(selectedWorkerForShift.emp_code).trim().toUpperCase();
        setAssignedShiftsMap((prev) => ({ ...prev, [empKey]: shiftName }));
        setWorkers((prev) =>
          prev.map((w) =>
            w.emp_code === selectedWorkerForShift.emp_code
              ? { ...w, shift_type: shiftName }
              : w
          )
        );
      }

      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'शिफ्ट असाइन की गई' : 'Shift Assigned',
          message: isHindi
            ? `वर्तमान चक्र के लिए ${selectedWorkerForShift.emp_name} को ${chosenShift?.shift_name || 'शिफ्ट'} असाइन की गई!`
            : `${chosenShift?.shift_name || 'Shift'} assigned to ${selectedWorkerForShift.emp_name} for current cycle!`,
        });
        setAssignShiftModalVisible(false);
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'असाइनमेंट विफल' : 'Assignment Failed',
          message: res.error || (isHindi ? 'शिफ्ट असाइन नहीं की जा सकी।' : 'Could not assign shift.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'त्रुटि' : 'Error',
        message: e?.message || (isHindi ? 'बैकएंड से कनेक्ट करने में विफल।' : 'Failed to connect to backend.'),
      });
    } finally {
      setSavingShiftAssignment(false);
    }
  };

  const handlePromoteToSupervisor = (worker: WorkerItem) => {
    setAlertConfig({
      visible: true,
      title: isHindi ? 'यूनिट सुपरवाइज़र पदोन्नति' : 'Promote to Unit Supervisor',
      message: isHindi
        ? `क्या आप ${worker.emp_name} (${worker.emp_code}) को यूनिट ${worker.unit_code || 'वर्तमान साइट'} का यूनिट सुपरवाइज़र नियुक्त करना चाहते हैं?\n\nइससे उनकी भूमिका सुपरवाइज़र में अपडेट हो जाएगी और वे इस यूनिट के सभी अन्य कर्मचारियों के रिपोर्टिंग अधिकारी बन जाएंगे ताकि अवकाश आवेदन सीधे उन्हें स्वीकृति के लिए भेजे जाएं।`
        : `Do you want to designate ${worker.emp_name} (${worker.emp_code}) as the Unit Supervisor for Unit ${worker.unit_code || 'current site'}?\n\nThis will update their role to Supervisor and set them as the Reporting Officer for all other workers in this unit so leave applications will be routed directly to them for approval.`,
      type: 'warning',
      buttons: [
        {
          text: isHindi ? 'रद्द करें' : 'Cancel',
          style: 'cancel',
          onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
        },
        {
          text: isHindi ? 'पदोन्नत करें' : 'Promote',
          style: 'default',
          onPress: async () => {
            setAlertConfig((prev) => ({ ...prev, visible: false }));
            setPromotingEmpCode(worker.emp_code);
            try {
              // 1. Promote this employee to Supervisor in backend
              const promoteRes = await timedWorkersApi(`Promote Employee ${worker.emp_code} (PATCH /api/hr/employees/${worker.emp_code}/)`, () =>
                apiClient.patch<any>(
                  `${API_ENDPOINTS.EMPLOYEES}${worker.emp_code}/`,
                  {
                    role: 'Supervisor',
                    designation_code: 'Supervisor',
                    grade_code: 'Supervisor',
                  }
                )
              );

              if (!promoteRes.success) {
                setAlertConfig({
                  visible: true,
                  title: isHindi ? 'पदोन्नति विफल' : 'Promotion Failed',
                  message:
                    promoteRes.error ||
                    (isHindi
                      ? 'बैकएंड पर कर्मचारी की भूमिका अपडेट करने में विफल।'
                      : 'Failed to update employee role on backend.'),
                  type: 'danger',
                  buttons: [
                    {
                      text: isHindi ? 'ठीक है' : 'OK',
                      onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                    },
                  ],
                });
                setPromotingEmpCode(null);
                return;
              }

              // 2. Ensure Supervisor role exists in enterprise roles
              try {
                const rolesRes = await superadminApi.getRoles();
                const existingRoles = Array.isArray(rolesRes.data)
                  ? rolesRes.data
                  : rolesRes.data?.results || [];
                const hasSupRole = existingRoles.some(
                  (r: any) => (r.name || '').toLowerCase() === 'supervisor'
                );
                if (!hasSupRole) {
                  await superadminApi.createRole({
                    name: 'Supervisor',
                    approval_level: '1',
                  });
                }
              } catch (roleErr) {
                console.warn('[WorkersList] Ensure supervisor role error:', roleErr);
              }

              // 3. Set reporting_to on all other workers in the same unit
              if (worker.unit_code) {
                const unitWorkers = workers.filter(
                  (w) => w.unit_code === worker.unit_code && w.emp_code !== worker.emp_code
                );
                if (unitWorkers.length > 0) {
                  await Promise.allSettled(
                    unitWorkers.map((w) =>
                      apiClient.patch(`${API_ENDPOINTS.EMPLOYEES}${w.emp_code}/`, {
                        reporting_to: worker.emp_code,
                      })
                    )
                  );
                }
              }

              setAlertConfig({
                visible: true,
                title: isHindi ? 'सुपरवाइज़र नियुक्त' : 'Supervisor Appointed',
                message: isHindi
                  ? `${worker.emp_name} अब यूनिट ${worker.unit_code || ''} के सुपरवाइज़र हैं।\n\nइस यूनिट के सभी कर्मचारियों को उन्हें रिपोर्ट करने के लिए असाइन किया गया है, और अवकाश आवेदन अब समीक्षा के लिए सीधे उन्हें भेजे जाएंगे।`
                  : `${worker.emp_name} is now the Supervisor for Unit ${worker.unit_code || ''}.\n\nAll workers in this unit have been assigned to report to them, and leave applications will now be routed directly to them for review.`,
                type: 'success',
                buttons: [
                  {
                    text: isHindi ? 'पूर्ण' : 'Done',
                    onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                  },
                ],
              });

              // 3. Refresh list from backend
              fetchWorkers();
            } catch (err: any) {
              setAlertConfig({
                visible: true,
                title: isHindi ? 'त्रुटि' : 'Error',
                message: err?.message || (isHindi ? 'पदोन्नति पूरी नहीं हो सकी।' : 'Could not complete promotion.'),
                type: 'danger',
                buttons: [
                  {
                    text: isHindi ? 'ठीक है' : 'OK',
                    onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                  },
                ],
              });
            } finally {
              setPromotingEmpCode(null);
            }
          },
        },
      ],
    });
  };

  const handleOpenSendCredentials = (worker: WorkerItem) => {
    setSelectedWorkerForCreds(worker);
    setRecipientEmail(worker.emp_email_id || '');
    setTempPassword('Staff@123');
    setSendCredsModalVisible(true);
  };

  const formatDdmmyyyy = (dt: Date) => {
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  const fetchWorkerLiveTracking = async (worker: WorkerItem, daysRange: 1 | 7 | 30) => {
    setLoadingTracking(true);
    setTrackingError(null);
    try {
      const toDt = new Date();
      const fromDt = new Date();
      fromDt.setDate(toDt.getDate() - (daysRange - 1));
      const yyyy = toDt.getFullYear();
      const mm = String(toDt.getMonth() + 1).padStart(2, '0');
      const dd = String(toDt.getDate()).padStart(2, '0');
      const historyDateStr = `${yyyy}-${mm}-${dd}`;

      const unitParam = (worker.unit_code || '').trim();
      const formatYmd = (dt: Date) => {
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      };
      const legacyUrl = `/api/masters/portal/ho/tracking/?unit_code=${encodeURIComponent(
        unitParam
      )}&from=${encodeURIComponent(formatDdmmyyyy(fromDt))}&to=${encodeURIComponent(
        formatDdmmyyyy(toDt)
      )}`;

      const historyDates: string[] = [];
      if (daysRange === 7) {
        for (let offset = 6; offset >= 0; offset--) {
          const d = new Date(toDt);
          d.setDate(toDt.getDate() - offset);
          historyDates.push(formatYmd(d));
        }
      } else {
        historyDates.push(formatYmd(toDt));
      }

      const fetchModernHistory = async () => {
        if (daysRange === 1) {
          const historyUrl = `/api/attendance/tracking/history/?emp_code=${encodeURIComponent(
            worker.emp_code
          )}&date=${encodeURIComponent(historyDates[0])}`;
          return apiClient.get<any>(historyUrl);
        }
        if (daysRange === 7) {
          const dayResponses = await Promise.allSettled(
            historyDates.map((dStr) =>
              apiClient.get<any>(
                `/api/attendance/tracking/history/?emp_code=${encodeURIComponent(
                  worker.emp_code
                )}&date=${encodeURIComponent(dStr)}`
              )
            )
          );
          const mergedPoints: any[] = [];
          let latestMeta: any = null;
          dayResponses.forEach((res, idx) => {
            if (res.status === 'fulfilled' && res.value.success && res.value.data) {
              const pts = Array.isArray(res.value.data.points) ? res.value.data.points : [];
              if (pts.length > 0) {
                latestMeta = res.value.data;
                pts.forEach((p: any) => mergedPoints.push({ ...p, _sessionDate: historyDates[idx] }));
              }
            }
          });
          return {
            success: mergedPoints.length > 0,
            data: latestMeta ? { ...latestMeta, points: mergedPoints } : { points: [] },
          };
        }
        return { success: false, data: { points: [] } };
      };

      const [historyResult, punchResult] = await Promise.allSettled([
        timedWorkersApi(`Tracking History (${worker.emp_code}, ${daysRange}d)`, fetchModernHistory),
        timedWorkersApi(`Tracking Punch Logs (${worker.emp_code}) (GET /api/attendance/android-logs/)`, () =>
          staffApi.getLivePunchLogs(worker.emp_code)
        ),
      ]);

      let trackResult: PromiseSettledResult<any> = historyResult;
      const historyPts =
        historyResult.status === 'fulfilled' &&
        historyResult.value.success &&
        Array.isArray(historyResult.value.data?.points)
          ? historyResult.value.data.points
          : [];

      if (historyPts.length > 0 && (daysRange === 1 || daysRange === 7) && historyResult.status === 'fulfilled') {
        const hData = historyResult.value.data;
        setTrackingMeta({
          mode: hData.mode || undefined,
          basePoint: hData.base_point || null,
          baseRadius: hData.base_radius || null,
          geofenceFlag: hData.geofence_flag || null,
        });
      } else {
        setTrackingMeta(null);
        const legacyRes = await timedWorkersApi(`Live Tracking for Unit ${unitParam} (GET /api/masters/portal/ho/tracking/)`, () =>
          apiClient.get<any>(legacyUrl)
        );
        trackResult = { status: 'fulfilled', value: legacyRes };
      }

      // Resolve today's punch-in / punch-out status from SQL punch logs
      if (punchResult.status === 'fulfilled' && punchResult.value.success && punchResult.value.data) {
        const pLogs = Array.isArray(punchResult.value.data)
          ? punchResult.value.data
          : (punchResult.value.data as any).results || [];
        const yyyy = toDt.getFullYear();
        const mm = String(toDt.getMonth() + 1).padStart(2, '0');
        const dd = String(toDt.getDate()).padStart(2, '0');
        const todayDash = `${yyyy}-${mm}-${dd}`;
        const todaySlash = `${dd}/${mm}/${yyyy}`;

        let todayPunch = Array.isArray(pLogs)
          ? pLogs.find((log: any) => {
              const raw = String(
                log.date_time || log.Date_Time || log.attendances_intime || log.camera_intime || ''
              ).trim();
              return raw.startsWith(todayDash) || raw.includes(todaySlash);
            })
          : null;

        // Night shift lookback: check yesterday's log if today's is not yet recorded
        if (!todayPunch && Array.isArray(pLogs)) {
          const yest = new Date();
          yest.setDate(yest.getDate() - 1);
          const yDash = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
          const ySlash = `${String(yest.getDate()).padStart(2, '0')}/${String(yest.getMonth() + 1).padStart(2, '0')}/${yest.getFullYear()}`;
          const yestPunch = pLogs.find((log: any) => {
            const raw = String(log.date_time || log.Date_Time || log.attendances_intime || log.camera_intime || '').trim();
            return raw.startsWith(yDash) || raw.includes(ySlash);
          });
          if (yestPunch) {
            todayPunch = yestPunch;
          }
        }

        setTodayPunchRecord(todayPunch);

        if (todayPunch) {
          const rawIn =
            todayPunch.camera_intime || todayPunch.Camera_intime || todayPunch.attendances_intime;
          const rawOut =
            todayPunch.camera_outtime || todayPunch.Camera_outtime || todayPunch.attendances_outtime;
          const formattedIn = formatPunchTime(rawIn);
          const formattedOut = formatPunchTime(rawOut);
          if (formattedIn && formattedOut) {
            setTodayPunchStatus('ended');
            setTodayPunchLabel(
              isHindi
                ? `शिफ्ट आज पूर्ण • इन: ${formattedIn} • आउट: ${formattedOut}`
                : `Shift Completed Today • IN: ${formattedIn} • OUT: ${formattedOut}`
            );
          } else if (formattedIn) {
            setTodayPunchStatus('active');
            setTodayPunchLabel(
              isHindi
                ? `शिफ्ट सक्रिय • ${formattedIn} पर पंच इन`
                : `Shift Active • Punched In at ${formattedIn}`
            );
          } else {
            setTodayPunchStatus('not_punched');
            setTodayPunchLabel(isHindi ? 'आज पंच इन नहीं किया गया' : 'Not Punched In Today');
          }

          // Reverse geocode Punch-In coordinates if address is generic or short
          const pLat = String(todayPunch.EMP_LATITUDE || todayPunch.latitude || todayPunch.cur_latitude || '').trim();
          const pLon = String(todayPunch.EMP_LONGTUTDE || todayPunch.EMP_LONGITUDE || todayPunch.longitude || todayPunch.cur_longtitude || '').trim();
          const pAddr = String(todayPunch.unit_empaddress || todayPunch.EMP_ADDRESS || todayPunch.address || '').trim();
          if (pLat && pLon && (!pAddr || pAddr.length < 15)) {
            const pKey = `${pLat},${pLon}`;
            fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(pLat)}&lon=${encodeURIComponent(pLon)}&zoom=18&addressdetails=1`,
              { headers: { 'User-Agent': 'IHMS-Mobile-App/1.0' } }
            )
              .then((r) => r.json())
              .then((gj) => {
                if (gj?.display_name) {
                  setResolvedAddressesMap((prev) => ({ ...prev, [pKey]: String(gj.display_name) }));
                }
              })
              .catch(() => {});
          }
        } else {
          setTodayPunchStatus('not_punched');
          setTodayPunchLabel(isHindi ? 'आज पंच इन नहीं किया गया' : 'Not Punched In Today');
        }
      } else {
        setTodayPunchRecord(null);
        setTodayPunchStatus('not_punched');
        setTodayPunchLabel(isHindi ? 'आज पंच इन नहीं किया गया' : 'Not Punched In Today');
      }

      if (historyPts.length > 0 && (daysRange === 1 || daysRange === 7)) {
        const formatUtcToLocal = (rawDt: string, rawTime: string, fallbackDate?: string): string => {
          try {
            if (rawDt) {
              const normalized = rawDt.includes(' ') ? rawDt.replace(' ', 'T') : rawDt;
              const d = new Date(normalized);
              if (!isNaN(d.getTime())) {
                if (daysRange === 7) {
                  return d.toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                    timeZone: 'Asia/Kolkata',
                  });
                }
                return d.toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: true,
                  timeZone: 'Asia/Kolkata',
                });
              }
            }
          } catch {}
          return fallbackDate ? `${fallbackDate} ${rawTime || ''}`.trim() : rawTime || rawDt || '';
        };

        const mappedRows = historyPts.map((pt: any) => {
          let ts = 0;
          try {
            const rawDt = String(pt.datetime || '');
            if (rawDt) {
              ts = Date.parse(rawDt.replace(' ', 'T')) || 0;
            }
          } catch {}
          return {
            emp_code: worker.emp_code,
            cur_latitude: String(pt.lat),
            cur_longtitude: String(pt.lng),
            cur_date: formatUtcToLocal(pt.datetime || '', pt.time || '', pt._sessionDate),
            _ts: ts,
            cur_address:
              pt.type === 'START'
                ? isHindi
                  ? 'शिफ्ट प्रारंभ (पंच-इन)'
                  : 'Shift Start (Punch-In)'
                : pt.dist
                ? isHindi
                  ? `+${Math.round(pt.dist)}m चला गया`
                  : `Moved +${Math.round(pt.dist)}m`
                : isHindi
                  ? 'लाइव GPS बिंदु'
                  : 'Live GPS Point',
          };
        });
        setTrackingLogs(mappedRows);
      } else if (trackResult.status === 'fulfilled' && trackResult.value.success && trackResult.value.data) {
        const resData = trackResult.value.data;
        const list = Array.isArray(resData) ? resData : resData.results || [];
        const targetName = (worker.emp_name || '').trim().toLowerCase();
        const targetCode = (worker.emp_code || '').trim().toLowerCase();
        // Backend aliases emp_name (e.g. "Name" or "Name-Reliever") as `emp_code` in tracking
        const workerRows = list.filter((r: any) => {
          const rEmp = String(r.emp_code || '').trim().toLowerCase();
          return (targetName && rEmp.includes(targetName)) || (targetCode && rEmp === targetCode);
        });
        setTrackingLogs(workerRows);

        // Reverse-geocode any ping whose address is missing or generic (so Admin sees exact street/area address)
        workerRows.slice(0, 10).forEach(async (row: any) => {
          const rLat = String(row.cur_latitude || '').trim();
          const rLon = String(row.cur_longtitude || '').trim();
          const rAddr = String(row.cur_address || '').trim();
          const key = `${rLat},${rLon}`;
          if (!rLat || !rLon) return;
          const isGeneric =
            !rAddr ||
            rAddr.toLowerCase() === 'active shift gps ping' ||
            rAddr.toLowerCase() === 'field gps ping' ||
            rAddr.length < 18;
          if (!isGeneric) return;
          try {
            const geoRes = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(rLat)}&lon=${encodeURIComponent(rLon)}&zoom=18&addressdetails=1`,
              { headers: { 'User-Agent': 'IHMS-Mobile-App/1.0' } }
            );
            if (geoRes.ok) {
              const gj: any = await geoRes.json();
              if (gj?.display_name) {
                setResolvedAddressesMap((prev) => ({ ...prev, [key]: String(gj.display_name) }));
              }
            }
          } catch {}
        });
      } else {
        setTrackingLogs([]);
        const errMsg =
          trackResult.status === 'fulfilled'
            ? trackResult.value.error
            : isHindi
              ? 'लाइव ट्रैकिंग रिकॉर्ड प्राप्त नहीं हो सके।'
              : 'Could not fetch live tracking records.';
        setTrackingError(
          errMsg ||
            (isHindi
              ? 'लाइव ट्रैकिंग रिकॉर्ड प्राप्त नहीं हो सके।'
              : 'Could not fetch live tracking records.')
        );
      }
    } catch (e: any) {
      setTrackingLogs([]);
      setTrackingError(
        e?.message ||
          (isHindi
            ? 'ट्रैकिंग लॉग प्राप्त करते समय नेटवर्क त्रुटि।'
            : 'Network error while fetching tracking logs.')
      );
    } finally {
      setLoadingTracking(false);
    }
  };

  const handleOpenLiveTracking = (worker: WorkerItem) => {
    setSelectedWorkerForTracking(worker);
    setTrackingDaysRange(1);
    setTrackingLogs([]);
    setTodayPunchRecord(null);
    setTodayPunchStatus(null);
    setTodayPunchLabel('');
    setTrackingModalVisible(true);
    fetchWorkerLiveTracking(worker, 1);
  };

  // Compute Route Points (A ➔ B ➔ C ➔ End) from Punch-In and GPS tracking pings
  const routePoints = useMemo<MapRoutePoint[]>(() => {
    const pts: MapRoutePoint[] = [];

    // 1. Point A (Punch-In Location)
    let hasPointA = false;
    if (todayPunchRecord) {
      const latVal = parseFloat(
        todayPunchRecord.EMP_LATITUDE ||
        todayPunchRecord.latitude ||
        todayPunchRecord.cur_latitude ||
        todayPunchRecord.in_latitude ||
        '0'
      );
      const lngVal = parseFloat(
        todayPunchRecord.EMP_LONGTUTDE ||
        todayPunchRecord.EMP_LONGITUDE ||
        todayPunchRecord.longitude ||
        todayPunchRecord.cur_longtitude ||
        todayPunchRecord.in_longitude ||
        '0'
      );
      if (!isNaN(latVal) && !isNaN(lngVal) && latVal !== 0 && lngVal !== 0) {
        const inTimeStr = formatPunchTime(
          todayPunchRecord.camera_intime ||
          todayPunchRecord.Camera_intime ||
          todayPunchRecord.attendances_intime ||
          todayPunchRecord.in_time ||
          todayPunchRecord.date_time
        );
        const resolvedAddr =
          resolvedAddressesMap[`${latVal},${lngVal}`] ||
          todayPunchRecord.unit_empaddress ||
          todayPunchRecord.EMP_ADDRESS ||
          todayPunchRecord.address ||
          'Punch-In Site';
        pts.push({
          id: 'point-a',
          label: 'A',
          title: isHindi ? 'बिंदु A • पंच-इन' : 'Point A • Punch-In',
          type: 'start',
          lat: latVal,
          lng: lngVal,
          time: inTimeStr || (isHindi ? 'पंच-इन' : 'Punch-In'),
          address: resolvedAddr,
        });
        hasPointA = true;
      }
    }

    // 2. Intermediate tracking pings (strictly sorted oldest to newest by timestamp)
    const parseLogTs = (r: any): number => {
      if (typeof r._ts === 'number' && r._ts > 0) return r._ts;
      const raw = String(r.cur_date || '').trim();
      const parsed = Date.parse(raw.replace(' ', 'T'));
      return isNaN(parsed) ? 0 : parsed;
    };

    const validPings = trackingLogs
      .filter((r: any) => {
        const lt = parseFloat(r.cur_latitude);
        const lg = parseFloat(r.cur_longtitude);
        return !isNaN(lt) && !isNaN(lg) && lt !== 0 && lg !== 0;
      })
      .slice()
      .sort((a: any, b: any) => {
        const ta = parseLogTs(a);
        const tb = parseLogTs(b);
        if (ta && tb) return ta - tb;
        return 0;
      });

    // Deduplicate pings that are at the exact same location (< 15 meters)
    const filteredPings: any[] = [];
    validPings.forEach((ping) => {
      const pLat = parseFloat(ping.cur_latitude);
      const pLng = parseFloat(ping.cur_longtitude);
      const last = filteredPings[filteredPings.length - 1];
      if (!last) {
        if (hasPointA && pts[0]) {
          const distFromA = Math.hypot(pLat - pts[0].lat, pLng - pts[0].lng);
          if (distFromA < 0.00015) return;
        }
        filteredPings.push(ping);
      } else {
        const lastLat = parseFloat(last.cur_latitude);
        const lastLng = parseFloat(last.cur_longtitude);
        const diff = Math.hypot(pLat - lastLat, pLng - lastLng);
        if (diff >= 0.00015) {
          filteredPings.push(ping);
        }
      }
    });

    const alphabet = hasPointA ? 'BCDEFGHIJKLMNOPQRSTUVWXYZ' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    filteredPings.forEach((ping, idx) => {
      const pLat = parseFloat(ping.cur_latitude);
      const pLng = parseFloat(ping.cur_longtitude);
      const isLast = idx === filteredPings.length - 1;
      const letter = alphabet[idx % alphabet.length] || `W${idx + 1}`;
      const pingTime = formatPunchTime(ping.cur_date || ping.date_time || ping.cur_time) || ping.cur_date || '';
      const pingAddr =
        resolvedAddressesMap[`${pLat},${pLng}`] ||
        ping.cur_address ||
        (isHindi ? 'ट्रैकिंग वेपॉइंट' : 'Tracking Waypoint');

      if (isLast && filteredPings.length > 0) {
        pts.push({
          id: `point-${idx}`,
          label: todayPunchStatus === 'ended' ? (isHindi ? 'समाप्त' : 'End') : letter,
          title:
            todayPunchStatus === 'ended'
              ? isHindi
                ? 'बिंदु अंत • पंच-आउट'
                : 'Point End • Punch-Out'
              : isHindi
                ? `वर्तमान स्थान (${letter})`
                : `Current Location (${letter})`,
          type: 'end',
          lat: pLat,
          lng: pLng,
          time: pingTime,
          address: pingAddr,
        });
      } else {
        pts.push({
          id: `point-${idx}`,
          label: letter,
          title: isHindi ? `वेपॉइंट ${letter}` : `Waypoint ${letter}`,
          type: 'waypoint',
          lat: pLat,
          lng: pLng,
          time: pingTime,
          address: pingAddr,
        });
      }
    });

    // Fallback: If Point A wasn't in punch log but we have tracking pings, first ping is Point A
    if (!hasPointA && pts.length > 0) {
      pts[0].label = 'A';
      pts[0].title = isHindi ? 'बिंदु A • प्रारंभ / पहला पिंग' : 'Point A • Start / First Ping';
      pts[0].type = 'start';
    }

    return pts;
  }, [todayPunchRecord, trackingLogs, resolvedAddressesMap, todayPunchStatus, isHindi]);

  // Compute total route distance in km
  const routeDistanceKm = useMemo(() => {
    if (routePoints.length < 2) return 0;
    let total = 0;
    for (let i = 0; i < routePoints.length - 1; i++) {
      const p1 = routePoints[i];
      const p2 = routePoints[i + 1];
      const R = 6371;
      const dLat = ((p2.lat - p1.lat) * Math.PI) / 180;
      const dLon = ((p2.lng - p1.lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((p1.lat * Math.PI) / 180) *
          Math.cos((p2.lat * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      total += R * c;
    }
    return Math.round(total * 10) / 10;
  }, [routePoints]);

  const handleOpenSendSalarySlip = async (worker: WorkerItem) => {
    setSelectedWorkerForSlip(worker);
    setSlipRecipientEmail(worker.emp_email_id || '');
    const currentM = new Date().getMonth() + 1;
    const currentY = new Date().getFullYear();
    setSlipMonth(currentM);
    setSlipYear(currentY);
    setWorkerSlipData(null);
    setSendSlipModalVisible(true);

    // Fetch live processed salary stats from backend SQL for this worker
    setFetchingSlipData(true);
    try {
      const res = await timedWorkersApi(`Salary Slip Data for ${worker.emp_code} (GET /api/payroll/mobile-salary-slip/data/)`, () =>
        apiClient.get<any>(
          `/api/payroll/mobile-salary-slip/data/?month=${currentM}&year=${currentY}&emp=${encodeURIComponent(worker.emp_code)}`
        )
      );
      if (res.success && res.data) {
        setWorkerSlipData(res.data);
      }
    } catch (e) {
      console.warn('[WorkersListScreen] Slip data check:', e);
    } finally {
      setFetchingSlipData(false);
    }
  };

  const handleSendSalarySlipEmail = async () => {
    if (!selectedWorkerForSlip) return;
    const monthNames = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const mName = monthNames[slipMonth] || `Month ${slipMonth}`;
    const subject = `Official Salary Slip - ${mName} ${slipYear} | ${selectedWorkerForSlip.emp_name} (${selectedWorkerForSlip.emp_code})`;

    const gross = workerSlipData?.basic_vda ? `₹${workerSlipData.basic_vda}` : 'As per muster';
    const net = workerSlipData?.Payment ? `₹${workerSlipData.Payment}` : 'Calculated';
    const days = workerSlipData?.Total_Days_Present || workerSlipData?.Working_Days || 'Recorded';

    const body = `Dear ${selectedWorkerForSlip.emp_name},

Please find below the summary of your official Salary Slip for ${mName} ${slipYear}:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Employee ID: ${selectedWorkerForSlip.emp_code}
• Designation: ${selectedWorkerForSlip.designation_code || selectedWorkerForSlip.role || 'Staff'}
• Site / Unit: ${selectedWorkerForSlip.unit_code || 'Site Unit'}
• Period: ${mName} ${slipYear}
• Days Present: ${days}
• Net Payable Amount: ${net}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━

You can also view and download your full printable PDF salary slip anytime by logging into the NG GLOBAL Mobile App:
🔗 Portal: https://ihms.app

For any payroll queries, please reach out to the NG GLOBAL Accounts & HR Department.

Best regards,
Payroll & Accounts Team
NG GLOBAL Integrated Solutions`;

    const emailTo = slipRecipientEmail.trim();
    const mailtoUrl = `mailto:${encodeURIComponent(emailTo)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    try {
      await Linking.openURL(mailtoUrl);
      showToast({
        type: 'success',
        title: isHindi ? 'Gmail / ईमेल खोला गया' : 'Gmail / Email Opened',
        message: isHindi
          ? `${selectedWorkerForSlip.emp_name} के लिए वेतन पर्ची ड्राफ्ट तैयार है।`
          : `Salary slip draft ready for ${selectedWorkerForSlip.emp_name}.`,
      });
      setSendSlipModalVisible(false);
    } catch {
      try {
        await Share.share({ title: subject, message: body });
        setSendSlipModalVisible(false);
      } catch {
        showToast({
          type: 'error',
          title: isHindi ? 'त्रुटि' : 'Error',
          message: isHindi
            ? 'इस डिवाइस पर मेल क्लाइंट खोलने में असमर्थ।'
            : 'Unable to open mail client on this device.',
        });
      }
    }
  };

  const buildCredentialMessage = (worker: WorkerItem, pass: string) => {
    return {
      subject: `NG GLOBAL Portal - Login Credentials for ${worker.emp_name} (${worker.emp_code})`,
      body: `Hello ${worker.emp_name},

Welcome to the team! Below are your official NG GLOBAL mobile app login credentials:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Portal / App Link: https://ihms.app
• Login ID (Username): ${worker.emp_code}
• Password: ${pass}
• Designation: ${worker.designation_code || worker.role || 'Staff'}
• Assigned Site: ${worker.unit_code || 'Site Unit'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Please download the NG GLOBAL app and sign in with the Login ID and Password provided above.
If you have any questions or need assistance, please contact your unit supervisor.

Best regards,
NG GLOBAL Administration`,
    };
  };

  const handleSendEmail = async () => {
    if (!selectedWorkerForCreds) return;
    const { subject, body } = buildCredentialMessage(selectedWorkerForCreds, tempPassword);
    const emailTo = recipientEmail.trim();
    const mailtoUrl = `mailto:${encodeURIComponent(emailTo)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    try {
      // Direct open without relying strictly on canOpenURL on Android 11+
      await Linking.openURL(mailtoUrl);
      showToast({
        type: 'success',
        title: isHindi ? 'Gmail / ईमेल खोला गया' : 'Gmail / Email Opened',
        message: isHindi
          ? `${selectedWorkerForCreds.emp_name} को क्रेडेंशियल भेजने के लिए तैयार।`
          : `Ready to send credentials to ${selectedWorkerForCreds.emp_name}.`,
      });
      setSendCredsModalVisible(false);
    } catch (e) {
      console.warn('[handleSendEmail] openURL direct failed, falling back to Share:', e);
      try {
        await Share.share({ title: subject, message: body });
        setSendCredsModalVisible(false);
      } catch {
        showToast({
          type: 'error',
          title: isHindi ? 'त्रुटि' : 'Error',
          message: isHindi
            ? 'मेल क्लाइंट या शेयर खोलने में असमर्थ।'
            : 'Unable to open mail client or share.',
        });
      }
    }
  };

  // Distinct unit codes for quick filter chips
  const unitOptions = useMemo(() => {
    const map = new Map<string, number>();
    workers.forEach((w) => {
      const code = (w.unit_code || '').trim() || 'Unassigned';
      map.set(code, (map.get(code) || 0) + 1);
    });
    const list: Array<{ code: string; label: string; count: number }> = [
      { code: 'ALL', label: isHindi ? 'सभी यूनिट्स' : 'All Units', count: workers.length },
    ];
    map.forEach((count, code) => {
      const uName = unitNameMap[code];
      list.push({
        code,
        label:
          code === 'Unassigned'
            ? isHindi
              ? 'अनिर्दिष्ट'
              : 'Unassigned'
            : uName
              ? `${code} (${uName})`
              : code,
        count,
      });
    });
    return list;
  }, [workers, unitNameMap, isHindi]);

  // Filtered workers list
  const filteredWorkers = useMemo(() => {
    return workers.filter((w) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        (w.emp_name && w.emp_name.toLowerCase().includes(q)) ||
        (w.emp_code && w.emp_code.toLowerCase().includes(q)) ||
        (w.emp_mobile_no && w.emp_mobile_no.includes(q)) ||
        (w.designation_code && w.designation_code.toLowerCase().includes(q));

      const wUnit = (w.unit_code || '').trim() || 'Unassigned';
      const matchUnit =
        selectedUnitFilter === 'ALL' || wUnit === selectedUnitFilter;

      return matchQuery && matchUnit;
    });
  }, [workers, searchQuery, selectedUnitFilter]);

  const renderWorkerCard = ({ item }: { item: WorkerItem }) => {
    const isExpanded = !!expandedCards[item.emp_code];
    const attInfo = attendanceData[item.emp_code];
    const initial = (item.emp_name || 'W').charAt(0).toUpperCase();
    const empKey = String(item.emp_code || '').trim().toLowerCase();
    const compCodeForAvatar =
      item.comp_code ||
      currentUser?.companyId ||
      (currentUser?.scope as any)?.comp_code ||
      '';
    const rawPhotoPath =
      item.profile_photo ||
      item.emp_photo ||
      item.photo ||
      item.avatar ||
      item.image_url ||
      avatarMap[empKey] ||
      (compCodeForAvatar && item.emp_code
        ? `/media/employee_documents/${compCodeForAvatar}/${item.emp_code}/photo.jpg`
        : '');
    const avatarSource =
      rawPhotoPath && !failedAvatars[item.emp_code]
        ? apiClient.getImageSource(rawPhotoPath)
        : null;

    return (
      <View style={[styles.workerCard, isExpanded && styles.workerCardExpanded]}>
        {/* Top Header - Clean 3-item layout: Name, Unit, ID Badge + Profile Avatar */}
        <TouchableOpacity
          style={styles.cardHeaderPressable}
          onPress={() => toggleCardExpand(item.emp_code)}
          activeOpacity={0.7}
        >
          <View style={[styles.cardTopRow, isExpanded && styles.cardTopRowExpanded]}>
            <View style={styles.workerAvatarWrap}>
              <View style={styles.workerAvatar}>
                {avatarSource ? (
                  <Image
                    source={avatarSource}
                    style={styles.workerAvatarImg}
                    resizeMode="cover"
                    onError={() =>
                      setFailedAvatars((prev) =>
                        prev[item.emp_code] ? prev : { ...prev, [item.emp_code]: true }
                      )
                    }
                  />
                ) : (
                  <Text style={styles.workerAvatarText}>{initial}</Text>
                )}
              </View>
            </View>

            <View style={styles.workerMeta}>
              <View style={styles.workerNameRow}>
                <Text style={styles.workerName} numberOfLines={1}>
                  {item.emp_name}
                </Text>
              </View>
              <View style={styles.rolePillWrap}>
                <View style={styles.codeBadge}>
                  <Text style={styles.codeBadgeText}>{item.emp_code}</Text>
                </View>
                <View style={styles.unitPill}>
                  <Ionicons name="business-outline" size={11} color="#C62828" />
                  <Text style={styles.unitPillText} numberOfLines={1}>
                    {item.unit_code || (isHindi ? 'अनिर्दिष्ट' : 'Unassigned')}
                  </Text>
                </View>
              </View>
            </View>

            <View style={[styles.chevronWrap, isExpanded && styles.chevronWrapActive]}>
              <Ionicons
                name={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={isExpanded ? '#FFFFFF' : '#64748B'}
              />
            </View>
          </View>
        </TouchableOpacity>

        {/* Collapsible Dropdown Content */}
        {isExpanded && (
          <View style={styles.expandedContent}>

            {/* 1. Compact Worker Details & Credentials Card */}
            <View style={styles.credsCard}>
              <View style={styles.credsHeader}>
                <View style={styles.credsHeaderLeft}>
                  <Ionicons name="id-card-outline" size={13} color="#C62828" />
                  <Text style={styles.credsHeaderText}>
                    {isHindi ? 'कर्मचारी विवरण और लॉगिन' : 'WORKER DETAILS & CREDENTIALS'}
                  </Text>
                </View>
              </View>

              <View style={styles.compactRow}>
                <View style={styles.compactRowLeft}>
                  <View style={styles.compactIconBox}>
                    <Ionicons name="key-outline" size={11} color="#C62828" />
                  </View>
                  <Text style={styles.compactLabel}>{isHindi ? 'लॉगिन आईडी' : 'Login ID'}</Text>
                </View>
                <Text style={styles.compactValue} numberOfLines={1}>{item.emp_code}</Text>
              </View>

              <View style={styles.compactRow}>
                <View style={styles.compactRowLeft}>
                  <View style={styles.compactIconBox}>
                    <Ionicons name="business-outline" size={11} color="#C62828" />
                  </View>
                  <Text style={styles.compactLabel}>{isHindi ? 'साइट यूनिट' : 'Site Unit'}</Text>
                </View>
                <Text style={styles.compactValue} numberOfLines={1}>
                  {item.unit_code || (isHindi ? 'अनिर्दिष्ट' : 'Unassigned')}
                </Text>
              </View>

              <View style={styles.compactRow}>
                <View style={styles.compactRowLeft}>
                  <View style={styles.compactIconBox}>
                    <Ionicons name="call-outline" size={11} color="#C62828" />
                  </View>
                  <Text style={styles.compactLabel}>{isHindi ? 'मोबाइल' : 'Mobile'}</Text>
                </View>
                <Text style={styles.compactValue} numberOfLines={1}>
                  {item.emp_mobile_no || '—'}
                </Text>
              </View>

              {item.emp_email_id ? (
                <View style={styles.compactRow}>
                  <View style={styles.compactRowLeft}>
                    <View style={styles.compactIconBox}>
                      <Ionicons name="mail-outline" size={11} color="#C62828" />
                    </View>
                    <Text style={styles.compactLabel}>{isHindi ? 'ईमेल' : 'Email'}</Text>
                  </View>
                  <Text
                    style={styles.compactValue}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    {item.emp_email_id}
                  </Text>
                </View>
              ) : null}

              <View style={styles.compactRow}>
                <View style={styles.compactRowLeft}>
                  <View style={styles.compactIconBox}>
                    <Ionicons name="location-outline" size={11} color="#C62828" />
                  </View>
                  <Text style={styles.compactLabel}>{isHindi ? 'स्थान' : 'Location'}</Text>
                </View>
                <Text style={styles.compactValue} numberOfLines={1}>
                  {item.location_city || item.location || (isHindi ? 'साइट स्थान' : 'Site Location')}
                </Text>
              </View>

              <View style={[styles.compactRow, styles.compactRowLast]}>
                <View style={styles.compactRowLeft}>
                  <View style={styles.compactIconBox}>
                    <Ionicons name="calendar-outline" size={11} color="#C62828" />
                  </View>
                  <Text style={styles.compactLabel}>{isHindi ? 'जॉइनिंग' : 'Joining Date'}</Text>
                </View>
                <Text style={styles.compactValue} numberOfLines={1}>
                  {formatJoiningDate(item.joining_date)}
                </Text>
              </View>
            </View>

            {/* 2. Compact 2x2 Quick Actions Grid */}
            <View style={styles.actionsGrid}>
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={[styles.actionTile, { backgroundColor: '#FFF5F5', borderColor: '#F2C6C6' }]}
                  onPress={() => handleOpenSendCredentials(item)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.actionTileIconWrap, { backgroundColor: '#FCE8E8' }]}>
                    <Ionicons name="send-outline" size={13} color="#C62828" />
                  </View>
                  <Text style={[styles.actionTileText, { color: '#C62828' }]} numberOfLines={1}>
                    {isHindi ? 'लॉगिन भेजें' : 'Send Login ID'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionTile, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}
                  onPress={() => handleOpenLiveTracking(item)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.actionTileIconWrap, { backgroundColor: '#DBEAFE' }]}>
                    <Ionicons name="navigate-outline" size={13} color="#1D4ED8" />
                  </View>
                  <Text style={[styles.actionTileText, { color: '#1D4ED8' }]} numberOfLines={1}>
                    {isHindi ? 'लाइव ट्रैकिंग' : 'Live Tracking'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={[styles.actionTile, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}
                  onPress={() => handleOpenAssignShift(item)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.actionTileIconWrap, { backgroundColor: '#FEF3C7' }]}>
                    <Ionicons name="time-outline" size={13} color="#B45309" />
                  </View>
                  <Text style={[styles.actionTileText, { color: '#B45309' }]} numberOfLines={1}>
                    {assignedShiftsMap[String(item.emp_code || '').trim().toUpperCase()] || (isHindi ? 'शिफ्ट असाइन' : 'Assign Shift')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionTile, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}
                  onPress={() => handleToggleAttendance(item.emp_code)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.actionTileIconWrap, { backgroundColor: '#DCFCE7' }]}>
                    <Ionicons name="calendar-outline" size={13} color="#15803D" />
                  </View>
                  <Text style={[styles.actionTileText, { color: '#15803D' }]} numberOfLines={1}>
                    {attInfo?.fetched
                      ? isHindi
                        ? 'लॉग छिपाएं'
                        : 'Hide Logs'
                      : isHindi
                        ? 'उपस्थिति देखें'
                        : 'Attendance'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Live Attendance Drawer */}
            {attInfo?.fetched ? (
              <View style={styles.attendanceLogsDrawer}>
                {attInfo.loading ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                    <ActivityIndicator size="small" color="#C62828" />
                    <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                      {isHindi ? 'आज की उपस्थिति जाँची जा रही है...' : "Checking today's attendance..."}
                    </Text>
                  </View>
                ) : (() => {
                  const punch = resolveWorkerPunchInfo(attInfo.logs);
                  if (punch.isPresent && punch.inTime) {
                    return (
                      <View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' }} />
                            <Text style={{ fontSize: 12, fontWeight: '800', color: '#15803D' }}>
                              {isHindi ? 'आज उपस्थित' : 'PRESENT TODAY'}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '600' }}>
                            {punch.outTime
                              ? isHindi
                                ? 'शिफ्ट पूर्ण'
                                : 'Shift Completed'
                              : isHindi
                                ? 'शिफ्ट सक्रिय'
                                : 'Shift Active'}
                          </Text>
                        </View>

                        <View style={styles.logRow}>
                          <Text style={styles.logLabel}>
                            {isHindi ? 'पहला पंच (इन)' : 'First Punch (In)'}
                          </Text>
                          <Text style={styles.logVal}>{punch.inTime || '--:--'}</Text>
                        </View>

                        <View style={styles.logRow}>
                          <Text style={styles.logLabel}>
                            {isHindi ? 'पहला पंच (आउट)' : 'First Punch (Out)'}
                          </Text>
                          <Text style={[styles.logVal, !punch.outTime && { color: '#94A3B8' }]}>
                            {punch.outTime || (isHindi ? 'पंच आउट नहीं किया' : 'Not Punched Out')}
                          </Text>
                        </View>
                      </View>
                    );
                  }
                  return (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' }} />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#DC2626' }}>
                        {isHindi ? 'आज उपस्थित नहीं' : 'NOT PRESENT TODAY'}
                      </Text>
                    </View>
                  );
                })()}
              </View>
            ) : null}
          </View>
        )}
      </View>
    );
  };

  return (
    <AppScreenContainer
      style={styles.container}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'कर्मचारी निर्देशिका' : 'Workers Directory'}
          subtitle={isHindi ? 'क्रेडेंशियल, भूमिकाएं और उपस्थिति' : 'Credentials, Roles & Attendance'}
          onBack={goBack}
          rightComponent={
            <TouchableOpacity
              style={styles.headerActionBtn}
              onPress={() => navigate('AddStaff')}
              activeOpacity={0.8}
            >
              <Ionicons name="person-add-outline" size={14} color="#FFFFFF" />
              <Text style={styles.headerActionText}>
                {isHindi ? 'स्टाफ जोड़ें' : 'Add Staff'}
              </Text>
            </TouchableOpacity>
          }
        />
      }
    >
      {/* Workforce Overview Card (matching Dashboard & Profile hero card) */}
      <View style={styles.overviewCard}>
        <View style={styles.overviewStatItem}>
          <Text style={[styles.overviewStatValue, { color: '#C62828' }]}>
            {loading ? '—' : workers.length}
          </Text>
          <Text style={styles.overviewStatLabel}>
            {isHindi ? 'कुल स्टाफ' : 'Total Staff'}
          </Text>
        </View>
        <View style={styles.overviewStatDivider} />
        <View style={styles.overviewStatItem}>
          <Text style={styles.overviewStatValue}>
            {loading ? '—' : filteredWorkers.length}
          </Text>
          <Text style={styles.overviewStatLabel}>
            {isHindi ? 'दिखाए गए' : 'Showing'}
          </Text>
        </View>
        <View style={styles.overviewStatDivider} />
        <View style={styles.overviewStatItem}>
          <Text style={styles.overviewStatValue}>
            {loading ? '—' : Math.max(0, unitOptions.length - 1)}
          </Text>
          <Text style={styles.overviewStatLabel}>
            {isHindi ? 'यूनिट्स' : 'Units'}
          </Text>
        </View>
      </View>

      {/* Search Input */}
      <View style={styles.searchSection}>
        <View style={styles.searchInputWrap}>
          <AppIcon name="search" size={16} color="#C62828" />
          <TextInput
            placeholder={
              isHindi
                ? 'कर्मचारी के नाम, आईडी, मोबाइल या भूमिका से खोजें...'
                : 'Search by worker name, ID, mobile or role...'
            }
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn}>
              <AppIcon name="close" size={14} color="#64748B" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Unit Filter Dropdown */}
      {unitOptions.length > 1 ? (() => {
        const activeUnitOpt = unitOptions.find((o) => o.code === selectedUnitFilter) || unitOptions[0];
        const filteredUnitOpts = unitDropdownSearch.trim()
          ? unitOptions.filter(
              (o) =>
                o.label.toLowerCase().includes(unitDropdownSearch.trim().toLowerCase()) ||
                o.code.toLowerCase().includes(unitDropdownSearch.trim().toLowerCase())
            )
          : unitOptions;
        return (
          <>
            <View style={styles.unitDropdownWrap}>
              <TouchableOpacity
                style={styles.unitDropdownTrigger}
                onPress={() => setUnitDropdownOpen(true)}
                activeOpacity={0.8}
              >
                <View style={styles.unitDropdownLeft}>
                  <View style={styles.unitDropdownIconBox}>
                    <Ionicons
                      name={activeUnitOpt?.code === 'ALL' ? 'people-outline' : 'business-outline'}
                      size={15}
                      color="#C62828"
                    />
                  </View>
                  <Text style={styles.unitDropdownText} numberOfLines={1}>
                    {activeUnitOpt?.label || (isHindi ? 'सभी यूनिट्स' : 'All Units')}
                  </Text>
                </View>
                <View style={styles.unitDropdownRight}>
                  <View style={styles.unitDropdownCountPill}>
                    <Text style={styles.unitDropdownCountText}>{activeUnitOpt?.count ?? 0}</Text>
                  </View>
                  <Ionicons name="chevron-down" size={16} color="#64748B" />
                </View>
              </TouchableOpacity>
            </View>

            <Modal
              visible={unitDropdownOpen}
              transparent
              animationType="fade"
              onRequestClose={() => setUnitDropdownOpen(false)}
            >
              <TouchableOpacity
                style={styles.unitModalOverlay}
                activeOpacity={1}
                onPress={() => setUnitDropdownOpen(false)}
              >
                <TouchableOpacity
                  style={styles.unitModalCard}
                  activeOpacity={1}
                  onPress={() => {}}
                >
                  <View style={styles.unitModalHeader}>
                    <Text style={styles.unitModalTitle}>
                      {isHindi ? 'यूनिट चुनें' : 'Select Unit'}
                    </Text>
                    <TouchableOpacity onPress={() => setUnitDropdownOpen(false)}>
                      <Ionicons name="close" size={20} color="#64748B" />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.unitModalSearchWrap}>
                    <Ionicons name="search" size={15} color="#64748B" />
                    <TextInput
                      style={styles.unitModalSearchInput}
                      placeholder={isHindi ? 'यूनिट खोजें...' : 'Search unit...'}
                      placeholderTextColor="#94A3B8"
                      value={unitDropdownSearch}
                      onChangeText={setUnitDropdownSearch}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    {unitDropdownSearch ? (
                      <TouchableOpacity onPress={() => setUnitDropdownSearch('')}>
                        <Ionicons name="close-circle" size={16} color="#94A3B8" />
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <ScrollView style={{ paddingHorizontal: 12, marginBottom: 12 }} keyboardShouldPersistTaps="handled">
                    {filteredUnitOpts.map((opt) => {
                      const isSel = selectedUnitFilter === opt.code;
                      return (
                        <TouchableOpacity
                          key={opt.code}
                          style={[styles.unitModalOption, isSel && styles.unitModalOptionActive]}
                          onPress={() => {
                            setSelectedUnitFilter(opt.code);
                            setUnitDropdownOpen(false);
                          }}
                          activeOpacity={0.75}
                        >
                          <Text
                            style={[styles.unitModalOptionText, isSel && styles.unitModalOptionTextActive]}
                            numberOfLines={1}
                          >
                            {opt.label}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <View style={styles.unitDropdownCountPill}>
                              <Text style={styles.unitDropdownCountText}>{opt.count}</Text>
                            </View>
                            {isSel ? <Ionicons name="checkmark" size={16} color="#C62828" /> : null}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </TouchableOpacity>
              </TouchableOpacity>
            </Modal>
          </>
        );
      })() : null}

      {/* Count Banner */}
      <View style={styles.countBanner}>
        <Text style={styles.countBannerText}>
          {loading
            ? isHindi
              ? 'कार्यबल लोड हो रहा है...'
              : 'Loading workforce...'
            : isHindi
              ? `${filteredWorkers.length} कर्मचारी तैनात`
              : `${filteredWorkers.length} Worker${filteredWorkers.length === 1 ? '' : 's'} Deployed`}
        </Text>
      </View>

      {/* Workers List */}
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40 }}>
          <ActivityIndicator size="small" color="#C62828" />
          <Text style={{ marginTop: 8, color: '#64748B', fontSize: 12 }}>
            {isHindi ? 'कंपनी कर्मचारी लाए जा रहे हैं...' : 'Fetching company workers...'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredWorkers}
          keyExtractor={(item) => item.emp_code}
          renderItem={renderWorkerCard}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 30 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#C62828']}
              tintColor="#C62828"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <AppIcon name="users" size={48} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>
                {isHindi ? 'कोई कर्मचारी नहीं मिला' : 'No Workers Found'}
              </Text>
              <Text style={styles.emptySubtext}>
                {searchQuery
                  ? isHindi
                    ? 'आपकी खोज से मेल खाने वाला कोई कर्मचारी नहीं।'
                    : 'No personnel matching your search query.'
                  : isHindi
                    ? 'अभी तक कोई कर्मचारी तैनात नहीं किया गया है। किसी साइट यूनिट पर अपना पहला कर्मचारी तैनात करें।'
                    : 'No workers have been deployed yet. Deploy your first worker to a site unit.'}
              </Text>
              <TouchableOpacity
                style={styles.emptyActionBtn}
                onPress={() => navigate('AddStaff')}
                activeOpacity={0.8}
              >
                <Text style={styles.emptyActionBtnText}>
                  {isHindi ? '+ पहला कर्मचारी तैनात करें' : '+ Deploy First Worker'}
                </Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {/* Assign Shift Bottom Sheet Modal */}
      <Modal
        visible={assignShiftModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAssignShiftModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {isHindi ? 'शिफ्ट असाइन करें' : 'Assign Shift'}
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700', marginTop: 2 }}>
                  {isHindi ? 'कर्मचारी' : 'Worker'}: {selectedWorkerForShift?.emp_name} ({selectedWorkerForShift?.emp_code}) •{' '}
                  {isHindi ? 'यूनिट' : 'Unit'}: {selectedWorkerForShift?.unit_code}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setAssignShiftModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <AppIcon name="close" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A', marginBottom: 8 }}>
                {isHindi ? 'इस कर्मचारी के लिए शिफ्ट चुनें:' : 'Select Shift for this Worker:'}
              </Text>

              {loadingAvailableShifts ? (
                <ActivityIndicator size="small" color="#C62828" style={{ marginVertical: 20 }} />
              ) : availableShifts.length > 0 ? (
                availableShifts.map((shift: any) => {
                  const isSelected = selectedShiftId === shift.id;
                  const sFrom = shift.shift_from || shift.in_time || '--:--';
                  const sTo = shift.shift_to || shift.out_time || '--:--';
                  let hrsLabel = shift.working_hours ? `${shift.working_hours} Hrs` : '';
                  if (!hrsLabel) {
                    const m1 = String(sFrom).match(/(\d{1,2}):(\d{2})/);
                    const m2 = String(sTo).match(/(\d{1,2}):(\d{2})/);
                    if (m1 && m2) {
                      const min1 = parseInt(m1[1], 10) * 60 + parseInt(m1[2], 10);
                      let min2 = parseInt(m2[1], 10) * 60 + parseInt(m2[2], 10);
                      if (min2 < min1) min2 += 24 * 60;
                      if (min2 > min1) hrsLabel = `${((min2 - min1) / 60).toFixed(1)} Hrs`;
                    }
                  }
                  return (
                    <TouchableOpacity
                      key={shift.id}
                      style={[styles.shiftOptionCard, isSelected && styles.shiftOptionCardSelected]}
                      onPress={() => setSelectedShiftId(shift.id)}
                      activeOpacity={0.8}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.shiftOptionName}>{shift.shift_name}</Text>
                        <Text style={styles.shiftOptionTime}>
                          {isHindi ? 'समय' : 'Timing'}: {sFrom} - {sTo}{hrsLabel ? ` (${hrsLabel})` : ''}
                        </Text>
                      </View>
                      <AppIcon
                        name={isSelected ? 'check-circle' : 'clock'}
                        size={18}
                        color={isSelected ? '#C62828' : '#94A3B8'}
                      />
                    </TouchableOpacity>
                  );
                })
              ) : (
                <View style={{ padding: 16, backgroundColor: '#FEF2F2', borderRadius: 12, borderWidth: 1, borderColor: '#FECACA', marginBottom: 12 }}>
                  <Text style={{ fontSize: 12, color: '#DC2626', fontWeight: '700', textAlign: 'center' }}>
                    {isHindi
                      ? `यूनिट ${selectedWorkerForShift?.unit_code} के लिए अभी तक कोई शिफ्ट नहीं बनाई गई है!`
                      : `No shifts created for Unit ${selectedWorkerForShift?.unit_code} yet!`}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B', textAlign: 'center', marginTop: 4 }}>
                    {isHindi
                      ? 'कृपया साइट यूनिट्स में जाएं और इस साइट के लिए शिफ्ट जोड़ने हेतु "शिफ्ट प्रबंधित करें" पर क्लिक करें।'
                      : 'Please go to Site Units and click "Manage Shifts" to add a shift for this site.'}
                  </Text>
                </View>
              )}

              {availableShifts.length > 0 && (
                <AppButton
                  title={
                    savingShiftAssignment
                      ? isHindi
                        ? 'असाइन हो रहा है...'
                        : 'Assigning...'
                      : isHindi
                        ? 'शिफ्ट असाइनमेंट की पुष्टि करें'
                        : 'Confirm Shift Assignment'
                  }
                  onPress={handleSaveShiftAssignment}
                  loading={savingShiftAssignment}
                  style={{ marginTop: 12, marginBottom: 10 }}
                />
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Send Credentials Modal */}
      <Modal
        visible={sendCredsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSendCredsModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {isHindi ? 'क्रेडेंशियल भेजें' : 'Send Credentials'}
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700', marginTop: 2 }}>
                  {isHindi ? 'कर्मचारी' : 'Worker'}: {selectedWorkerForCreds?.emp_name} ({selectedWorkerForCreds?.emp_code}) •{' '}
                  {isHindi ? 'यूनिट' : 'Unit'}: {selectedWorkerForCreds?.unit_code || (isHindi ? 'साइट' : 'Site')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSendCredsModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <AppIcon name="close" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 8 }}>
              {/* Credentials Preview Card */}
              <View style={styles.credsPreviewBox}>
                <View style={styles.credsPreviewRow}>
                  <Text style={styles.credsPreviewLabel}>
                    {isHindi ? 'पोर्टल URL:' : 'Portal URL:'}
                  </Text>
                  <Text style={styles.credsPreviewVal}>https://ihms.app</Text>
                </View>
                <View style={styles.credsPreviewRow}>
                  <Text style={styles.credsPreviewLabel}>
                    {isHindi ? 'लॉगिन आईडी:' : 'Login ID:'}
                  </Text>
                  <Text style={[styles.credsPreviewVal, { color: '#C62828', fontWeight: '800' }]}>
                    {selectedWorkerForCreds?.emp_code}
                  </Text>
                </View>
                <View style={styles.credsPreviewRow}>
                  <Text style={styles.credsPreviewLabel}>
                    {isHindi ? 'पासवर्ड:' : 'Password:'}
                  </Text>
                  <Text style={[styles.credsPreviewVal, { color: '#B45309', fontWeight: '800' }]}>
                    {tempPassword}
                  </Text>
                </View>
              </View>

              {/* Editable Recipient Email Input */}
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.inputFieldLabel}>
                  {isHindi ? 'प्राप्तकर्ता का ईमेल पता:' : 'Recipient Email Address:'}
                </Text>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder={isHindi ? 'उदा. worker@example.com' : 'e.g. worker@example.com'}
                  placeholderTextColor="#94A3B8"
                  value={recipientEmail}
                  onChangeText={setRecipientEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              {/* Editable Temporary Password Input */}
              <View style={{ marginBottom: 16 }}>
                <Text style={styles.inputFieldLabel}>
                  {isHindi ? 'भेजने के लिए अस्थायी पासवर्ड:' : 'Temporary Password to Send:'}
                </Text>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder="Staff@123"
                  placeholderTextColor="#94A3B8"
                  value={tempPassword}
                  onChangeText={setTempPassword}
                  autoCapitalize="none"
                />
              </View>

              {/* Action Button: Send via Gmail */}
              <TouchableOpacity
                style={styles.sendEmailActionBtn}
                onPress={handleSendEmail}
                activeOpacity={0.8}
              >
                <AppIcon name="mail" size={16} color="#FFFFFF" />
                <Text style={styles.sendEmailActionBtnText}>
                  {isHindi ? 'Gmail से भेजें' : 'Send via Gmail'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Send Salary Slip Modal */}
      <Modal
        visible={sendSlipModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSendSlipModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {isHindi ? 'वेतन पर्ची भेजें' : 'Send Salary Slip'}
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700', marginTop: 2 }}>
                  {selectedWorkerForSlip?.emp_name} ({selectedWorkerForSlip?.emp_code}) •{' '}
                  {isHindi ? 'यूनिट' : 'Unit'}: {selectedWorkerForSlip?.unit_code || (isHindi ? 'साइट यूनिट' : 'Site Unit')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSendSlipModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <AppIcon name="close" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 8 }}>
              {/* Slip Live Breakdown Card */}
              <View style={[styles.credsPreviewBox, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}>
                {fetchingSlipData ? (
                  <View style={{ paddingVertical: 12, alignItems: 'center', justifyContent: 'center' }}>
                    <ActivityIndicator size="small" color="#059669" />
                    <Text style={{ fontSize: 11, color: '#047857', marginTop: 6, fontWeight: '600' }}>
                      {isHindi ? 'पेरोल तालिकाएं देखी जा रही हैं...' : 'Querying Payroll Tables...'}
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.credsPreviewRow}>
                      <Text style={styles.credsPreviewLabel}>
                        {isHindi ? 'अवधि (माह/वर्ष):' : 'Period (Month/Year):'}
                      </Text>
                      <Text style={[styles.credsPreviewVal, { color: '#047857', fontWeight: '800' }]}>
                        {slipMonth}/{slipYear}
                      </Text>
                    </View>
                    <View style={styles.credsPreviewRow}>
                      <Text style={styles.credsPreviewLabel}>
                        {isHindi ? 'कार्य दिवस / उपस्थिति:' : 'Days Worked / Present:'}
                      </Text>
                      <Text style={styles.credsPreviewVal}>
                        {workerSlipData?.Total_Days_Present ||
                          workerSlipData?.Working_Days ||
                          (isHindi ? 'मस्टर पर सक्रिय' : 'Active on Muster')}
                      </Text>
                    </View>
                    <View style={styles.credsPreviewRow}>
                      <Text style={styles.credsPreviewLabel}>
                        {isHindi ? 'शुद्ध देय वेतन:' : 'Net Payable Salary:'}
                      </Text>
                      <Text style={[styles.credsPreviewVal, { color: '#059669', fontSize: 14, fontWeight: '800' }]}>
                        {workerSlipData?.Payment
                          ? `₹${workerSlipData.Payment}`
                          : isHindi
                            ? 'PayPro में गणना की गई'
                            : 'Calculated in PayPro'}
                      </Text>
                    </View>
                  </>
                )}
              </View>

              {/* Editable Recipient Email Input */}
              <View style={{ marginBottom: 16 }}>
                <Text style={styles.inputFieldLabel}>
                  {isHindi ? 'प्राप्तकर्ता कर्मचारी ईमेल:' : 'Recipient Worker Email:'}
                </Text>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder={isHindi ? 'उदा. worker@example.com' : 'e.g. worker@example.com'}
                  placeholderTextColor="#94A3B8"
                  value={slipRecipientEmail}
                  onChangeText={setSlipRecipientEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              {/* Action Button: Send Salary Slip via Gmail */}
              <TouchableOpacity
                style={[styles.sendEmailActionBtn, { backgroundColor: '#059669' }]}
                onPress={handleSendSalarySlipEmail}
                activeOpacity={0.8}
              >
                <AppIcon name="mail" size={16} color="#FFFFFF" />
                <Text style={styles.sendEmailActionBtnText}>
                  {isHindi ? 'Gmail से वेतन पर्ची भेजें' : 'Send Salary Slip via Gmail'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Live Route Map Modal (SQL pay_geolocation_address + Leaflet Route Map) */}
      <Modal
        visible={trackingModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setTrackingModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: insets.bottom + 16, maxHeight: '94%' }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.modalTitle}>
                  {isHindi ? 'लाइव शिफ्ट रूट ट्रैकिंग' : 'Live Shift Route Tracking'}
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700', marginTop: 2 }}>
                  {selectedWorkerForTracking?.emp_name} ({selectedWorkerForTracking?.emp_code}) •{' '}
                  {isHindi ? 'यूनिट' : 'Unit'}: {selectedWorkerForTracking?.unit_code || '—'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  onPress={() => {
                    if (selectedWorkerForTracking) {
                      fetchWorkerLiveTracking(selectedWorkerForTracking, trackingDaysRange);
                    }
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: '#ECFDF5',
                    borderWidth: 1,
                    borderColor: '#A7F3D0',
                  }}
                >
                  <AppIcon name="refresh" size={12} color="#047857" />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#047857' }}>
                    {isHindi ? 'रिफ्रेश' : 'Refresh'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setTrackingModalVisible(false)}
                  style={styles.modalCloseBtn}
                >
                  <AppIcon name="close" size={16} color="#C62828" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Range Tabs: Today | Last 7 Days */}
            <View
              style={{
                flexDirection: 'row',
                backgroundColor: '#F1F5F9',
                borderRadius: 10,
                padding: 4,
                marginBottom: 10,
                gap: 6,
              }}
            >
              {([
                { days: 1 as const, label: isHindi ? 'आज' : 'Today' },
                { days: 7 as const, label: isHindi ? 'पिछले 7 दिन' : 'Last 7 Days' },
              ]).map((tab) => {
                const active = trackingDaysRange === tab.days;
                return (
                  <TouchableOpacity
                    key={tab.days}
                    onPress={() => {
                      if (trackingDaysRange === tab.days) return;
                      setTrackingDaysRange(tab.days);
                      if (selectedWorkerForTracking) {
                        fetchWorkerLiveTracking(selectedWorkerForTracking, tab.days);
                      }
                    }}
                    style={{
                      flex: 1,
                      paddingVertical: 7,
                      borderRadius: 8,
                      alignItems: 'center',
                      backgroundColor: active ? '#1D4ED8' : 'transparent',
                    }}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? '#FFFFFF' : '#475569',
                      }}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled={true}
              contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingTop: 4 }}
            >
              {loadingTracking ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                  <ActivityIndicator size="large" color="#1D4ED8" />
                  <Text style={{ marginTop: 10, fontSize: 12, color: '#64748B', fontWeight: '600' }}>
                    {isHindi
                      ? 'लाइव GPS रिकॉर्ड प्राप्त किए जा रहे हैं और पथ बनाया जा रहा है...'
                      : 'Fetching live GPS records & constructing path...'}
                  </Text>
                </View>
              ) : trackingError ? (
                <View style={{ padding: 16, backgroundColor: '#FEF2F2', borderRadius: 10, borderWidth: 1, borderColor: '#FECACA' }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#B91C1C' }}>
                    {isHindi ? 'ट्रैकिंग लोड करने में त्रुटि' : 'Error Loading Tracking'}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#7F1D1D', marginTop: 4 }}>{trackingError}</Text>
                </View>
              ) : routePoints.length === 0 ? (
                <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                  <AppIcon name="location" size={32} color="#94A3B8" />
                  <Text style={{ marginTop: 10, fontSize: 14, fontWeight: '700', color: '#334155' }}>
                    {trackingDaysRange !== 7 && todayPunchStatus === 'not_punched'
                      ? isHindi
                        ? 'आज पंच इन नहीं किया गया'
                        : 'Not Punched In Today'
                      : isHindi
                        ? 'कोई GPS रूट निर्देशांक नहीं'
                        : 'No GPS Route Coordinates'}
                  </Text>
                  <Text style={{ marginTop: 4, fontSize: 11, color: '#64748B', textAlign: 'center', paddingHorizontal: 16 }}>
                    {trackingDaysRange === 7
                      ? isHindi
                        ? 'पिछले 7 दिनों में कोई GPS निर्देशांक कैप्चर नहीं हुए।'
                        : 'No GPS coordinates were captured in the last 7 days.'
                      : todayPunchStatus === 'not_punched'
                      ? isHindi
                        ? 'कर्मचारी ने आज पंच इन नहीं किया है। पंच इन करने के बाद पंच-इन से नवीनतम स्थान तक का रूट मैप दिखाई देगा।'
                        : 'Worker has not punched in today. Route map from Punch-In to latest location will appear once they punch in.'
                      : isHindi
                        ? 'आज के लिए कोई GPS निर्देशांक कैप्चर नहीं हुए। मूवमेंट पिंग्स यहां स्वतः दिखाई देंगे।'
                        : 'No GPS coordinates were captured for today. Movement pings will plot here automatically.'}
                  </Text>
                </View>
              ) : (
                <View>
                  {/* Clean 3-Metric Bar: Start | Latest | Distance */}
                  <View style={styles.trackingMetricsRow}>
                    <View style={styles.trackingMetricCard}>
                      <Text style={styles.trackingMetricLabel}>
                        {isHindi ? 'प्रारंभ' : 'Start'}
                      </Text>
                      <Text style={styles.trackingMetricVal} numberOfLines={1} adjustsFontSizeToFit>
                        {routePoints[0]?.time || 'IN'}
                      </Text>
                    </View>
                    <View style={styles.trackingMetricCard}>
                      <Text style={styles.trackingMetricLabel}>
                        {isHindi ? 'नवीनतम' : 'Latest'}
                      </Text>
                      <Text style={styles.trackingMetricVal} numberOfLines={1} adjustsFontSizeToFit>
                        {routePoints[routePoints.length - 1]?.time ||
                          (todayPunchStatus === 'ended' ? 'OUT' : isHindi ? 'सक्रिय' : 'Active')}
                      </Text>
                    </View>
                    <View style={styles.trackingMetricCard}>
                      <Text style={styles.trackingMetricLabel}>
                        {isHindi ? 'दूरी' : 'Distance'}
                      </Text>
                      <Text style={[styles.trackingMetricVal, { color: '#1D4ED8' }]} numberOfLines={1} adjustsFontSizeToFit>
                        {routeDistanceKm} km
                      </Text>
                    </View>
                  </View>

                  {/* Interactive Leaflet Route Map */}
                  <View style={styles.trackingMapContainer}>
                    <WebViewComponent
                      originWhitelist={['*']}
                      source={{
                        html: generateRouteMapHtml(
                          routePoints,
                          trackingMeta?.mode === 'ONSITE' ? trackingMeta?.basePoint : null,
                          trackingMeta?.mode === 'ONSITE' ? trackingMeta?.baseRadius : null,
                          isHindi
                        ),
                        baseUrl: 'https://localhost',
                      }}
                      style={styles.trackingMapWebView}
                      javaScriptEnabled={true}
                      domStorageEnabled={true}
                    />
                  </View>

                  {/* Sequential Route Milestones Breakdown */}
                  <View style={styles.trackingRouteSummaryBox}>
                    <Text style={styles.trackingRoutePathTitle}>
                      {isHindi
                        ? 'क्रमिक रूट पथ (A ➔ B ➔ C ➔ अंत)'
                        : 'Sequential Route Path (A ➔ B ➔ C ➔ End)'}
                    </Text>
                    {routePoints.map((pt, idx) => (
                      <View key={pt.id || idx} style={styles.trackingMilestoneCard}>
                        <View
                          style={[
                            styles.trackingMilestoneBadge,
                            {
                              backgroundColor:
                                pt.type === 'start'
                                    ? '#10B981'
                                    : pt.type === 'end'
                                    ? '#EF4444'
                                    : '#3B82F6',
                            },
                          ]}
                        >
                          <Text style={styles.trackingMilestoneBadgeText}>{pt.label}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                              {pt.title}
                            </Text>
                            {pt.time ? (
                              <Text style={{ fontSize: 11, fontWeight: '700', color: '#2563EB', marginLeft: 8 }} numberOfLines={1}>
                                {pt.time}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }} numberOfLines={2}>
                            {pt.address}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Global Custom Alert Modal */}
      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type || 'info'}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig((prev) => ({ ...prev, visible: false }))}
      />
    </AppScreenContainer>
  );
};

