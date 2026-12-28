import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  RefreshControl,
  Image,
  Linking,
  PanResponder,
  LayoutAnimation,
  Animated,
  useWindowDimensions,
  NativeModules,
  PermissionsAndroid,
  Modal,
} from 'react-native';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import Ionicons from 'react-native-vector-icons/Ionicons';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { styles } from './UnifiedDashboardScreen.styles';

const WebViewComponent: any = WebView;
import {
  AppScreenContainer,
  AppIcon,
  CustomAlertModal,
  CustomAlertButton,
  LanguageToggle,
  DashboardTutorialOverlay,
  DashboardTutorialStep,
} from '../../components/common';
import { useTranslation } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { useTenantStore } from '../../store/tenantStore';
import { useSuperAdminStore } from '../../store/superAdminStore';
import { useNotificationStore } from '../../store/notificationStore';
import { useShiftTrackingStore } from '../../store/shiftTrackingStore';
import { useTutorialStore } from '../../store/tutorialStore';
import { useNavigation, useNavigationState } from '../../navigation/navigationContext';
import { ScreenName } from '../../navigation/types';
import { staffApi, authApi, apiClient, API_ENDPOINTS, BreakPunchItem } from '../../api';
import { checkForInAppUpdate } from '../../services/inAppUpdate.service';
import { companyAttendanceReviewCache } from '../features/superadmin/CompanyAttendanceReviewScreen';
import { companyWorkImagesReviewCache } from '../features/superadmin/CompanyWorkImagesReviewScreen';
import { documentVerifyCache } from '../features/superadmin/DocumentVerifyScreen';
import { colors, spacing } from '../../theme';
import { ms } from '../../theme/responsive';
import { HEADING_FONT } from '../../theme/brand';

// Central In-Memory Cache with TTL for fast, zero-flicker transitions & lazy loading
interface DashboardCacheRecord {
  timestamp: number;
  attendanceCount: number;
  latestPunch: any;
  salaryData: any;
  leaveCount: number;
  remainingLeaveBalance: number;
  kycStatus: string;
  pettyCashCount: number;
  deployedGuardsCount: number;
  latestSalaryMonthLabel: string;
  liveCompany: any;
  profileName: string;
  totalApis?: number;
  durationMs?: number;
  adminUnitsCount?: number;
  adminWorkersCount?: number;
  adminTodayPunchedCount?: number;
  adminTodayWorkPhotosCount?: number;
}

const DASHBOARD_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL
const dashboardMemoryCache: Record<string, DashboardCacheRecord> = {};
let cachedHolidaysList: any[] | null = null;
const cachedPolicyThresholds: Record<string, { working: number; short: number }> = {};

export function clearDashboardCache() {
  for (const key of Object.keys(dashboardMemoryCache)) {
    delete dashboardMemoryCache[key];
  }
  cachedHolidaysList = null;
  for (const key of Object.keys(cachedPolicyThresholds)) {
    delete cachedPolicyThresholds[key];
  }
}

interface FeatureCardConfig {
  id: string;
  title: string;
  getSubtitle: (data: {
    attendanceRatio: string;
    lastMonthName: string;
    remainingLeaveBalance: number;
    kycStatus: string;
    pettyCashCount: number;
    deployedGuardsCount: number;
  }) => string;
  icon: any;
  bgColor: string;
  iconColor: string;
  badgeColor: string;
  targetScreen: ScreenName;
  requiredMenus?: string[];
  isAvailable?: (hasAccess: (menu: string) => boolean, userRole: string) => boolean;
}

function parseDojDate(rawStr?: string | null): Date | null {
  if (!rawStr) return null;
  const s = String(rawStr).trim();
  if (!s || s === '—' || s === '-' || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') return null;

  if (s.includes('/') || (s.includes('-') && s.split('-')[0].length <= 2)) {
    const delimiter = s.includes('/') ? '/' : '-';
    const datePart = s.split(' ')[0].split('T')[0];
    const parts = datePart.split(delimiter);
    if (parts.length >= 3) {
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const y = parseInt(parts[2], 10);
      if (!isNaN(d) && !isNaN(m) && !isNaN(y) && y > 1900 && m >= 0 && m <= 11 && d >= 1 && d <= 31) {
        return new Date(y, m, d);
      }
    }
  }

  if (s.includes('-')) {
    const datePart = s.split(/[ T]/)[0];
    const parts = datePart.split('-');
    if (parts.length >= 3 && parts[0].length === 4) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      if (!isNaN(d) && !isNaN(m) && !isNaN(y) && y > 1900 && m >= 0 && m <= 11 && d >= 1 && d <= 31) {
        return new Date(y, m, d);
      }
    }
  }

  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

async function timedApi<T>(_name: string, fn: () => Promise<T>): Promise<T> {
  return await fn();
}

export const UnifiedDashboardScreen: React.FC = () => {
  const { currentUser, logout, hasMenuAccess } = useAuthStore();
  const { currentCompany } = useTenantStore();
  const { t, isHindi } = useTranslation();
  const workMode = useShiftTrackingStore((s) => s.workMode);
  const { navigate } = useNavigation();
  const { currentRoute } = useNavigationState();
  const insets = useSafeAreaInsets();
  const { width: winWidth, fontScale: winFontScale } = useWindowDimensions();
  // Admin overview tiles: horizontal scroll position for the custom scroll indicator
  const [overviewScroll, setOverviewScroll] = useState({ x: 0, content: 1, layout: 1 });
  const gridColCount = winWidth >= 600 ? 4 : 3;
  const gridGap = ms(10);
  const dynamicCardWidth = Math.floor((winWidth - spacing.md * 2 - gridGap * (gridColCount - 1) - 2) / gridColCount);
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const empCode = currentUser?.empCode || currentUser?.username || '';
  const initialCache = empCode ? dashboardMemoryCache[empCode] : undefined;

  // Loading & Refreshing States
  const [loading, setLoading] = useState<boolean>(!initialCache);
  const [refreshing, setRefreshing] = useState(false);

  // Live real data initialized from cache
  const [attendanceCount, setAttendanceCount] = useState<number>(
    initialCache?.attendanceCount ?? 0
  );
  const [attendanceRatio, setAttendanceRatio] = useState<string>(() => {
    const n = new Date();
    const dInM = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    return initialCache ? `${initialCache.attendanceCount}/${dInM}` : `0/${dInM}`;
  });
  const [latestPunch, setLatestPunch] = useState<any | null>(
    initialCache?.latestPunch ?? null
  );
  const [salaryData, setSalaryData] = useState<any | null>(
    initialCache?.salaryData ?? null
  );
  const [profileName, setProfileName] = useState<string>(
    initialCache?.profileName || (currentUser?.name && currentUser.name !== currentUser?.username ? currentUser.name : '')
  );
  const [remainingLeaveBalance, setRemainingLeaveBalance] = useState<number>(
    initialCache?.remainingLeaveBalance ?? 0
  );
  const [kycStatus, setKycStatus] = useState<string>(
    initialCache?.kycStatus ?? 'Not Submitted'
  );
  const [dashboardAvatarError, setDashboardAvatarError] = useState<boolean>(false);
  // Pre-warm GPS so the punch screen gets a fresh, accurate fix instantly (never prompts for permission)
  useEffect(() => {
    if (Platform.OS !== 'android' || !NativeModules.LiveLocationModule?.warmUpLocation) return;
    PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)
      .then((granted) => {
        if (granted) NativeModules.LiveLocationModule.warmUpLocation();
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    setDashboardAvatarError(false);
  }, [currentUser?.avatarUrl]);
  const [pettyCashCount, setPettyCashCount] = useState<number>(
    initialCache?.pettyCashCount ?? 0
  );
  const [deployedGuardsCount, setDeployedGuardsCount] = useState<number>(
    initialCache?.deployedGuardsCount ?? 0
  );
  // Company Admin Live Counts
  const [adminUnitsCount, setAdminUnitsCount] = useState<number>(
    initialCache?.adminUnitsCount ?? 0
  );
  const [adminWorkersCount, setAdminWorkersCount] = useState<number>(
    initialCache?.adminWorkersCount ?? 0
  );
  const [adminTodayPunchedCount, setAdminTodayPunchedCount] = useState<number | null>(
    companyAttendanceReviewCache.records.length > 0
      ? companyAttendanceReviewCache.records.length
      : typeof initialCache?.adminTodayPunchedCount === 'number'
      ? initialCache.adminTodayPunchedCount
      : null
  );
  const [adminTodayWorkPhotosCount, setAdminTodayWorkPhotosCount] = useState<number | null>(
    companyWorkImagesReviewCache.records.length > 0
      ? companyWorkImagesReviewCache.records.length
      : typeof initialCache?.adminTodayWorkPhotosCount === 'number'
      ? initialCache.adminTodayWorkPhotosCount
      : null
  );
  const [latestSalaryMonthLabel, setLatestSalaryMonthLabel] = useState<string>(
    initialCache?.latestSalaryMonthLabel ?? ''
  );
  // Real live company details from MySQL master_company (NO hardcoded dummy data)
  const [liveCompany, setLiveCompany] = useState<{
    name: string;
    code: string;
    location: string;
    city: string;
    state?: string;
    panNo?: string;
    pfNo?: string;
    pin?: string;
    phone?: string;
    unitName?: string;
    unitCode?: string;
    unitCity?: string;
    unitState?: string;
  } | null>(initialCache?.liveCompany ?? null);

  // Custom Global Modal Alert State
  const [logoutModalVisible, setLogoutModalVisible] = useState<boolean>(false);
  const [policyInfoModalVisible, setPolicyInfoModalVisible] = useState<boolean>(false);
  const { unreadCount, syncNotifications } = useNotificationStore();

  // First-time Employee Dashboard Tutorial
  const {
    hydratedForEmp,
    dashboardDone,
    hydrateForEmployee,
    markDashboardDone,
    skipAllTutorials,
  } = useTutorialStore();
  const [showDashboardTutorial, setShowDashboardTutorial] = useState<boolean>(false);
  const profileHeaderRef = useRef<any>(null);
  const headerActionsRef = useRef<any>(null);
  const punchDialRef = useRef<any>(null);
  const timeStatsRef = useRef<any>(null);
  const monthlyAttendanceIconRef = useRef<any>(null);
  const bottomBarRef = useRef<any>(null);
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    title: string;
    message?: string;
    type?: 'info' | 'warning' | 'success' | 'danger';
    buttons?: CustomAlertButton[];
    icon?: string;
  }>({
    visible: false,
    title: '',
  });

  const brandColor = '#C62828';
  const userRole = String(currentUser?.role || '').toUpperCase();
  const isCompanyAdmin =
    userRole === 'COMPANY_ADMIN' ||
    String(currentUser?.backendRole || '').toLowerCase().includes('company admin');
  const isSuperAdmin =
    userRole === 'SUPER_ADMIN' ||
    String(currentUser?.role || '').toUpperCase() === 'SUPER_ADMIN';

  // Live Total Working Hours Count Timer
  const [workingHoursTimer, setWorkingHoursTimer] = useState<string>('0h 00m');

  // Break Punch State
  const [breakStatus, setBreakStatus] = useState<{
    isOnBreak: boolean;
    currentBreakNo: number | null;
    currentBreakStart: string | null;
    breakStarts: BreakPunchItem[];
    breakEnds: BreakPunchItem[];
  }>({
    isOnBreak: false,
    currentBreakNo: null,
    currentBreakStart: null,
    breakStarts: [],
    breakEnds: [],
  });
  const [breakLoading, setBreakLoading] = useState<boolean>(false);
  const [activeDial, setActiveDial] = useState<'punch' | 'break'>('punch');
  const activeDialRef = useRef<'punch' | 'break'>('punch');
  const dialProgress = useRef(new Animated.Value(0)).current;

  // Button Swipe State
  const [activeButton, setActiveButton] = useState<'break' | 'shift'>('break');
  const activeButtonRef = useRef<'break' | 'shift'>('break');
  const buttonProgress = useRef(new Animated.Value(0)).current;

  const switchDial = (target: 'punch' | 'break') => {
    activeDialRef.current = target;
    setActiveDial(target);
    Animated.spring(dialProgress, {
      toValue: target === 'break' ? 1 : 0,
      useNativeDriver: true,
      tension: 32,
      friction: 10,
    }).start();
  };

  const dialPanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onPanResponderMove: (_, gs) => {
        const base = activeDialRef.current === 'break' ? 1 : 0;
        const next = Math.max(0, Math.min(1, base + -gs.dx / 130));
        dialProgress.setValue(next);
        const liveTarget: 'punch' | 'break' = next >= 0.5 ? 'break' : 'punch';
        if (liveTarget !== activeDialRef.current) {
          activeDialRef.current = liveTarget;
          setActiveDial(liveTarget);
        }
      },
      onPanResponderRelease: (_, gs) => {
        const current = activeDialRef.current;
        let target: 'punch' | 'break' = current;
        if (gs.dx < -35 || gs.vx < -0.3) {
          target = 'break';
        } else if (gs.dx > 35 || gs.vx > 0.3) {
          target = 'punch';
        }
        switchDial(target);
      },
      onPanResponderTerminate: () => {
        switchDial(activeDialRef.current);
      },
    })
  ).current;

  const switchButton = (target: 'break' | 'shift') => {
    activeButtonRef.current = target;
    setActiveButton(target);
    Animated.spring(buttonProgress, {
      toValue: target === 'shift' ? 1 : 0,
      useNativeDriver: true,
      tension: 70,
      friction: 9,
    }).start();
  };

  const buttonPanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 8 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
      onPanResponderMove: (_, gs) => {
        const base = activeButtonRef.current === 'shift' ? 1 : 0;
        const next = Math.max(0, Math.min(1, base + -gs.dx / 130));
        buttonProgress.setValue(next);
      },
      onPanResponderRelease: (_, gs) => {
        const current = activeButtonRef.current;
        let target: 'break' | 'shift' = current;
        if (gs.dx < -35 || gs.vx < -0.3) {
          target = 'shift';
        } else if (gs.dx > 35 || gs.vx > 0.3) {
          target = 'break';
        }
        switchButton(target);
      },
      onPanResponderTerminate: () => {
        switchButton(activeButtonRef.current);
      },
    })
  ).current;
  const [breakElapsedTimer, setBreakElapsedTimer] = useState<string>('00:00:00');

  /**
   * Evaluate if a punch belongs to the currently active shift cycle:
   * - Today's punch (Day or Night)
   * - Or an ongoing Night Shift from yesterday that crosses midnight
   */
  const evaluateCurrentShiftPunch = (logsList: any[], now: Date = new Date()): any | null => {
    if (!Array.isArray(logsList) || logsList.length === 0) return null;

    const curY = now.getFullYear();
    const curM = now.getMonth();
    const curD = now.getDate();
    const todayDash = `${curY}-${String(curM + 1).padStart(2, '0')}-${String(curD).padStart(2, '0')}`;
    const todaySlash = `${String(curD).padStart(2, '0')}/${String(curM + 1).padStart(2, '0')}/${curY}`;

    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yestDash = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    const yestSlash = `${String(yesterday.getDate()).padStart(2, '0')}/${String(yesterday.getMonth() + 1).padStart(2, '0')}/${yesterday.getFullYear()}`;

    // Helper to extract log date string from all backend column naming variants
    const getLogDateStr = (log: any) =>
      String(
        log.date_time ||
        log.Date_Time ||
        log.camera_intime ||
        log.Camera_intime ||
        log.attendances_intime ||
        log.Attendances_intime ||
        log.in_time ||
        log.punch_date ||
        log.date ||
        ''
      ).trim();

    // 1. Prioritize a punch logged on TODAY
    const todayPunch = logsList.find((log: any) => {
      const pDate = getLogDateStr(log);
      return pDate.startsWith(todayDash) || pDate.startsWith(todaySlash);
    });

    if (todayPunch) return todayPunch;

    // 2. Check for an active night shift from yesterday
    const yestPunch = logsList.find((log: any) => {
      const pDate = getLogDateStr(log);
      return pDate.startsWith(yestDash) || pDate.startsWith(yestSlash);
    });

    if (yestPunch) {
      const inStr = String(yestPunch.camera_intime || yestPunch.attendances_intime || yestPunch.in_time || '');
      const outStr = String(yestPunch.camera_outtime || yestPunch.attendances_outtime || yestPunch.out_time || '');
      if (inStr && (!outStr || outStr === '--:--')) {
        try {
          const inDate = new Date(inStr.replace(' ', 'T'));
          const diffMs = now.getTime() - inDate.getTime();
          const diffHours = diffMs / (1000 * 60 * 60);
          if (diffHours >= 0 && diffHours < 12 && inDate.getHours() >= 17) {
            return yestPunch;
          }
        } catch {}
      }
    }

    return null;
  };

  /**
   * Fetch Live Break Status from /api/attendance/break-punch/
   */
  const fetchLiveBreakStatus = async () => {
    if (!empCode) return null;
    try {
      const targetCompCode = String(currentUser?.companyId || (currentUser as any)?.scope?.comp_code || '').trim();
      const bRes = await timedApi('Break Status (GET /api/attendance/break-punch/)', () =>
        staffApi.getBreakStatus(empCode, targetCompCode)
      );
      if (bRes.success && bRes.data && bRes.data.status === 'ok') {
        const bd = bRes.data;
        const isBreakActive =
          bd.is_on_break === true ||
          (bd.is_on_break as any) === 1 ||
          String(bd.is_on_break).trim().toLowerCase() === 'true' ||
          String(bd.is_on_break).trim() === '1';

        const rawStart =
          bd.current_break_start ||
          (bd.break_start && bd.break_start.length > 0
            ? bd.break_start[bd.break_start.length - 1]?.start_time
            : null);

        const newStatus = {
          isOnBreak: isBreakActive,
          currentBreakNo: bd.current_break_no ?? (bd.break_start ? bd.break_start.length : null),
          currentBreakStart: rawStart ?? null,
          breakStarts: bd.break_start || [],
          breakEnds: bd.break_end || [],
        };
        setBreakStatus(newStatus);
        return newStatus;
      }
    } catch (bErr) {
      console.warn('[Dashboard] Failed to fetch break status:', bErr);
    }
    return null;
  };

  /**
   * Fetch Live Data from Real MySQL Backend APIs (Cached & Lazy-loaded)
   */
  const fetchDashboardData = async (isForce: boolean = false) => {
    if (!empCode) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const fetchStartTime = Date.now();
    const isSupervisor = userRole.includes('SUPERVISOR') || Boolean(hasMenuAccess && hasMenuAccess('GUARD_DEPLOYMENT'));

    try {
      syncNotifications(currentUser);

      // Check In-Memory Cache (Instant zero-flicker render)
      const cached = dashboardMemoryCache[empCode];
      if (cached) {
        // Sync with freshest review screen caches if user navigated back
        if (companyAttendanceReviewCache.records.length > 0) {
          cached.adminTodayPunchedCount = companyAttendanceReviewCache.records.length;
        }
        if (companyWorkImagesReviewCache.records.length > 0) {
          cached.adminTodayWorkPhotosCount = companyWorkImagesReviewCache.records.length;
        }

        setAttendanceCount(cached.attendanceCount);
        const now = new Date();
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        setAttendanceRatio(`${cached.attendanceCount}/${daysInMonth}`);
        if (cached.latestPunch) setLatestPunch(cached.latestPunch);
        if (cached.salaryData) setSalaryData(cached.salaryData);
        setRemainingLeaveBalance(cached.remainingLeaveBalance);
        setKycStatus(cached.kycStatus);
        setPettyCashCount(cached.pettyCashCount);
        setDeployedGuardsCount(cached.deployedGuardsCount);
        if (cached.latestSalaryMonthLabel) setLatestSalaryMonthLabel(cached.latestSalaryMonthLabel);
        if (cached.liveCompany) setLiveCompany(cached.liveCompany);
        if (cached.profileName) setProfileName(cached.profileName);
        if (typeof cached.adminUnitsCount === 'number') setAdminUnitsCount(cached.adminUnitsCount);
        if (typeof cached.adminWorkersCount === 'number') setAdminWorkersCount(cached.adminWorkersCount);
        if (typeof cached.adminTodayPunchedCount === 'number') setAdminTodayPunchedCount(cached.adminTodayPunchedCount);
        if (typeof cached.adminTodayWorkPhotosCount === 'number') setAdminTodayWorkPhotosCount(cached.adminTodayWorkPhotosCount);

        // Instant Cache Hit: Populate states immediately (0ms) so user sees no loading screen
        setLoading(false);
        setRefreshing(false);
        // Continue silently in background to revalidate live punches & today's shift time without showing full-screen spinner
      }

      const rawUnit = currentUser?.branchOrUnit || (currentUser as any)?.scope?.unit_name || '';
      const rawUnitCode = (currentUser as any)?.scope?.unit_code || (currentUser as any)?.unitCode || '';
      const unitCode = rawUnitCode || rawUnit || '';
      const targetCompCode = String(currentUser?.companyId || (currentUser as any)?.scope?.comp_code || '').trim();

      const parseCompanyFromList = (rawList: any[]) => {
        if (!Array.isArray(rawList) || rawList.length === 0 || !targetCompCode) return null;
        // Strictly match by comp_code - NEVER fall back to a random company from rawList[0]
        const matched = rawList.find(
          (c: any) =>
            String(c.comp_code || '').trim().toUpperCase() === targetCompCode.toUpperCase()
        );

        if (matched) {
          const cName = matched.company_name || matched.company_short_name || matched.comp_name || '';
          const cLoc = [matched.address1, matched.address2].filter(Boolean).join(', ') || matched.address || '';
          const cCity = matched.city || '';
          const cState = matched.state || '';
          const cCode = matched.comp_code || targetCompCode;
          const cPan = matched.company_pan_no || '';
          const cPf = matched.pf_reg_no || '';
          const cPin = matched.pin || matched.pincode || '';
          const cPhone = matched.company_contact_no || matched.phone || '';
          return {
            name: cName,
            code: cCode,
            location: cLoc,
            city: cCity,
            state: cState,
            panNo: cPan,
            pfNo: cPf,
            pin: cPin,
            phone: cPhone,
          };
        }
        return null;
      };

      // Populate live company & unit details from currentUser.scope, currentUser.companyName, or tenant store immediately
      const scope = (currentUser as any)?.scope;
      const resolvedScopeCompName =
        scope?.comp_name ||
        scope?.company_name ||
        (currentUser as any)?.companyName ||
        currentCompany?.name ||
        '';

      if (scope || resolvedScopeCompName) {
        setLiveCompany((prev) => ({
          name: resolvedScopeCompName || prev?.name || '',
          code: scope?.comp_code || currentUser?.companyId || prev?.code || targetCompCode,
          location: scope?.location || prev?.location || '',
          city: scope?.city || prev?.city || '',
          state: scope?.state || scope?.region || prev?.state || '',
          panNo: scope?.pan_no || prev?.panNo,
          pfNo: scope?.pf_no || prev?.pfNo,
          pin: scope?.pin || prev?.pin || '',
          phone: scope?.phone || prev?.phone || '',
          unitName: scope?.unit_name || currentUser?.branchOrUnit || prev?.unitName || '',
          unitCode: scope?.unit_code || prev?.unitCode || rawUnitCode || '',
          unitCity: scope?.city || prev?.unitCity || '',
          unitState: scope?.state || scope?.region || prev?.unitState || '',
        }));
      }

      // If Company Admin, fetch company's live total units, total workers, and real company details!
      if (isCompanyAdmin) {
        useSuperAdminStore.getState().fetchLiveCompanies().catch(() => {});
        const compUrl = targetCompCode
          ? `${API_ENDPOINTS.COMPANIES}?search=${encodeURIComponent(targetCompCode)}`
          : `${API_ENDPOINTS.COMPANIES}?page=1&page_size=50`;

        // Also pre-fetch today's punch logs and work photos for instant 0ms Company Review loading & live counts
        const today = new Date();
        const dStr = String(today.getDate()).padStart(2, '0');
        const mStr = String(today.getMonth() + 1).padStart(2, '0');
        const yStr = String(today.getFullYear());
        const dateFormatted = `${dStr}/${mStr}/${yStr}`;
        const dateIso = `${yStr}-${mStr}-${dStr}`;
        const attLogsUrl = `/api/attendance/android-logs-portal/attendance-logs/?from_date=${dateFormatted}&to_date=${dateFormatted}&state_name=ALL&unit_code=ALL&client_code=ALL`;
        const workImagesUrl = `/api/attendance/android-logs-portal/work-images/?from_date=${dateFormatted}&to_date=${dateFormatted}&state_name=ALL&unit_code=ALL&client_code=ALL`;

        const [uRes, eRes, compRes, attRes, workRes, hrWorkRes] = await Promise.allSettled([
          timedApi('Units Count (GET /api/masters/units/)', () => apiClient.get<any>(`${API_ENDPOINTS.UNITS}?page=1&page_size=1`)),
          timedApi('Workers Count (GET /api/hr/employees/)', () => apiClient.get<any>(`${API_ENDPOINTS.EMPLOYEES}?page=1&page_size=1`)),
          timedApi('Company Details (GET /api/masters/companies/)', () => apiClient.get<any>(compUrl)),
          timedApi('Today Attendance Pre-fetch (GET .../attendance-logs/)', () => apiClient.get<any>(attLogsUrl)),
          timedApi('Today Portal Work Photos (GET .../work-images/)', () => apiClient.get<any>(workImagesUrl)),
          timedApi('Today HR Working Images (GET /api/hr/working-images/)', () => apiClient.get<any>(API_ENDPOINTS.WORKING_IMAGES)),
        ]);

        let uTotal = 0;
        let eTotal = 0;
        let compObj: any = null;

        if (uRes.status === 'fulfilled' && uRes.value.success && uRes.value.data) {
          const ud = uRes.value.data;
          uTotal = typeof ud.count === 'number' ? ud.count : Array.isArray(ud) ? ud.length : Array.isArray(ud.results) ? ud.results.length : 0;
          setAdminUnitsCount(uTotal);
        }

        if (eRes.status === 'fulfilled' && eRes.value.success && eRes.value.data) {
          const ed = eRes.value.data;
          eTotal = typeof ed.count === 'number' ? ed.count : Array.isArray(ed) ? ed.length : Array.isArray(ed.results) ? ed.results.length : 0;
          setAdminWorkersCount(eTotal);
        }

        if (compRes.status === 'fulfilled' && compRes.value.success && compRes.value.data) {
          const cData = compRes.value.data;
          const list = Array.isArray(cData.results) ? cData.results : Array.isArray(cData) ? cData : [];
          compObj = parseCompanyFromList(list);
          if (compObj) setLiveCompany(compObj);
        }

        let todayPunched = 0;
        if (attRes.status === 'fulfilled' && attRes.value.success && attRes.value.data) {
          const aData = attRes.value.data;
          const list: any[] = Array.isArray(aData) ? aData : aData.results || [];
          companyAttendanceReviewCache.dateFormatted = dateFormatted;
          companyAttendanceReviewCache.records = list;
          companyAttendanceReviewCache.timestamp = Date.now();
          todayPunched = list.length;
          setAdminTodayPunchedCount(todayPunched);
        }

        let todayWorkPhotos = 0;
        const mergedWorkList: any[] = [];
        const seenWorkImages = new Set<string>();

        // 1. Android logs portal work-images
        let portalCount = 0;
        if (workRes.status === 'fulfilled' && workRes.value.success && workRes.value.data) {
          const wData = workRes.value.data;
          const wList: any[] = Array.isArray(wData) ? wData : wData.results || [];
          portalCount = wList.length;
          wList.forEach((r: any, idx: number) => {
            const rawImg = r.image_name || '';
            const key = rawImg || `portal-${idx}`;
            if (!seenWorkImages.has(key)) {
              seenWorkImages.add(key);
              mergedWorkList.push({
                id: r.id || `pre-portal-${idx}`,
                emp_code: r.emp_code || r.EMP_CODE || '',
                EMP_NAME: r.EMP_NAME || r.emp_name || 'Staff Member',
                unit_name: r.unit_name || r.unit_code || 'Site Unit',
                category_name: r.category_name || r.image_type || '',
                image_name: rawImg,
                image_url: r.image_url,
                datecurrent: r.datecurrent,
              });
            }
          });
        }

        // 2. HR Working Images (/api/hr/working-images/)
        let hrCount = 0;
        if (hrWorkRes.status === 'fulfilled' && hrWorkRes.value.success && hrWorkRes.value.data) {
          const hrData = hrWorkRes.value.data;
          const hrList: any[] = Array.isArray(hrData) ? hrData : hrData.results || [];
          hrList.forEach((wr: any, idx: number) => {
            const dtRaw = wr.datecurrent || '';
            if (dtRaw.includes(dateFormatted) || dtRaw.includes(dateIso)) {
              hrCount++;
              const rawImg = wr.image_name || '';
              const key = rawImg || `hr-${idx}`;
              if (!seenWorkImages.has(key)) {
                seenWorkImages.add(key);
                mergedWorkList.push({
                  id: wr.id || `pre-hr-${idx}`,
                  emp_code: wr.emp_code || wr.EMP_CODE || '',
                  EMP_NAME: wr.emp_name || wr.EMP_NAME || 'Staff Member',
                  unit_name: wr.unit_name || wr.unit_code || 'Site Unit',
                  category_name: wr.category_name || wr.image_type || '',
                  image_name: rawImg,
                  image_url: wr.image_url,
                  datecurrent: wr.datecurrent,
                });
              }
            }
          });
        }

        todayWorkPhotos = mergedWorkList.length;
        companyWorkImagesReviewCache.dateFormatted = dateFormatted;
        companyWorkImagesReviewCache.records = mergedWorkList;
        companyWorkImagesReviewCache.timestamp = Date.now();
        setAdminTodayWorkPhotosCount(todayWorkPhotos);

        // Save into dashboard memory cache with full telemetry
        dashboardMemoryCache[empCode] = {
          timestamp: Date.now(),
          attendanceCount: 0,
          latestPunch: null,
          salaryData: null,
          leaveCount: 0,
          remainingLeaveBalance: 0,
          kycStatus: 'Verified',
          pettyCashCount: 0,
          deployedGuardsCount: 0,
          latestSalaryMonthLabel: '',
          liveCompany: compObj || liveCompany,
          profileName: currentUser?.name || 'Admin',
          adminUnitsCount: uTotal,
          adminWorkersCount: eTotal,
          adminTodayPunchedCount: todayPunched,
          adminTodayWorkPhotosCount: todayWorkPhotos,
        };

        const durationMs = Date.now() - fetchStartTime;
        setLoading(false);
        setRefreshing(false);
        return;
      }

      // If company name is STILL not resolved and we have a company code, fetch company details from backend
      if (!resolvedScopeCompName && !liveCompany?.name && targetCompCode) {
        try {
          // Use authenticated /api/masters/company-logo/ (accessible to all active users without 403)
          const logoRes = await timedApi('Company Logo (GET /api/masters/company-logo/)', () =>
            apiClient.get<any>('/api/masters/company-logo/')
          );
          if (logoRes.success && logoRes.data?.company_name) {
            setLiveCompany((prev) => ({
              location: prev?.location || '',
              city: prev?.city || '',
              ...prev,
              name: logoRes.data.company_name,
              code: logoRes.data.comp_code || targetCompCode,
            }));
          } else if (currentCompany?.name) {
            setLiveCompany((prev) => ({
              location: prev?.location || '',
              city: prev?.city || '',
              ...prev,
              name: prev?.name || currentCompany.name,
              code: prev?.code || targetCompCode,
            }));
          }
        } catch {
          if (currentCompany?.name) {
            setLiveCompany((prev) => ({
              location: prev?.location || '',
              city: prev?.city || '',
              ...prev,
              name: prev?.name || currentCompany.name,
              code: prev?.code || targetCompCode,
            }));
          }
        }
      }

      const canViewWorkProof = Boolean(
        hasMenuAccess &&
        (hasMenuAccess('Branchwise image upload') || hasMenuAccess('Working Images Upload'))
      );

      // Progressive 2-Stage Loading:
      // Stage 1: Critical Attendance, Punches & Approved Leaves (unblocks main UI in ~250ms)
      // Stage 2: Secondary Cards (Salary Slips, KYC Documents, Petty Cash, Guards, Work Proof)
      const stage1Promise = Promise.allSettled([
        timedApi('Punch Logs (GET /api/attendance/android-logs/)', () => staffApi.getLivePunchLogs(empCode)),
        timedApi('Leave Applications (GET /api/leaves/applications/)', () => staffApi.getLeaveApplications()),
      ]);
      const secondaryPromise = Promise.allSettled([
        timedApi('Salary Slips (GET /api/payroll/mobile-salary-slip/months/)', () => staffApi.getMobileSalarySlipMonths()),
        timedApi('Documents & KYC (GET /api/hr/android-documents/)', () => staffApi.getDocumentsStatus(empCode)),
        isSupervisor
          ? timedApi('Petty Cash (GET /api/petty-cash/requests/)', () => staffApi.getPettyCashRequests())
          : Promise.resolve({ success: true, data: [] } as any),
        isSupervisor
          ? timedApi('Deployed Guards (GET /api/hr/employees/)', () => apiClient.get<any>(`${API_ENDPOINTS.EMPLOYEES}?unit_code=${encodeURIComponent(unitCode)}&active=1`))
          : Promise.resolve({ success: true, data: [] } as any),
        canViewWorkProof
          ? timedApi('Staff Work Proof (GET /api/hr/working-images/)', () => apiClient.get<any>(`${API_ENDPOINTS.WORKING_IMAGES}${unitCode ? `?unit_code=${encodeURIComponent(unitCode)}` : ''}`))
          : Promise.resolve({ success: true, data: [] } as any),
      ]);

      const [attRes, leaveRes] = await stage1Promise;

      let newAttCount = attendanceCount;
      let newLatestPunch = latestPunch;
      let newSalary = salaryData;
      let newLeaveBal = remainingLeaveBalance;
      let newKyc = kycStatus;
      let newPettyCount = pettyCashCount;
      let newGuardsCount = deployedGuardsCount;
      let liveJoiningDate: string = currentUser?.joiningDate || '';

      // 0. Process Profile User Details from MySQL GetUserDetails only if not yet loaded
      if (!profileName || !currentUser?.joiningDate) {
        try {
          const uDetailsRes = await timedApi(
            `User Details (GET /api/mobile/GetUserDetails/?userName=${encodeURIComponent(currentUser?.username || empCode)})`,
            () => apiClient.get<any>(
              `/api/mobile/GetUserDetails/?userName=${encodeURIComponent(currentUser?.username || empCode)}`
            )
          );
          if (uDetailsRes.success && uDetailsRes.data) {
            const rawList = uDetailsRes.data;
            const item = Array.isArray(rawList) ? rawList[0] : rawList;
            if (item?.EMP_NAME && item.EMP_NAME.trim()) {
              const resolvedName = item.EMP_NAME.trim();
              setProfileName(resolvedName);
              if (!isCompanyAdmin && currentUser && currentUser.name !== resolvedName) {
                useAuthStore.getState().updateCurrentUser({ name: resolvedName });
              }
            }
            if (item?.JOINING_DATE) {
              liveJoiningDate = item.JOINING_DATE;
              if (currentUser && currentUser.joiningDate !== item.JOINING_DATE) {
                useAuthStore.getState().updateCurrentUser({ joiningDate: item.JOINING_DATE });
              }
            }
            if (item?.DEPT_CODE && /\.(jpg|jpeg|png|webp|gif)$/i.test(String(item.DEPT_CODE).trim())) {
              const pStr = String(item.DEPT_CODE).trim();
              const rawUri = pStr.startsWith('http') ? pStr : `/media/documents/${pStr.replace(/^\/+/, '')}`;
              const src = apiClient.getImageSource(rawUri);
              const currentUrl = currentUser?.avatarUrl || '';
              if (src?.uri && currentUser && currentUrl.split('?')[0] !== src.uri) {
                useAuthStore.getState().updateCurrentUser({ avatarUrl: src.uri });
              }
            } else if (currentUser) {
              // Modern Web Portal photo fallback (/api/hr/employee-documents/) — always pick newest
              staffApi.getEmployeeDocuments(currentUser.username || empCode).then((mDocRes) => {
                let rawP = '';
                if (mDocRes.success && mDocRes.data) {
                  const mList = Array.isArray(mDocRes.data.results) ? mDocRes.data.results : (Array.isArray(mDocRes.data) ? mDocRes.data : []);
                  const sortedM = [...mList].sort((a: any, b: any) => Number(b.id || 0) - Number(a.id || 0));
                  const photoItem = sortedM.find((d: any) => {
                    const key = String(d.document_type || d.image_name || '').toLowerCase();
                    return (key.includes('photo') || key.includes('passport')) && (d.file || d.file_url || d.image_path || d.image_url);
                  });
                  if (photoItem) {
                    rawP = photoItem.file || photoItem.file_url || photoItem.image_path || photoItem.image_url;
                  }
                }
                if (!rawP) {
                  const compCode = (currentUser as any)?.scope?.comp_code || currentUser?.companyId || '';
                  if (compCode && empCode) {
                    rawP = `/media/employee_documents/${compCode}/${empCode}/photo.jpg`;
                  }
                }
                if (rawP) {
                  const sep = rawP.includes('?') ? '&' : '?';
                  const bustedP = `${rawP}${sep}v=${Date.now()}`;
                  const src = apiClient.getImageSource(bustedP);
                  console.log('[Dashboard][Avatar] rawP ->', rawP, '| uri ->', src?.uri);
                  if (src?.uri) {
                    useAuthStore.getState().updateCurrentUser({ avatarUrl: src.uri });
                  }
                }
              }).catch(() => {});
            }

            // Fallback: If GetUserDetails didn't return employee name, fetch from attendance logs
            if (!profileName) {
              try {
                const logRes = await timedApi(
                  `Profile Name Fallback (GET /api/attendance/android-logs/?emp_code=${encodeURIComponent(currentUser?.username || empCode)})`,
                  () => apiClient.get<any>(
                    `/api/attendance/android-logs/?emp_code=${encodeURIComponent(currentUser?.username || empCode)}`
                  )
                );
                if (logRes.success && logRes.data) {
                  const lList = Array.isArray(logRes.data) ? logRes.data : (logRes.data as any).results || [];
                  const lMatch = lList.find((l: any) => String(l.emp_code).toLowerCase() === String(currentUser?.username || empCode).toLowerCase()) || lList[0];
                  if (lMatch?.emp_name && lMatch.emp_name.trim()) {
                    const resolvedLogName = lMatch.emp_name.trim();
                    setProfileName(resolvedLogName);
                    if (!isCompanyAdmin && currentUser && currentUser.name !== resolvedLogName) {
                      useAuthStore.getState().updateCurrentUser({ name: resolvedLogName });
                    }
                  }
                }
              } catch {}
            }

            if (item?.COMP_NAME && item.COMP_NAME.trim()) {
              setLiveCompany((prev) => ({
                name: item.COMP_NAME.trim(),
                code: prev?.code || item.COMP_CODE || targetCompCode,
                location: prev?.location || '',
                city: prev?.city || '',
                state: prev?.state,
                panNo: prev?.panNo,
                pfNo: prev?.pfNo,
                unitName: prev?.unitName || item.UNIT_NAME || '',
                unitCode: prev?.unitCode || item.UNIT_CODE || unitCode,
                unitCity: prev?.unitCity || '',
                unitState: prev?.unitState || '',
              }));
            }
          }
        } catch {}
      }

      // 1. Process Attendance
      if (attRes.status === 'fulfilled' && attRes.value.success && attRes.value.data) {
        const logs = (attRes.value.data as any).results || attRes.value.data;
        if (Array.isArray(logs)) {
          const now = new Date();
          const currentMonth = now.getMonth();
          const currentYear = now.getFullYear();
          const todayDate = now.getDate();
          const todayDateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(todayDate).padStart(2, '0')}`;
          const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

          // Group punch logs by dateKey (same canonical structure as MonthlyCalendarScreen)
          const dayPunches: Record<string, { inTimes: string[]; outTimes: string[] }> = {};

          logs.forEach((log: any) => {
            const rawDate =
              log.date_time ||
              log.Date_Time ||
              log.camera_intime ||
              log.Camera_intime ||
              log.attendances_intime ||
              log.Attendances_intime ||
              log.punch_date ||
              log.in_time ||
              '';

            if (!rawDate) return;

            let logYear = -1;
            let logMonth = -1;
            let dateKey = '';

            const strVal = String(rawDate).trim();
            if (strVal.includes('/')) {
              const parts = strVal.split(' ')[0].split('/');
              if (parts.length >= 3) {
                if (parts[2].length === 4) {
                  logYear = parseInt(parts[2], 10);
                  logMonth = parseInt(parts[1], 10) - 1;
                  dateKey = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
                } else if (parts[0].length === 4) {
                  logYear = parseInt(parts[0], 10);
                  logMonth = parseInt(parts[1], 10) - 1;
                  dateKey = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
                }
              }
            } else {
              const datePart = strVal.split(/[ T]/)[0];
              const parts = datePart.split('-');
              if (parts.length >= 3 && parts[0].length === 4) {
                logYear = parseInt(parts[0], 10);
                logMonth = parseInt(parts[1], 10) - 1;
                dateKey = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
              } else {
                const logDate = new Date(strVal.replace(' ', 'T'));
                if (!isNaN(logDate.getTime())) {
                  logYear = logDate.getFullYear();
                  logMonth = logDate.getMonth();
                  const d = String(logDate.getDate()).padStart(2, '0');
                  const m = String(logMonth + 1).padStart(2, '0');
                  dateKey = `${logYear}-${m}-${d}`;
                }
              }
            }

            if (logMonth === currentMonth && logYear === currentYear && dateKey) {
              if (!dayPunches[dateKey]) {
                dayPunches[dateKey] = { inTimes: [], outTimes: [] };
              }
              const inStr = String(log.camera_intime || log.Camera_intime || log.attendances_intime || log.in_time || '');
              const outStr = String(log.camera_outtime || log.Camera_outtime || log.attendances_outtime || log.out_time || '');
              if (inStr && inStr !== '--:--') dayPunches[dateKey].inTimes.push(inStr);
              if (outStr && outStr !== '--:--') dayPunches[dateKey].outTimes.push(outStr);
            }
          });

          // Fetch company attendance policy threshold (or default to 8.0h full / 4.0h half)
          let workingThreshold = 8.0;
          let shortThreshold = 4.0;
          if (cachedPolicyThresholds[empCode]) {
            workingThreshold = cachedPolicyThresholds[empCode].working;
            shortThreshold = cachedPolicyThresholds[empCode].short;
          } else {
            try {
              const pRes = await timedApi(
                `Policy Thresholds (GET /api/attendance/android-logs/policy-thresholds/?emp_code=${empCode})`,
                () => staffApi.getPolicyThresholds(empCode)
              );
              if (pRes.success && pRes.data) {
                const pData = pRes.data as any;
                workingThreshold = Number(pData.working_hours) || 8.0;
                shortThreshold = Number(pData.short_hours) || 4.0;
                cachedPolicyThresholds[empCode] = { working: workingThreshold, short: shortThreshold };
              }
            } catch {}
          }

          const activeDoj = liveJoiningDate || currentUser?.joiningDate || '';
          const dojDate = parseDojDate(activeDoj);
          const dojMidnight = dojDate ? new Date(dojDate.getFullYear(), dojDate.getMonth(), dojDate.getDate(), 0, 0, 0).getTime() : null;

          const punchedDates = new Set<string>();
          let totalPresentCredits = 0;

          Object.entries(dayPunches).forEach(([dateStr, group]) => {
            if (dojMidnight) {
              const pD = new Date(dateStr + 'T00:00:00').getTime();
              if (!isNaN(pD) && pD < dojMidnight) return;
            }
            punchedDates.add(dateStr);
            const isLogToday = dateStr === todayDateStr;

            if (group.inTimes.length > 0 && group.outTimes.length > 0) {
              const sortedIn = [...group.inTimes].sort();
              const sortedOut = [...group.outTimes].sort();
              try {
                const inT = new Date(sortedIn[0].replace(' ', 'T')).getTime();
                const outT = new Date(sortedOut[sortedOut.length - 1].replace(' ', 'T')).getTime();
                const diffH = (outT - inT) / (1000 * 60 * 60);
                if (diffH >= workingThreshold) {
                  totalPresentCredits += 1.0;
                } else if (diffH >= shortThreshold) {
                  totalPresentCredits += 0.5;
                }
              } catch {
                totalPresentCredits += 1.0;
              }
            } else if (group.inTimes.length > 0) {
              // Same logic as MonthlyCalendarScreen: Today ongoing punch is Present (1.0), past punch missing OUT is Half Day (0.5)
              if (isLogToday) {
                totalPresentCredits += 1.0;
              } else {
                totalPresentCredits += 0.5;
              }
            }
          });

          // Fetch SQL Holidays & Leave records to compute Total Payable Present Days
          // (Present + Half Day float + Weekly Off + Paid Holidays + Paid Leaves)
          let totalPayableDays = totalPresentCredits;

          // 1. Add elapsed Sundays (Weekly Off) up to today that were not already punched as overtime
          for (let d = 1; d <= todayDate; d++) {
            const checkDate = new Date(currentYear, currentMonth, d, 12, 0, 0);
            if (dojMidnight && checkDate.getTime() < dojMidnight) {
              // Before joining date: DO NOT credit Sunday weekly off!
              continue;
            }
            const isSunday = checkDate.getDay() === 0;
            const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            if (isSunday && !punchedDates.has(dateStr)) {
              totalPayableDays += 1.0;
            }
          }

          // 2. Add dynamic MySQL holidays up to today if configured and not punched
          const countedExtraDates = new Set<string>();
          try {
            let hList = cachedHolidaysList;
            if (!hList) {
              const hRes = await staffApi.getHolidays();
              if (hRes.success && hRes.data) {
                hList = Array.isArray(hRes.data.results) ? hRes.data.results : (Array.isArray(hRes.data) ? hRes.data : []);
                cachedHolidaysList = hList;
              } else {
                hList = [];
              }
            }
            if (hList && hList.length > 0) {
              hList.forEach((h: any) => {
                if (h.holiday_date) {
                  const hParts = String(h.holiday_date).split(' ')[0].split(/[-/]/);
                  let hDay = -1;
                  let hMon = -1;
                  let hYr = -1;
                  if (hParts.length >= 3) {
                    if (hParts[0].length === 4) {
                      hYr = parseInt(hParts[0], 10);
                      hMon = parseInt(hParts[1], 10) - 1;
                      hDay = parseInt(hParts[2], 10);
                    } else if (hParts[2].length === 4) {
                      hYr = parseInt(hParts[2], 10);
                      hMon = parseInt(hParts[1], 10) - 1;
                      hDay = parseInt(hParts[0], 10);
                    }
                  }
                  if (hYr === currentYear && hMon === currentMonth && hDay <= todayDate) {
                    const hCheckDate = new Date(currentYear, currentMonth, hDay, 12, 0, 0);
                    if (dojMidnight && hCheckDate.getTime() < dojMidnight) {
                      // Before joining date: DO NOT credit holiday!
                      return;
                    }
                    const hKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(hDay).padStart(2, '0')}`;
                    const isSun = new Date(currentYear, currentMonth, hDay).getDay() === 0;
                    if (!punchedDates.has(hKey) && !isSun && !countedExtraDates.has(hKey)) {
                      countedExtraDates.add(hKey);
                      totalPayableDays += 1.0;
                    }
                  }
                }
              });
            }
          } catch {}

          // 3. Add Approved Paid Leaves (max_no_of_leave > 0) up to today (only when that date arrives)
          if (leaveRes.status === 'fulfilled' && leaveRes.value.success && leaveRes.value.data) {
            const lvData = leaveRes.value.data;
            const lvList: any[] = Array.isArray(lvData.results) ? lvData.results : Array.isArray(lvData) ? lvData : [];
            const cleanEmp = String(empCode || '').trim().toUpperCase();
            lvList.forEach((lv: any) => {
              if (String(lv.emp_code || '').trim().toUpperCase() !== cleanEmp) return;
              if (String(lv.leave_status || '').trim().toLowerCase() !== 'approved') return;
              const balAtApply = parseFloat(String(lv.max_no_of_leave ?? '0'));
              if (isNaN(balAtApply) || balAtApply <= 0) return;
              if (!lv.from_date || !lv.to_date) return;

              const start = new Date(lv.from_date);
              const end = new Date(lv.to_date);
              if (isNaN(start.getTime()) || isNaN(end.getTime())) return;

              for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
                const lYr = dt.getFullYear();
                const lMon = dt.getMonth();
                const lDay = dt.getDate();
                if (lYr === currentYear && lMon === currentMonth && lDay <= todayDate) {
                  const lCheckDate = new Date(currentYear, currentMonth, lDay, 12, 0, 0);
                  if (dojMidnight && lCheckDate.getTime() < dojMidnight) {
                    // Before joining date: DO NOT credit leave!
                    return;
                  }
                  const lKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(lDay).padStart(2, '0')}`;
                  const isSun = dt.getDay() === 0;
                  if (!punchedDates.has(lKey) && !isSun && !countedExtraDates.has(lKey)) {
                    countedExtraDates.add(lKey);
                    totalPayableDays += 1.0;
                  }
                }
              }
            });
          }

          const isPriorToJoining = Boolean(dojMidnight && now.getTime() < dojMidnight);
          if (isPriorToJoining) {
            newAttCount = 0;
            setAttendanceCount(0);
            setAttendanceRatio(`0/${daysInMonth}`);
          } else {
            newAttCount = totalPayableDays;
            setAttendanceCount(totalPayableDays);
            setAttendanceRatio(`${totalPayableDays}/${daysInMonth}`);
          }

          const currentPunch = evaluateCurrentShiftPunch(logs, now);
          newLatestPunch = currentPunch;
          setLatestPunch(currentPunch);

          // Log today's punch status concisely
          if (currentPunch) {
            const inT = currentPunch.camera_intime || currentPunch.in_time || '--:--';
            const outT = currentPunch.camera_outtime || currentPunch.out_time || '--:--';
            console.log(`[TODAY PUNCH] IN: ${inT} | OUT: ${outT}`);
          } else {
            console.log('[TODAY PUNCH] Not marked yet (Shift IN)');
          }
        }
      }

      // 1b. Process Live Break Status from /api/attendance/break-punch/
      await fetchLiveBreakStatus();

      // Stage 1 Complete: Dismiss loading spinner immediately!
      // Live Shift status, duty timer, and attendance counts are now interactive in ~250ms!
      setLoading(false);

      // Stage 2 (Secondary Cards): Await background data
      const [salRes, docRes, pettyRes, guardsRes, workProofRes] = await secondaryPromise;

      // Resolve latest Salary Slip month strictly from SQL via official mobile salary slip API
      let resolvedLabel = '';
      const MONTHS_SHORT = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (salRes.status === 'fulfilled' && salRes.value.success && salRes.value.data) {
        const mList = (salRes.value.data as any).results || salRes.value.data;
        if (Array.isArray(mList) && mList.length > 0) {
          const sorted = [...mList].sort((a: any, b: any) => (Number(b.year) * 100 + Number(b.month)) - (Number(a.year) * 100 + Number(a.month)));
          const mNum = parseInt(sorted[0].month, 10);
          const yNum = parseInt(sorted[0].year, 10);
          if (mNum >= 1 && mNum <= 12 && yNum) {
            resolvedLabel = `${MONTHS_SHORT[mNum]} ${yNum}`;
          }
        }
      }
      if (resolvedLabel) {
        setLatestSalaryMonthLabel(resolvedLabel);
      }

      // 2. Process Salary
      if (salRes.status === 'fulfilled' && salRes.value.success && salRes.value.data) {
        const sList = (salRes.value.data as any).results || salRes.value.data;
        if (Array.isArray(sList) && sList.length > 0) {
          newSalary = sList[0];
          setSalaryData(sList[0]);
        }
      }

      // 3. Process Live Leave Balances from MySQL
      let balRes: any = null;
      try {
        balRes = await timedApi('Leave Balances (GET /api/leaves/balances/)', () =>
          staffApi.getLeaveBalances()
        );
        if (balRes.success && balRes.data) {
          const resList = (balRes.data as any).results || balRes.data;
          if (Array.isArray(resList) && resList.length > 0) {
            let totalRem = 0;
            resList.forEach((b: any) => {
              const val = parseFloat(b.balance_leave || b.max_no_of_leave || '0');
              if (!isNaN(val)) totalRem += val;
            });
            newLeaveBal = totalRem;
            setRemainingLeaveBalance(totalRem);
          } else {
            newLeaveBal = 0;
            setRemainingLeaveBalance(0);
          }
        } else {
          newLeaveBal = 0;
          setRemainingLeaveBalance(0);
        }
      } catch {
        newLeaveBal = 0;
        setRemainingLeaveBalance(0);
      }

      // 4. Process Documents
      if (docRes.status === 'fulfilled' && docRes.value.success && docRes.value.data) {
        const docs = (docRes.value.data as any).results || docRes.value.data;
        if (Array.isArray(docs) && docs.length > 0) {
          newKyc = docs[0].status || 'In Review';
          setKycStatus(newKyc);
        }
      }

      // 5. Process Petty Cash
      if (pettyRes.status === 'fulfilled' && pettyRes.value.success && pettyRes.value.data) {
        const preqs = (pettyRes.value.data as any).results || pettyRes.value.data;
        if (Array.isArray(preqs)) {
          const userClaims = preqs.filter(
            (c: any) =>
              (c.emp_code && c.emp_code === empCode) ||
              (c.create_by && c.create_by === empCode)
          );
          newPettyCount = userClaims.length;
          setPettyCashCount(userClaims.length);
        }
      }

      // 6. Process Guards Count
      if (guardsRes.status === 'fulfilled' && guardsRes.value.success && guardsRes.value.data) {
        const gList = (guardsRes.value.data as any).results || guardsRes.value.data;
        if (Array.isArray(gList)) {
          newGuardsCount = gList.length;
          setDeployedGuardsCount(gList.length);
        }
      }

      // 7. Process Staff Work Proof
      let staffWorkProofToday = 0;
      if (workProofRes.status === 'fulfilled' && workProofRes.value.success && workProofRes.value.data) {
        const wpData = workProofRes.value.data;
        const wpList: any[] = Array.isArray(wpData) ? wpData : wpData.results || [];
        const today = new Date();
        const dStr = String(today.getDate()).padStart(2, '0');
        const mStr = String(today.getMonth() + 1).padStart(2, '0');
        const yStr = String(today.getFullYear());
        const dateFormatted = `${dStr}/${mStr}/${yStr}`;
        const dateIso = `${yStr}-${mStr}-${dStr}`;
        wpList.forEach((wr: any) => {
          const dtRaw = wr.datecurrent || '';
          if (dtRaw.includes(dateFormatted) || dtRaw.includes(dateIso)) {
            staffWorkProofToday++;
          }
        });
        setAdminTodayWorkPhotosCount(staffWorkProofToday);
      }

      // Update in-memory cache with measured performance
      const durationMs = Date.now() - fetchStartTime;
      const apiCallCount = isSupervisor ? 7 : 5;

      dashboardMemoryCache[empCode] = {
        timestamp: Date.now(),
        attendanceCount: newAttCount,
        latestPunch: newLatestPunch,
        salaryData: newSalary,
        leaveCount: 0,
        remainingLeaveBalance: newLeaveBal,
        kycStatus: newKyc,
        pettyCashCount: newPettyCount,
        deployedGuardsCount: newGuardsCount,
        latestSalaryMonthLabel: resolvedLabel,
        liveCompany: liveCompany,
        profileName: profileName || currentUser?.name || '',
        adminTodayWorkPhotosCount: staffWorkProofToday,
        totalApis: apiCallCount,
        durationMs,
      };
    } catch (e) {
      console.warn('[UnifiedDashboard] API fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    // If returning from review screens, update count states immediately
    if (companyAttendanceReviewCache.records.length > 0) {
      setAdminTodayPunchedCount(companyAttendanceReviewCache.records.length);
      if (empCode && dashboardMemoryCache[empCode]) {
        dashboardMemoryCache[empCode].adminTodayPunchedCount = companyAttendanceReviewCache.records.length;
      }
    }
    if (companyWorkImagesReviewCache.records.length > 0) {
      setAdminTodayWorkPhotosCount(companyWorkImagesReviewCache.records.length);
      if (empCode && dashboardMemoryCache[empCode]) {
        dashboardMemoryCache[empCode].adminTodayWorkPhotosCount = companyWorkImagesReviewCache.records.length;
      }
    }
    fetchDashboardData(false);
    checkForInAppUpdate();
  }, [empCode, currentRoute.name]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      // Refresh live permissions and scope in background
      const meRes = await timedApi('User Permissions & Me (GET /api/auth/me/)', () => authApi.getMe());
      if (meRes.success && meRes.data) {
        const rawPerms = Array.isArray(meRes.data.permissions)
          ? meRes.data.permissions.map((p: any) => ({
              id: p.id,
              menu_id: p.menu_id || p.menu?.id,
              menu: p.name || p.menu?.name || p.menu || '',
              permission: p.permission || 'I',
              needsReview: Boolean(p.needs_review),
            }))
          : [];
        if (rawPerms.length > 0) {
          useAuthStore.getState().updateCurrentUser({
            permissions: rawPerms,
          });
        }
      }
    } catch (_) {}
    await fetchDashboardData(true);
  };

  /**
   * Evaluate Shift Status
   */
  const evaluateShiftAttendance = (punch: any) => {
    if (!punch) {
      return {
        inTime: '--:--',
        outTime: '--:--',
        isDutyActive: false,
        isPunchedOut: false,
        durationText: '',
        statusLabel: 'Not Marked',
        statusColor: '#64748B',
        statusBg: '#F1F5F9',
        statusBorder: '#E2E8F0',
        statusIcon: 'clock',
        distanceText: workMode === 'WFH' ? 'WFH' : workMode === 'OFFSITE' ? 'Offsite' : 'On-Site',
      };
    }

    const rawIn =
      punch.camera_intime ||
      punch.Camera_intime ||
      punch.attendances_intime ||
      punch.Attendances_intime ||
      punch.in_time ||
      '';
    const rawOut =
      punch.camera_outtime ||
      punch.Camera_outtime ||
      punch.attendances_outtime ||
      punch.Attendances_outtime ||
      punch.out_time ||
      '';

    const extractTime = (str: string) => {
      if (!str || str === '--:--') return '--:--';
      const s = String(str).trim();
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
      return s.length >= 5 ? s.substring(0, 5) : s;
    };

    const parseToMinutes = (str: string): number | null => {
      if (!str || str === '--:--') return null;
      const s = String(str).trim();
      const hasPM = /\bPM\b/i.test(s);
      const hasAM = /\bAM\b/i.test(s);
      const timeMatch = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (!timeMatch) return null;
      let hh = parseInt(timeMatch[1], 10);
      const mm = parseInt(timeMatch[2], 10);
      if (hasPM && hh < 12) hh += 12;
      if (hasAM && hh === 12) hh = 0;
      return hh * 60 + mm;
    };

    const inTime = extractTime(rawIn);
    const outTime = extractTime(rawOut);

    let isPunchedOut = false;
    let isDutyActive = false;
    let statusLabel = 'Not Marked';
    let statusColor = '#64748B';
    let statusBg = '#F1F5F9';
    let statusBorder = '#E2E8F0';
    let statusIcon = 'clock';

    let durationMinutes = 0;
    let durationText = '';

    if (rawIn && rawOut && rawIn !== '--:--' && rawOut !== '--:--') {
      try {
        const inMin = parseToMinutes(rawIn);
        const outMin = parseToMinutes(rawOut);
        if (inMin !== null && outMin !== null) {
          durationMinutes = outMin - inMin;
          if (durationMinutes < 0) durationMinutes += 24 * 60;
          const h = Math.floor(durationMinutes / 60);
          const m = durationMinutes % 60;
          durationText = `${h}h ${m}m`;
        }
      } catch {}
    }

    if (inTime !== '--:--' && (outTime === '--:--' || !outTime)) {
      isDutyActive = true;
      statusLabel = 'Shift Active';
      statusColor = '#0D9488';
      statusBg = '#F0FDFA';
      statusBorder = '#99F6E4';
      statusIcon = 'check-circle';
    } else if (inTime !== '--:--' && outTime !== '--:--') {
      isPunchedOut = true;
      // Real Industrial Working Hours Evaluation
      if (durationMinutes >= 480) {
        // >= 8 Hours: Full Day Present
        statusLabel = 'Present';
        statusColor = '#10B981';
        statusBg = '#ECFDF5';
        statusBorder = '#A7F3D0';
        statusIcon = 'check-circle';
      } else if (durationMinutes >= 240) {
        // 4 to 8 Hours: Half Day
        statusLabel = 'Half Day';
        statusColor = '#F59E0B';
        statusBg = '#FEF3C7';
        statusBorder = '#FDE68A';
        statusIcon = 'check-circle';
      } else {
        // < 4 Hours: Absent
        statusLabel = 'Absent';
        statusColor = '#EF4444';
        statusBg = '#FEE2E2';
        statusBorder = '#FECACA';
        statusIcon = 'close';
      }
    }

    return {
      inTime,
      outTime,
      isDutyActive,
      isPunchedOut,
      durationText,
      statusLabel,
      statusColor,
      statusBg,
      statusBorder,
      statusIcon,
      distanceText: (() => {
        const addr = String(punch?.address || punch?.ADDRESS || '').toUpperCase();
        if (addr.startsWith('[WFH]')) return 'WFH';
        if (addr.startsWith('[OFFSITE]')) return 'Offsite';
        if (workMode === 'WFH') return 'WFH';
        if (workMode === 'OFFSITE') return 'Offsite';
        return 'On-Site';
      })(),
    };
  };

  const punchInfo = evaluateShiftAttendance(latestPunch);

  // Live Working Hours Elapsed Count Timer: Dynamically counts up every second when shift is active
  useEffect(() => {
    const updateWorkingTimer = () => {
      const pInfo = evaluateShiftAttendance(latestPunch);

      // Case 1: Shift is Active (Punched IN, still working) -> Live elapsed count-up timer
      if (pInfo.isDutyActive && pInfo.inTime !== '--:--') {
        const parseSecs = (str: string): number | null => {
          if (!str || str === '--:--') return null;
          const s = String(str).trim();
          const hasPM = /\bPM\b/i.test(s);
          const hasAM = /\bAM\b/i.test(s);
          const m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
          if (!m) return null;
          let hh = parseInt(m[1], 10);
          const mm = parseInt(m[2], 10);
          const ss = m[3] ? parseInt(m[3], 10) : 0;
          if (hasPM && hh < 12) hh += 12;
          if (hasAM && hh === 12) hh = 0;
          return hh * 3600 + mm * 60 + ss;
        };

        const inSecs = parseSecs(pInfo.inTime);
        if (inSecs !== null) {
          const now = new Date();
          const curSecs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
          let diff = curSecs - inSecs;
          if (diff < 0) diff += 24 * 3600; // Night shift crossing midnight
          const h = Math.floor(diff / 3600);
          const m = Math.floor((diff % 3600) / 60);
          const s = diff % 60;
          setWorkingHoursTimer(`${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`);
          return;
        }
      }

      // Case 2: Already punched OUT -> Finished total worked hours
      if (pInfo.isPunchedOut && pInfo.durationText) {
        setWorkingHoursTimer(pInfo.durationText);
        return;
      }

      // Case 3: Not marked yet
      setWorkingHoursTimer('0h 00m');
    };

    updateWorkingTimer();
    const interval = setInterval(updateWorkingTimer, 1000);
    return () => clearInterval(interval);
  }, [latestPunch]);

  /**
   * Safe parser for break/punch timestamps (handles ISO, 24h, 12h AM/PM)
   */
  const parseTimeToDate = (timeStr?: string | null): Date | null => {
    if (!timeStr) return null;
    const str = String(timeStr).trim();
    if (!str || str === '--:--') return null;

    // 1. Full date/time: e.g. "2026-11-24T18:05:22" or "2026-11-24 18:05:22"
    if (str.includes('-') || str.includes('/')) {
      const d = new Date(str.replace(' ', 'T'));
      if (!isNaN(d.getTime())) return d;
    }

    // 2. Time string: "18:05:22" or "06:05:22 PM" or "6:05 PM"
    const isPM = /pm/i.test(str);
    const isAM = /am/i.test(str);
    const cleanStr = str.replace(/[^\d:]/g, '');
    const parts = cleanStr.split(':');
    if (parts.length >= 2) {
      let h = parseInt(parts[0], 10) || 0;
      const m = parseInt(parts[1], 10) || 0;
      const s = parseInt(parts[2] || '0', 10) || 0;
      if (isPM && h < 12) h += 12;
      if (isAM && h === 12) h = 0;
      const d = new Date();
      d.setHours(h, m, s, 0);
      return d;
    }
    return null;
  };

  // Live Break Elapsed Count Timer: Dynamically counts up every second when employee is on break
  useEffect(() => {
    let interval: any = null;
    if (breakStatus.isOnBreak) {
      const updateBreakTimer = () => {
        try {
          const startStr =
            breakStatus.currentBreakStart ||
            (breakStatus.breakStarts && breakStatus.breakStarts.length > 0
              ? breakStatus.breakStarts[breakStatus.breakStarts.length - 1]?.start_time
              : null);

          const startDate = parseTimeToDate(startStr);
          if (startDate) {
            const now = new Date();
            let diffSec = Math.floor((now.getTime() - startDate.getTime()) / 1000);
            if (diffSec < 0) diffSec += 24 * 3600;
            const h = Math.floor(diffSec / 3600);
            const m = Math.floor((diffSec % 3600) / 60);
            const s = diffSec % 60;
            if (h > 0) {
              setBreakElapsedTimer(`${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`);
            } else {
              setBreakElapsedTimer(`${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`);
            }
          } else {
            setBreakElapsedTimer('00m 01s');
          }
        } catch {
          setBreakElapsedTimer('On Break');
        }
      };

      updateBreakTimer();
      interval = setInterval(updateBreakTimer, 1000);
    } else {
      setBreakElapsedTimer('00:00:00');
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [breakStatus.isOnBreak, breakStatus.currentBreakStart, breakStatus.breakStarts]);

  const handleBreakAction = async () => {
    if (!empCode) return;
    const isStarting = !breakStatus.isOnBreak;
    const targetAction = isStarting ? 'BREAK_START' : 'BREAK_END';
    const actionTitle = isStarting ? 'Start Break' : 'End Break';
    const actionPrompt = isStarting
      ? 'Do you want to start your break now?'
      : 'Do you want to end your break and resume work?';

    setAlertConfig({
      visible: true,
      type: 'info',
      icon: isStarting ? 'cafe-outline' : 'briefcase-outline',
      title: actionTitle,
      message: actionPrompt,
      buttons: [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
        },
        {
          text: isStarting ? 'Start Break' : 'End Break',
          style: 'default',
          onPress: async () => {
            setAlertConfig((prev) => ({ ...prev, visible: false }));
            setBreakLoading(true);
            try {
              const targetCompCode = String(currentUser?.companyId || (currentUser as any)?.scope?.comp_code || '').trim();
              const res = await staffApi.recordBreak(empCode, targetAction, targetCompCode);
              if (res.success && res.data && res.data.status === 'ok') {
                const bData = res.data;
                const now = new Date();
                const nowTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

                // Instant Optimistic State: Guarantee immediate UI render without waiting or refreshing
                const newIsOnBreak = isStarting;
                const newStartTime = isStarting
                  ? (bData.current_break_start || (bData as any).start_time || (bData as any).break_start_time || (bData as any).time || nowTimeStr)
                  : null;
                const newBreakNo = isStarting
                  ? (bData.current_break_no || (bData as any).break_no || ((breakStatus.currentBreakNo || 0) + 1))
                  : null;

                setBreakStatus((prev) => ({
                  isOnBreak: newIsOnBreak,
                  currentBreakNo: newBreakNo,
                  currentBreakStart: newStartTime,
                  breakStarts: Array.isArray(bData.break_start) && bData.break_start.length > 0
                    ? bData.break_start
                    : isStarting
                    ? [...prev.breakStarts, { break_no: newBreakNo || 1, start_time: newStartTime || nowTimeStr }]
                    : prev.breakStarts,
                  breakEnds: Array.isArray(bData.break_end) && bData.break_end.length > 0
                    ? bData.break_end
                    : !isStarting
                    ? [...prev.breakEnds, { break_no: prev.currentBreakNo || 1, end_time: nowTimeStr }]
                    : prev.breakEnds,
                }));

                // Immediately sync live database status in background without blocking UI
                fetchLiveBreakStatus().catch(() => {});
                fetchDashboardData().catch(() => {});

                setAlertConfig({
                  visible: true,
                  type: 'success',
                  title: isStarting ? 'Break Started' : 'Break Ended',
                  message: bData.message || (isStarting ? 'Your break has started.' : 'Your break has ended.'),
                  buttons: [
                    {
                      text: 'OK',
                      style: 'default',
                      onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                    },
                  ],
                });
              } else {
                setAlertConfig({
                  visible: true,
                  type: 'danger',
                  title: 'Break Action Failed',
                  message: res.data?.message || res.error || 'Unable to update break status.',
                  buttons: [
                    {
                      text: 'OK',
                      style: 'default',
                      onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                    },
                  ],
                });
              }
            } catch (err: any) {
              setAlertConfig({
                visible: true,
                type: 'danger',
                title: 'Error',
                message: err.message || 'Network error while recording break.',
                buttons: [
                  {
                    text: 'OK',
                    style: 'default',
                    onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                  },
                ],
              });
            } finally {
              setBreakLoading(false);
            }
          },
        },
      ],
    });
  };

  const formatTime12h = (timeStr?: string) => {
    if (!timeStr) return '--:--';
    const parts = String(timeStr).trim().split(':');
    if (parts.length < 2) return timeStr;
    let hh = parseInt(parts[0], 10);
    const mm = parts[1];
    const ampm = hh >= 12 ? 'PM' : 'AM';
    hh = hh % 12 || 12;
    return `${String(hh).padStart(2, '0')}:${mm} ${ampm}`;
  };

  const formatBreakDuration = (startStr?: string, endStr?: string) => {
    if (!startStr || !endStr) return '';
    try {
      const [sH, sM, sS] = startStr.split(':').map((x) => parseInt(x, 10) || 0);
      const [eH, eM, eS] = endStr.split(':').map((x) => parseInt(x, 10) || 0);
      let diffSec = (eH * 3600 + eM * 60 + eS) - (sH * 3600 + sM * 60 + sS);
      if (diffSec < 0) diffSec += 24 * 3600;
      const m = Math.floor(diffSec / 60);
      const s = diffSec % 60;
      if (m >= 60) {
        const h = Math.floor(m / 60);
        const remM = m % 60;
        return `${h}h ${remM}m`;
      }
      if (m > 0) return `${m}m ${s > 0 ? `${s}s` : ''}`.trim();
      return `${s}s`;
    } catch {
      return '';
    }
  };

  const completedBreaks = useMemo(() => {
    const ends = breakStatus.breakEnds || [];
    const starts = breakStatus.breakStarts || [];
    return ends.map((endItem) => {
      const startItem = starts.find((s) => s.break_no === endItem.break_no);
      const durationText = formatBreakDuration(startItem?.start_time, endItem.end_time);
      return {
        break_no: endItem.break_no,
        startTime: startItem?.start_time,
        endTime: endItem.end_time,
        formattedStart: formatTime12h(startItem?.start_time),
        formattedEnd: formatTime12h(endItem.end_time),
        durationText,
      };
    });
  }, [breakStatus.breakStarts, breakStatus.breakEnds]);

  const totalBreakDurationMinutes = useMemo(() => {
    let totalSec = 0;
    const ends = breakStatus.breakEnds || [];
    const starts = breakStatus.breakStarts || [];
    ends.forEach((endItem) => {
      const startItem = starts.find((s) => s.break_no === endItem.break_no);
      if (startItem?.start_time && endItem?.end_time) {
        try {
          const [sH, sM, sS] = startItem.start_time.split(':').map((x) => parseInt(x, 10) || 0);
          const [eH, eM, eS] = endItem.end_time.split(':').map((x) => parseInt(x, 10) || 0);
          let diff = (eH * 3600 + eM * 60 + eS) - (sH * 3600 + sM * 60 + sS);
          if (diff < 0) diff += 24 * 3600;
          totalSec += diff;
        } catch {}
      }
    });
    return Math.round(totalSec / 60);
  }, [breakStatus.breakStarts, breakStatus.breakEnds]);

  const lastMonthName = latestSalaryMonthLabel || 'View Slips';

  const employeeName = isCompanyAdmin
    ? (currentUser?.name || currentUser?.username || 'Admin')
    : (profileName && profileName.trim())
        ? profileName.trim()
        : (currentUser?.name && currentUser.name !== 'Company Admin' && currentUser.name !== currentUser?.username
            ? currentUser.name
            : (currentUser?.username || currentUser?.empCode || ''));

  const companyCode =
    liveCompany?.code ||
    currentUser?.companyId ||
    salaryData?.comp_code ||
    (currentUser as any)?.scope?.comp_code ||
    '';
  const unitPost = latestPunch?.address || currentUser?.branchOrUnit || (currentUser as any)?.scope?.unit_code || '';
  const companyName =
    liveCompany?.name ||
    currentUser?.companyName ||
    (currentUser as any)?.scope?.company_name ||
    (currentUser as any)?.scope?.comp_name ||
    currentCompany?.name ||
    companyCode;
  const companyCity =
    liveCompany?.city ||
    currentCompany?.city ||
    (currentUser as any)?.scope?.city ||
    '';
  const companyState =
    liveCompany?.state ||
    (currentUser as any)?.scope?.state ||
    '';
  const companyLocation =
    liveCompany?.location ||
    currentCompany?.address ||
    (currentUser as any)?.scope?.address ||
    '';
  const companyPin =
    liveCompany?.pin ||
    '';
  const companyPhone =
    liveCompany?.phone ||
    (currentCompany as any)?.phone ||
    (currentCompany as any)?.company_contact_no ||
    '';

  const assignedUnitName =
    liveCompany?.unitName ||
    (currentUser as any)?.unit_name ||
    unitPost ||
    '';
  const assignedUnitCity =
    liveCompany?.unitCity ||
    (currentUser as any)?.scope?.unit_city ||
    (currentUser as any)?.unitCity ||
    companyCity ||
    '';
  const assignedUnitState =
    liveCompany?.unitState ||
    (currentUser as any)?.scope?.state_name ||
    companyState ||
    '';

  // Branch details dropdown (shift & unit details, fetched once on first open)
  const [isBranchOpen, setIsBranchOpen] = useState(false);
  const [branchInfo, setBranchInfo] = useState<{
    shift: string; time: string; hours: string; unitCode: string; clientCode: string; address: string;
  } | null>(null);
  const [branchLoading, setBranchLoading] = useState(false);
  const loadBranchInfo = async () => {
    if (branchInfo || branchLoading || !empCode) return;
    setBranchLoading(true);
    const scope = (currentUser as any)?.scope || {};
    const info = {
      shift: '', time: '', hours: '',
      unitCode: scope.unit_code || (currentUser as any)?.unitCode || liveCompany?.unitCode || '',
      clientCode: scope.client_code || '',
      address: '',
    };
    const to12h = (v?: string) => {
      const m = String(v || '').match(/(\d{1,2}):(\d{2})/);
      if (!m) return v ? String(v) : '';
      const h = parseInt(m[1], 10);
      return `${String(h % 12 || 12).padStart(2, '0')}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
    };
    const diffHrs = (a?: string, b?: string) => {
      const m1 = String(a || '').match(/(\d{1,2}):(\d{2})/);
      const m2 = String(b || '').match(/(\d{1,2}):(\d{2})/);
      if (!m1 || !m2) return '';
      const x = +m1[1] * 60 + +m1[2];
      let y = +m2[1] * 60 + +m2[2];
      if (y < x) y += 1440;
      return y > x ? `${((y - x) / 60).toFixed(1)} Hrs` : '';
    };
    try {
      const now = new Date();
      const [shiftRes, coordsRes] = await Promise.all([
        staffApi.getEmployeeShift(empCode, now.getMonth() + 1, now.getFullYear()).catch(() => null),
        staffApi.getUnitCoords(empCode).catch(() => null),
      ]);
      if (shiftRes?.success && shiftRes.data) {
        const list: any[] = (shiftRes.data as any).shifts || [];
        const today: any = (shiftRes.data as any).today;
        const sh = (today?.shift_id && list.find((x: any) => String(x.id) === String(today.shift_id))) || list[0] || today;
        if (sh) {
          const from = sh.shift_from || today?.shift_from;
          const to = sh.shift_to || today?.shift_to;
          info.shift = sh.shift_name || today?.shift_name || '';
          info.time = from && to ? `${to12h(from)} - ${to12h(to)}` : to12h(from);
          info.hours = sh.working_hours ? `${sh.working_hours} Hrs` : diffHrs(from, to);
        }
      }
      if (coordsRes?.success && coordsRes.data) {
        const raw: any = coordsRes.data;
        const c = (Array.isArray(raw) ? raw : raw.results || [raw])[0];
        if (c) {
          info.unitCode = c.UNIT_CODE || c.unit_code || info.unitCode;
          info.address = c.UNIT_ADDRESS || c.unit_address || c.ADDRESS || c.address || '';
        }
      }
    } catch {}
    setBranchInfo(info);
    setBranchLoading(false);
  };

  // Expandable Bottom Features Drawer State + Smooth Slide Animation
  const [isBottomDrawerOpen, setIsBottomDrawerOpen] = useState(false);
  const drawerAnim = useRef(new Animated.Value(0)).current;
  const toggleBottomDrawer = () => {
    const next = !isBottomDrawerOpen;
    setIsBottomDrawerOpen(next);
    Animated.timing(drawerAnim, {
      toValue: next ? 1 : 0,
      duration: 260,
      useNativeDriver: false,
    }).start();
  };

  // Interactive Hero Scenes & Daily Quotes (Morning / Afternoon / Evening)
  const [sceneIdx, setSceneIdx] = useState<number>(() => {
    const h = new Date().getHours();
    return h < 12 ? 0 : h < 17 ? 1 : 2;
  });
  const sceneScaleAnim = useRef(new Animated.Value(1)).current;

  const dayOfMonth = new Date().getDate();
  const HERO_SCENES = useMemo(() => {
    const morningQuotesEn = [
      'Keep up the good work. You are doing great today.',
      'Fresh morning, fresh start. Make today count!',
      'Consistency builds excellence. Have a productive shift!',
    ];
    const morningQuotesHi = [
      'अच्छा काम जारी रखें। आप आज बहुत बढ़िया कर रहे हैं।',
      'नई सुबह, नई शुरुआत। आज का दिन शानदार बनाएं!',
      'निरंतरता ही सफलता की कुंजी है। शुभ दिन!',
    ];
    const afternoonQuotesEn = [
      'Halfway through your shift. Stay focused and energized.',
      'Keep the momentum going — you are making great progress!',
      'Stay hydrated and steady through the afternoon.',
    ];
    const afternoonQuotesHi = [
      'शिफ्ट का आधा समय पूरा हो चुका है। ऊर्जा बनाए रखें।',
      'शानदार गति जारी रखें — आप बेहतरीन काम कर रहे हैं!',
      'दोपहर में भी अपना ध्यान और उत्साह बनाए रखें।',
    ];
    const eveningQuotesEn = [
      'Wrapping up for the day. Great effort on your shift!',
      'Finish strong and review your tasks before punch out.',
      'Another day of solid dedication. Well done today!',
    ];
    const eveningQuotesHi = [
      'दिन का काम समेटने का समय। आज का प्रयास शानदार रहा!',
      'पंच आउट से पहले अपने सभी कार्य जांच लें।',
      'आज की आपकी मेहनत सराहनीय रही। शाबाश!',
    ];
    const qIdx = dayOfMonth % 3;
    return [
      {
        greeting: isHindi ? 'सुप्रभात,' : 'Good Morning,',
        motto: isHindi ? morningQuotesHi[qIdx] : morningQuotesEn[qIdx],
        pill: isHindi ? 'सुबह की शिफ्ट • बदलने के लिए टैप करें' : 'Morning Shift • Tap to switch view',
        orbColor: '#F59E0B',
        haloColor: 'rgba(245, 158, 11, 0.18)',
        bgTint: '#FFF7F7',
        icon: 'sunny' as const,
      },
      {
        greeting: isHindi ? 'नमस्कार,' : 'Good Afternoon,',
        motto: isHindi ? afternoonQuotesHi[qIdx] : afternoonQuotesEn[qIdx],
        pill: isHindi ? 'दोपहर सिंक • बदलने के लिए टैप करें' : 'Mid-Day Sync • Tap to switch view',
        orbColor: '#EA580C',
        haloColor: 'rgba(234, 88, 12, 0.18)',
        bgTint: '#FFF5F2',
        icon: 'partly-sunny' as const,
      },
      {
        greeting: isHindi ? 'शुभ संध्या,' : 'Good Evening,',
        motto: isHindi ? eveningQuotesHi[qIdx] : eveningQuotesEn[qIdx],
        pill: isHindi ? 'शाम मोड • बदलने के लिए टैप करें' : 'Wrap-Up Mode • Tap to switch view',
        orbColor: '#C62828',
        haloColor: 'rgba(198, 40, 40, 0.18)',
        bgTint: '#FCEAEA',
        icon: 'moon' as const,
      },
    ];
  }, [isHindi, dayOfMonth]);

  const activeScene = HERO_SCENES[sceneIdx] || HERO_SCENES[0];

  const cycleShiftScene = () => {
    setSceneIdx((prev) => (prev + 1) % HERO_SCENES.length);
    Animated.sequence([
      Animated.timing(sceneScaleAnim, { toValue: 1.08, duration: 160, useNativeDriver: true }),
      Animated.timing(sceneScaleAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
  };

  /**
   * CANONICAL FEATURE REGISTRY (Gated strictly by live MySQL menu permissions)
   */
  const ALL_FEATURES: FeatureCardConfig[] = [
    // 1. Monthly Attendance
    {
      id: 'attendance',
      title: 'Attendance',
      getSubtitle: (d) => `${d.attendanceRatio} Days`,
      icon: 'calendar',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      badgeColor: '#D97706',
      targetScreen: 'MonthlyCalendar',
      requiredMenus: ['Attendance Sheet', 'Android Attendance Logs'],
    },
    // 2. Salary Slip
    {
      id: 'salary',
      title: 'Salary Slip',
      getSubtitle: (d) => d.lastMonthName,
      icon: 'document',
      bgColor: '#DCFCE7',
      iconColor: '#16A34A',
      badgeColor: '#15803D',
      targetScreen: 'SalarySlip',
      requiredMenus: ['Staff Salary Details', 'Salary Slip'],
    },
    // 3. Leave Balance
    {
      id: 'leave',
      title: 'Leave Balance',
      getSubtitle: (d) => `${d.remainingLeaveBalance} Days Left`,
      icon: 'clock',
      bgColor: '#EDE9FE',
      iconColor: '#7C3AED',
      badgeColor: '#7C3AED',
      targetScreen: 'LeaveApply',
      requiredMenus: ['Leave Apply'],
    },
    // 3b. Attendance Query (temporarily hidden)
    // {
    //   id: 'attendance_query',
    //   title: 'Attendance Query',
    //   getSubtitle: () => 'Missed Punch',
    //   icon: 'calendar',
    //   bgColor: '#FEF3C7',
    //   iconColor: '#D97706',
    //   badgeColor: '#B45309',
    //   targetScreen: 'AttendanceQuery',
    //   requiredMenus: ['Attendance Sheet', 'Android Attendance Logs'],
    // },
    // 4. KYC Dossier
    {
      id: 'kyc',
      title: 'KYC Dossier',
      getSubtitle: (d) => d.kycStatus,
      icon: 'shield',
      bgColor: '#E0E7FF',
      iconColor: '#4F46E5',
      badgeColor: '#4338CA',
      targetScreen: 'DocumentStatus',
      requiredMenus: ['Employee Master'],
    },
    // 5. Work Proof Photos
    {
      id: 'work_proof',
      title: 'Work Proof',
      getSubtitle: () => {
        if (adminTodayWorkPhotosCount !== null && adminTodayWorkPhotosCount > 0) {
          return `${adminTodayWorkPhotosCount} Today`;
        }
        return 'Upload';
      },
      icon: 'camera',
      bgColor: '#CFFAFE',
      iconColor: '#0891B2',
      badgeColor: '#0E7490',
      targetScreen: 'WorkProofPhotos',
      requiredMenus: ['Branchwise image upload', 'Working Images Upload'],
    },
    // 6. Site Audit
    {
      id: 'site_audit',
      title: 'Site Audit',
      getSubtitle: () => '6-Pt Audit',
      icon: 'audit',
      bgColor: '#DCFCE7',
      iconColor: '#16A34A',
      badgeColor: '#15803D',
      targetScreen: 'SiteAudit',
      requiredMenus: ['Site Audit'],
    },
    // 7. Guard Muster Roll
    {
      id: 'muster_roll',
      title: 'Guard Muster',
      getSubtitle: (d) => (d.deployedGuardsCount ? `${d.deployedGuardsCount} Guards` : 'Shift Roll'),
      icon: 'users',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      badgeColor: '#B45309',
      targetScreen: 'MusterRoll',
      requiredMenus: ['Guard Muster Roll'],
    },
    // 8. 10-Point Grooming
    {
      id: 'grooming',
      title: 'Grooming',
      getSubtitle: () => '10-Pt Check',
      icon: 'check-circle',
      bgColor: '#EDE9FE',
      iconColor: '#7C3AED',
      badgeColor: '#7C3AED',
      targetScreen: 'GroomingChecklist',
      requiredMenus: ['Grooming Checklist'],
    },
    // 9. Service Quality Rating
    {
      id: 'client_rating',
      title: 'Client Rating',
      getSubtitle: () => 'Feedback',
      icon: 'star',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      badgeColor: '#B45309',
      targetScreen: 'ServiceQualityRating',
      requiredMenus: ['Service Quality Rating'],
    },
    // 10. Chemicals / Stock Check
    {
      id: 'materials',
      title: 'Chemicals',
      getSubtitle: () => 'Daily Usage',
      icon: 'flask',
      bgColor: '#EFF6FF',
      iconColor: '#2563EB',
      badgeColor: '#1D4ED8',
      targetScreen: 'MaterialCheck',
      requiredMenus: ['Item Matser', 'Item Master'],
    },
    // 11. Petty Cash
    {
      id: 'petty_cash',
      title: 'Petty Cash',
      getSubtitle: (d) => `${d.pettyCashCount} Claims`,
      icon: 'plus',
      bgColor: '#FFEDD5',
      iconColor: '#EA580C',
      badgeColor: '#C2410C',
      targetScreen: 'PettyCash',
      requiredMenus: ['Petty Cash Android', 'Petty Cash Request', 'Petty Cash'],
    },
    // 12. Conveyance & Travel
    {
      id: 'travel',
      title: 'Conveyance',
      getSubtitle: () => 'Travel Claim',
      icon: 'location',
      bgColor: '#E0E7FF',
      iconColor: '#4F46E5',
      badgeColor: '#4338CA',
      targetScreen: 'TravelExpense',
      requiredMenus: ['Add Travel / Claim', 'Travel Expense', 'Conveyance Claim'],
    },
    // 14. Spot Recruitment
    {
      id: 'recruitment',
      title: 'Spot Hiring',
      getSubtitle: () => 'New Guard',
      icon: 'person',
      bgColor: '#FCE7F3',
      iconColor: '#DB2777',
      badgeColor: '#BE185D',
      targetScreen: 'SpotRecruitment',
      requiredMenus: ['Employee Recruitment', 'Resource Recruitment'],
    },
    // 15. Emergency Directory (Available to all field personnel)
    {
      id: 'emergency',
      title: 'Emergency',
      getSubtitle: () => 'Quick Dial',
      icon: 'phone',
      bgColor: '#FFEDD5',
      iconColor: '#EA580C',
      badgeColor: '#C2410C',
      targetScreen: 'EmergencyDirectory',
      // Hidden for employees for now
      isAvailable: () => false,
    },
    // 16. My Profile (Always available)
    {
      id: 'profile',
      title: 'My Profile',
      getSubtitle: () => 'Details',
      icon: 'person',
      bgColor: '#F3E8FF',
      iconColor: '#9333EA',
      badgeColor: '#7E22CE',
      targetScreen: 'ProfileTab',
      isAvailable: () => true,
    },
    // ── ROOT ADMIN EXCLUSIVE OPERATIONS & TENANT RBAC CONTROLS ──
    // 17. Site Units & Geofencing (Company Admin / Root Admin)
    {
      id: 'admin_site_units',
      title: 'Site Units',
      getSubtitle: () => 'Add / Geofence',
      icon: 'location',
      bgColor: '#CCFBF1',
      iconColor: '#0F766E',
      badgeColor: '#0F766E',
      targetScreen: 'SiteUnits',
      requiredMenus: ['Branch Master', 'Unit Master', 'Client Master'],
    },
    // 18. Create Role & Designation (Company Admin / Root Admin)
    {
      id: 'admin_create_role',
      title: 'Create Role',
      getSubtitle: () => 'Designations',
      icon: 'shield',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      badgeColor: '#B45309',
      targetScreen: 'CreateRole',
      requiredMenus: ['Create Role', 'Manage Role'],
    },
    // 19. Assign Features & RBAC Matrix (Company Admin / Root Admin)
    {
      id: 'admin_role_rbac',
      title: 'Role RBAC',
      getSubtitle: () => 'Feature Matrix',
      icon: 'lock',
      bgColor: '#EDE9FE',
      iconColor: '#7C3AED',
      badgeColor: '#6D28D9',
      targetScreen: 'RolePermissions',
      requiredMenus: ['Create Role', 'Manage Role', 'User Management'],
    },
    // 20. Deploy Staff / Employee to Unit (Company Admin / Root Admin)
    {
      id: 'admin_add_staff',
      title: 'Add Worker',
      getSubtitle: () => 'Deploy to Unit',
      icon: 'users',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      badgeColor: '#B45309',
      targetScreen: 'AddStaff',
      isAvailable: () => isCompanyAdmin,
    },
    // 21. Workers Directory (Company Admin / Workforce Management)
    {
      id: 'admin_workers_list',
      title: 'Workers Directory',
      getSubtitle: () => 'Credentials & Attendance',
      icon: 'users',
      bgColor: '#EDE9FE',
      iconColor: '#7C3AED',
      badgeColor: '#6D28D9',
      targetScreen: 'WorkersList',
      isAvailable: () => isCompanyAdmin,
    },
    // 22. Leave Policy Setup (ONLY Company Admin)
    {
      id: 'admin_leave_policy',
      title: 'Leave Policy',
      getSubtitle: () => 'Quotas & Setup',
      icon: 'calendar',
      bgColor: '#E0F2FE',
      iconColor: '#0284C7',
      badgeColor: '#0369A1',
      targetScreen: 'LeavePolicy',
      isAvailable: () => isCompanyAdmin,
    },
    // 23. Leave Approvals (Company Admin or any role explicitly granted Leave Request RBAC permission)
    {
      id: 'supervisor_leave_approvals',
      title: 'Leave Approvals',
      getSubtitle: () => 'Unit Leave List',
      icon: 'check-circle',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      badgeColor: '#B45309',
      targetScreen: 'LeaveApproval',
      isAvailable: (hasAccess) => {
        if (isCompanyAdmin) return true;
        return hasAccess('Leave Request') || hasAccess('Attendance / Leave Approval');
      },
    },
    // 24. Generate Salary Slip (Company Admin: Generate, Process & Send Salary Slips to Workers)
    {
      id: 'admin_salary_slips',
      title: 'Generate Salary Slip',
      getSubtitle: () => 'Process & Send',
      icon: 'document',
      bgColor: '#DCFCE7',
      iconColor: '#16A34A',
      badgeColor: '#15803D',
      targetScreen: 'AdminSalarySlip',
      isAvailable: () => isCompanyAdmin,
    },
    // 25. Document Verify — Company Admin ko hamesha, baaki roles ko sirf RBAC 'Document Verify' permission se
    {
      id: 'admin_doc_verify',
      title: 'Document Verify',
      getSubtitle: () => {
        const cached = documentVerifyCache.records;
        if (cached && cached.length > 0) {
          const pending = cached.filter((d: any) => (d.reject ?? 0) === 0).length;
          return pending > 0 ? `${pending} Pending KYC` : `${cached.length} Docs Total`;
        }
        return 'Review KYC Docs';
      },
      icon: 'id-card',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      badgeColor: '#B45309',
      targetScreen: 'DocumentVerify',
      isAvailable: (hasAccess) => {
        if (isCompanyAdmin) return true;
        return hasAccess('Document Verify');
      },
    },
    // 26. Punch Photos & Staff Attendance Review (ONLY Company Admin)
    {
      id: 'admin_attendance_review',
      title: 'Punch Photos',
      getSubtitle: (d) => {
        if (adminTodayPunchedCount !== null) {
          return `${adminTodayPunchedCount} Punched Today`;
        }
        return 'Today Live Punches';
      },
      icon: 'camera',
      bgColor: '#CCFBF1',
      iconColor: '#0F766E',
      badgeColor: '#0D9488',
      targetScreen: 'CompanyAttendanceReview',
      isAvailable: () => isCompanyAdmin,
    },
    // 27. Work Photos & Working Images Review (ONLY Company Admin)
    {
      id: 'admin_work_images_review',
      title: 'Work Photos',
      getSubtitle: () => {
        if (adminTodayWorkPhotosCount !== null) {
          return `${adminTodayWorkPhotosCount} Proofs Today`;
        }
        return 'Daily Proofs';
      },
      icon: 'passport-photo',
      bgColor: '#EDE9FE',
      iconColor: '#7C3AED',
      badgeColor: '#6D28D9',
      targetScreen: 'CompanyWorkImagesReview',
      isAvailable: () => isCompanyAdmin,
    },
    // 28. Attendance Query Review (Company Admin) (temporarily hidden)
    // {
    //   id: 'admin_attendance_query',
    //   title: 'Query Review',
    //   getSubtitle: () => 'Punch Corrections',
    //   icon: 'calendar',
    //   bgColor: '#FEF3C7',
    //   iconColor: '#D97706',
    //   badgeColor: '#B45309',
    //   targetScreen: 'AttendanceQueryAdmin',
    //   isAvailable: () => isCompanyAdmin,
    // },
    // 29. Assign Tasks (Company Admin)
    {
      id: 'admin_assign_tasks',
      title: 'Assign Tasks',
      getSubtitle: () => 'Employee & Unit Tasks',
      icon: 'checkbox',
      bgColor: '#FEE2E2',
      iconColor: '#C62828',
      badgeColor: '#991B1B',
      targetScreen: 'AssignedTasks',
      isAvailable: () => isCompanyAdmin,
    },
    // 30. My Tasks (Employee — gated by Role RBAC 'To Do List')
    {
      id: 'emp_assigned_tasks',
      title: 'My Tasks',
      getSubtitle: () => 'View & Update Tasks',
      icon: 'checkbox',
      bgColor: '#E0F2FE',
      iconColor: '#0284C7',
      badgeColor: '#0369A1',
      targetScreen: 'AssignedTasks',
      requiredMenus: ['To Do List'],
      isAvailable: (hasAccess) => !isCompanyAdmin && hasAccess('To Do List'),
    },
  ];

  // Dynamic Filtering: Render features based on user role & backend permissions
  // When Company Admin logs in: Site Units, Add Worker, Workers Directory, Punch Photos, Work Photos, Generate Salary Slip, Create Role, Role RBAC, Leave Policy, and Leave Approvals!
  const visibleCards = useMemo(() => {
    if (isCompanyAdmin) {
      const order = [
        'admin_site_units',
        'admin_add_staff',
        'admin_workers_list',
        'admin_attendance_review',
        'admin_work_images_review',
        // 'admin_attendance_query', // temporarily hidden
        'admin_assign_tasks',
        'admin_salary_slips',
        'admin_doc_verify',
        'admin_create_role',
        'admin_role_rbac',
        'admin_leave_policy',
        'supervisor_leave_approvals',
      ];
      return order
        .map((id) => ALL_FEATURES.find((c) => c.id === id))
        .filter((c): c is FeatureCardConfig => Boolean(c));
    }

    return ALL_FEATURES.filter((card) => {
      // These cards are strictly Company Admin only — never show to any other role
      if (card.id === 'admin_attendance_review') return false;
      if (card.id === 'admin_work_images_review') return false;
      if (card.id === 'admin_attendance_query') return false;
      if (card.id === 'admin_assign_tasks') return false;
      if (card.id === 'admin_leave_policy') return false;
      if (card.id === 'admin_add_staff') return false;
      if (card.id === 'admin_workers_list') return false;
      if (card.id === 'admin_site_units') return false;
      if (card.id === 'admin_create_role') return false;
      if (card.id === 'admin_role_rbac') return false;
      if (card.id === 'admin_salary_slips') return false;
      // Document Verify: sirf RBAC 'Document Verify' permission se — koi bhi role
      if (card.id === 'admin_doc_verify') {
        return hasMenuAccess('Document Verify');
      }
      // If card has custom availability function
      if (card.isAvailable) {
        return card.isAvailable(hasMenuAccess, userRole);
      }
      // If card requires specific SQL menu items
      if (card.requiredMenus && card.requiredMenus.length > 0) {
        return card.requiredMenus.some((menu) => hasMenuAccess(menu));
      }
      return false;
    });
  }, [currentUser?.permissions, userRole, hasMenuAccess, isCompanyAdmin]);

  const canAccessPunch =
    !isCompanyAdmin &&
    (hasMenuAccess('Attendance Sheet') || hasMenuAccess('Android Attendance Logs'));

  useEffect(() => {
    if (!isCompanyAdmin && !isSuperAdmin && empCode) {
      hydrateForEmployee(empCode);
    }
  }, [isCompanyAdmin, isSuperAdmin, empCode, hydrateForEmployee]);

  useEffect(() => {
    const normalizedEmp = (empCode || '').trim().toUpperCase();
    if (
      isCompanyAdmin ||
      isSuperAdmin ||
      !normalizedEmp ||
      hydratedForEmp !== normalizedEmp ||
      dashboardDone
    ) {
      return;
    }
    const timer = setTimeout(() => {
      setShowDashboardTutorial(true);
    }, 500);
    return () => clearTimeout(timer);
  }, [isCompanyAdmin, isSuperAdmin, empCode, hydratedForEmp, dashboardDone]);

  const dashboardTutorialSteps = useMemo<DashboardTutorialStep[]>(() => {
    const steps: DashboardTutorialStep[] = [
      {
        id: 'profile_header',
        targetRef: profileHeaderRef,
        icon: 'person-circle-outline',
        accentColor: '#C62828',
        borderRadius: ms(16),
        titleEn: 'Welcome to Your Dashboard',
        titleHi: 'आपके डैशबोर्ड में स्वागत है',
        descEn:
          'Here you can see your name, role, and employee code. Tap your profile anytime to view your Digital ID Card, shift details, or switch language (English / हिंदी).',
        descHi:
          'यहाँ आपका नाम, पद और एम्प्लॉयी कोड दिखता है। अपना डिजिटल आईडी कार्ड, शिफ्ट विवरण देखने या भाषा (English / हिंदी) बदलने के लिए यहाँ टैप करें।',
      },
      {
        id: 'header_actions',
        targetRef: headerActionsRef,
        icon: 'information-circle-outline',
        accentColor: '#2563EB',
        borderRadius: ms(18),
        titleEn: 'Policy Rules & Notifications',
        titleHi: 'उपस्थिति नियम और सूचनाएं',
        descEn:
          'Tap the (i) icon to check Attendance Rules (Present, Half Day, Absent, Onsite/Offsite/WFH & GPS tips). Tap the Bell icon for shift alerts and leave updates.',
        descHi:
          'उपस्थिति नियम (P / HD / A, Onsite/Offsite/WFH और GPS मदद) देखने के लिए (i) आइकन दबाएं। शिफ्ट अलर्ट और छुट्टी अपडेट के लिए घंटी (Bell) आइकन देखें।',
      },
    ];

    if (canAccessPunch) {
      steps.push(
        {
          id: 'punch_dial',
          targetRef: punchDialRef,
          icon: 'finger-print-outline',
          accentColor: '#C62828',
          borderRadius: ms(28),
          titleEn: 'Tap Here for Punch In / Punch Out',
          titleHi: 'पंच इन / पंच आउट के लिए यहाँ टैप करें',
          descEn:
            'Tap the center PUNCH IN circle to mark your daily attendance with live GPS and selfie. Once punched in, swipe left/right on this dial to Start or End your Break!',
          descHi:
            'रोज़ाना उपस्थिति दर्ज करने (लाइव GPS और सेल्फी के साथ) के लिए बीच वाले PUNCH IN बटन पर टैप करें। पंच-इन के बाद, ब्रेक शुरू/समाप्त करने के लिए इस डायल को बाएँ/दाएँ स्वाइप करें!',
        },
        {
          id: 'time_stats',
          targetRef: timeStatsRef,
          icon: 'timer-outline',
          accentColor: '#059669',
          borderRadius: ms(14),
          titleEn: 'Today’s Duty Time Summary',
          titleHi: 'आज की ड्यूटी का समय',
          descEn:
            'Track your live In Time, Out Time, and Total Working Hours right here so you never miss your full shift duration.',
          descHi:
            'यहाँ आपका आज का इन-टाइम, आउट-टाइम और कुल काम के घंटे लाइव दिखते हैं, ताकि आपकी शिफ्ट पूरी होने का सही हिसाब रहे।',
        }
      );
    }

    const hasMonthlyInPrimary = visibleCards
      .slice(0, 3)
      .some((c) => c.targetScreen === 'MonthlyCalendar');

    if (hasMonthlyInPrimary) {
      steps.push({
        id: 'monthly_attendance',
        targetRef: monthlyAttendanceIconRef,
        icon: 'calendar-outline',
        accentColor: '#D97706',
        borderRadius: ms(16),
        titleEn: 'Monthly Attendance Icon',
        titleHi: 'मासिक उपस्थिति (Monthly Attendance) आइकन',
        descEn:
          'Tap this Attendance icon in the bottom bar to open your Monthly Calendar. It shows Present (Green), Half Day (Amber), Absent (Red), Holidays, and daily punch-in/out logs.',
        descHi:
          'अपना मासिक कैलेंडर देखने के लिए नीचे दिए गए इस उपस्थिति (Attendance) आइकन पर टैप करें। इसमें Present (हरा), Half Day (पीला), Absent (लाल), छुट्टियाँ और रोज़ के पंच लॉग दिखते हैं।',
      });
    }

    if (visibleCards.length > 0) {
      const hasExtra = visibleCards.length > 3;
      steps.push({
        id: 'bottom_bar',
        targetRef: bottomBarRef,
        icon: 'apps-outline',
        accentColor: '#7C3AED',
        borderRadius: ms(24),
        titleEn: hasExtra ? 'Leave & More Features' : 'Quick Access Modules',
        titleHi: hasExtra ? 'छुट्टी और अन्य सुविधाएं' : 'त्वरित सुविधाएं',
        descEn: hasExtra
          ? 'Use the bottom bar to check Leave Balance & Apply Leave, and tap "More" to access KYC Documents, Work Proof Photos, Site Audit, and Emergency Contacts.'
          : 'Use these bottom bar icons to quickly open your Attendance Calendar and Leave requests.',
        descHi: hasExtra
          ? 'नीचे दिए गए बार से छुट्टी के लिए आवेदन करें और KYC दस्तावेज़, कार्य फ़ोटो, साइट ऑडिट व अन्य विकल्प खोलने के लिए "और (More)" पर टैप करें।'
          : 'नीचे दिए गए आइकनों से आप उपस्थिति कैलेंडर और छुट्टी की जानकारी तुरंत देख सकते हैं।',
      });
    }

    return steps;
  }, [canAccessPunch, visibleCards]);

  const stickyCompanyDetailsHeader =
    !isCompanyAdmin && (assignedUnitName || companyName)
      ? (() => {
          const cityLine =
            [assignedUnitCity, assignedUnitState].filter(Boolean).join(', ') ||
            [companyCity, companyState].filter(Boolean).join(', ');
          const dash = '—';
          const cells = [
            { icon: 'briefcase-outline', label: isHindi ? 'शिफ्ट' : 'Shift', value: branchInfo?.shift || dash },
            { icon: 'log-in-outline', label: isHindi ? 'शिफ्ट समय' : 'Shift Time', value: branchInfo?.time || dash },
            { icon: 'hourglass-outline', label: isHindi ? 'ड्यूटी घंटे' : 'Duty Hours', value: branchInfo?.hours || dash },
            { icon: 'people-outline', label: isHindi ? 'पद' : 'Designation', value: currentUser?.designation || (currentUser as any)?.role || dash },
            { icon: 'pricetag-outline', label: isHindi ? 'यूनिट कोड' : 'Unit Code', value: branchInfo?.unitCode || dash },
            { icon: 'navigate-outline', label: isHindi ? 'शहर / क्षेत्र' : 'City / Region', value: cityLine || dash },
          ];
          return (
            <View
              style={{
                zIndex: isBranchOpen ? 45 : 20,
              }}
            >
              {isBranchOpen && (
                <TouchableOpacity
                  activeOpacity={1}
                  onPress={() => setIsBranchOpen(false)}
                  style={{
                    position: 'absolute',
                    top: -2000,
                    bottom: -2000,
                    left: -2000,
                    right: -2000,
                    zIndex: 1,
                  }}
                />
              )}
              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1,
                  borderColor: isBranchOpen ? 'rgba(198,40,40,0.30)' : 'rgba(229, 231, 235, 0.95)',
                  borderRadius: ms(14),
                  elevation: 3,
                  shadowColor: '#0F172A',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.06,
                  shadowRadius: 6,
                  position: 'relative',
                  zIndex: 60,
                }}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    const next = !isBranchOpen;
                    setIsBranchOpen(next);
                    if (next) loadBranchInfo();
                  }}
                  style={{
                    paddingVertical: ms(10),
                    paddingHorizontal: ms(12),
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: ms(8),
                  }}
                >
                  <View
                    style={{
                      width: ms(30),
                      height: ms(30),
                      borderRadius: ms(9),
                      backgroundColor: '#FCE8E8',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="business-outline" size={ms(16)} color="#C62828" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: ms(12), fontWeight: '700', color: '#111827' }} numberOfLines={1}>
                      {assignedUnitName || companyName}
                    </Text>
                    {cityLine ? (
                      <Text style={{ fontSize: ms(10.5), fontWeight: '500', color: '#6B7280', marginTop: ms(1) }} numberOfLines={1}>
                        {cityLine}
                      </Text>
                    ) : null}
                  </View>
                  {companyName && assignedUnitName && companyName !== assignedUnitName ? (
                    <View
                      style={{
                        backgroundColor: '#FCE8E8',
                        paddingVertical: ms(4),
                        paddingHorizontal: ms(10),
                        borderRadius: 999,
                        maxWidth: '38%',
                      }}
                    >
                      <Text style={{ fontSize: ms(10), fontWeight: '800', color: '#C62828' }} numberOfLines={1}>
                        {companyName}
                      </Text>
                    </View>
                  ) : null}
                  <View
                    style={{
                      width: ms(22),
                      height: ms(22),
                      borderRadius: ms(11),
                      backgroundColor: '#FCE8E8',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name={isBranchOpen ? 'chevron-down' : 'chevron-up'} size={ms(14)} color="#C62828" />
                  </View>
                </TouchableOpacity>

                {isBranchOpen && (
                  <View
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: '100%',
                      marginBottom: ms(6),
                      backgroundColor: '#FFFFFF',
                      borderWidth: 1,
                      borderColor: 'rgba(198,40,40,0.30)',
                      borderRadius: ms(14),
                      paddingHorizontal: ms(8),
                      paddingTop: ms(8),
                      paddingBottom: ms(10),
                      elevation: 14,
                      shadowColor: '#7F1D1D',
                      shadowOffset: { width: 0, height: -6 },
                      shadowOpacity: 0.14,
                      shadowRadius: 14,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(6), paddingHorizontal: ms(4), paddingBottom: ms(6), marginBottom: ms(2), borderBottomWidth: 1, borderBottomColor: '#F3F4F6' }}>
                      <Ionicons name="information-circle-outline" size={ms(14)} color="#C62828" />
                      <Text style={{ flex: 1, fontSize: ms(11.5), fontWeight: '800', color: '#111827' }} numberOfLines={1}>
                        {isHindi ? 'शाखा और शिफ्ट विवरण' : 'Branch & Shift Details'}
                      </Text>
                    </View>
                    {branchLoading && !branchInfo ? (
                      <View style={{ paddingVertical: ms(14), alignItems: 'center' }}>
                        <ActivityIndicator size="small" color="#C62828" />
                      </View>
                    ) : (
                      <>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                          {cells.map((cell) => (
                            <View
                              key={cell.label}
                              style={{ width: '50%', flexDirection: 'row', alignItems: 'center', gap: ms(7), paddingHorizontal: ms(4), paddingVertical: ms(6) }}
                            >
                              <View
                                style={{
                                  width: ms(26),
                                  height: ms(26),
                                  borderRadius: ms(8),
                                  backgroundColor: '#FCE8E8',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Ionicons name={cell.icon} size={ms(13)} color="#C62828" />
                              </View>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={{ fontSize: ms(9.5), fontWeight: '600', color: '#9CA3AF' }} numberOfLines={1}>
                                  {cell.label}
                                </Text>
                                <Text
                                  style={{ fontSize: ms(12), fontWeight: '700', color: '#262B36', marginTop: ms(1) }}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.75}
                                >
                                  {cell.value}
                                </Text>
                              </View>
                            </View>
                          ))}
                        </View>
                        {branchInfo?.address ? (
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: ms(6),
                              backgroundColor: '#F6F7F9',
                              borderRadius: ms(10),
                              paddingHorizontal: ms(10),
                              paddingVertical: ms(7),
                              marginTop: ms(4),
                            }}
                          >
                            <Ionicons name="location-outline" size={ms(13)} color="#C62828" />
                            <Text style={{ flex: 1, fontSize: ms(11), fontWeight: '500', color: '#4B5563' }} numberOfLines={2}>
                              {branchInfo.address}
                            </Text>
                          </View>
                        ) : null}
                      </>
                    )}
                  </View>
                )}
              </View>
            </View>
          );
        })()
      : null;

  return (
    <View style={{ flex: 1, backgroundColor: '#F8FAFC', overflow: 'hidden' }}>
      <AppScreenContainer
        scrollable
        edges={['top', 'left', 'right']}
        backgroundColor="transparent"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[brandColor, '#C62828']}
            tintColor={brandColor}
            progressBackgroundColor="#FFFFFF"
          />
        }
        contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom + ms(16), ms(24)) }]}
      >
      {/* Balanced Light-Blush Hero Banner (Reference Design, Full Width Edge-to-Edge) */}
      <View
        style={{
          position: 'relative',
          marginHorizontal: -spacing.md,
          marginTop: -spacing.xs,
          backgroundColor: activeScene.bgTint,
          borderTopWidth: 1.5,
          borderTopColor: 'rgba(198, 40, 40, 0.18)',
          paddingHorizontal: spacing.md,
          paddingTop: ms(14),
          paddingBottom: ms(34),
          overflow: 'hidden',
        }}
      >
        {/* Hero Foreground Content */}
        <View style={{ position: 'relative', zIndex: 3 }}>
          {/* Top Row: Larger Avatar (No Badge) + Greeting + Properly Aligned Bell & Logout */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: ms(10) }}>
            <View ref={profileHeaderRef} collapsable={false} style={{ flex: 1, marginRight: ms(10) }}>
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', gap: ms(12) }}
              onPress={() => {
                if (!isCompanyAdmin && !isSuperAdmin) {
                  navigate('ProfileTab');
                }
              }}
              activeOpacity={isCompanyAdmin || isSuperAdmin ? 1 : 0.75}
              disabled={isCompanyAdmin || isSuperAdmin}
              accessibilityLabel={
                isSuperAdmin
                  ? 'Super Administrator'
                  : isCompanyAdmin
                  ? 'Company Administrator'
                  : 'View Profile'
              }
            >
              <View
                style={[
                  styles.avatarCircle,
                  {
                    width: ms(54),
                    height: ms(54),
                    borderRadius: ms(27),
                    backgroundColor: '#C62828',
                    borderWidth: 2.5,
                    borderColor: '#FFFFFF',
                    overflow: 'hidden',
                  },
                ]}
              >
                {currentUser?.avatarUrl && !dashboardAvatarError && apiClient.getImageSource(currentUser.avatarUrl) ? (
                  <Image
                    source={apiClient.getImageSource(currentUser.avatarUrl)!}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                    onError={() => setDashboardAvatarError(true)}
                  />
                ) : (
                  <Text style={[styles.avatarInitials, { fontSize: ms(18) }]}>
                    {employeeName.substring(0, 2).toUpperCase()}
                  </Text>
                )}
              </View>

              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: ms(12), fontWeight: '700', color: '#C62828', lineHeight: ms(15) }}>
                  {activeScene.greeting}
                </Text>
                <Text style={{ fontSize: ms(18), fontWeight: '800', fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }), color: '#111827', lineHeight: ms(22) }} numberOfLines={1}>
                  {employeeName}
                </Text>
                <Text style={{ fontSize: ms(11.5), fontWeight: '600', color: '#4B5563', marginTop: ms(2) }} numberOfLines={1}>
                  {currentUser?.role || 'Staff'} • {currentUser?.empCode || currentUser?.username || ''}
                </Text>
              </View>
            </TouchableOpacity>
            </View>

            <View ref={headerActionsRef} collapsable={false} style={{ flexDirection: 'row', alignItems: 'center', gap: ms(6), flexShrink: 0, zIndex: 5 }}>
              <TouchableOpacity
                style={[styles.bellButton, { width: ms(34), height: ms(34), borderRadius: ms(17), backgroundColor: '#FFFFFF', borderColor: '#F2C6C6' }]}
                onPress={() => setPolicyInfoModalVisible(true)}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Attendance Policy Info"
              >
                <Ionicons name="information-circle" size={ms(19)} color="#C62828" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.bellButton, { width: ms(34), height: ms(34), borderRadius: ms(17), backgroundColor: '#FFFFFF', borderColor: '#F2C6C6' }]}
                onPress={() => navigate('Notifications')}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="View Notifications"
              >
                <AppIcon name="bell" size={ms(17)} color="#334155" />
                {unreadCount > 0 && (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.logoutButton, { width: ms(34), height: ms(34), borderRadius: ms(17), backgroundColor: '#FFFFFF', borderColor: '#F2C6C6' }]}
                onPress={() => setLogoutModalVisible(true)}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Sign Out"
              >
                <AppIcon name="logout" size={ms(17)} color="#EF4444" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Aligned Row: Motto + Shift Pill (Left) & Sunrise/Workspace Illustration (Right) */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: ms(8),
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: ms(11.5),
                  fontWeight: '500',
                  color: '#4B5563',
                  lineHeight: ms(16),
                  marginBottom: ms(8),
                }}
                numberOfLines={2}
              >
                {activeScene.motto}
              </Text>

              <TouchableOpacity
                onPress={cycleShiftScene}
                activeOpacity={0.8}
                style={{
                  alignSelf: 'flex-start',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: ms(6),
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1,
                  borderColor: '#F2C6C6',
                  paddingVertical: ms(6),
                  paddingHorizontal: ms(11),
                  borderRadius: 999,
                  elevation: 2,
                  shadowColor: '#C62828',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.08,
                  shadowRadius: 6,
                }}
              >
                <Ionicons name={activeScene.icon} size={ms(14)} color={activeScene.orbColor} />
                <Text style={{ fontSize: ms(11), fontWeight: '700', color: '#111827' }} numberOfLines={1}>
                  {activeScene.pill}
                  {latestPunch && !latestPunch.out_time ? (isHindi ? ' • पंच इन' : ' • Active') : ''}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Inline Right Sunrise & Workspace Illustration */}
            <Animated.View
              pointerEvents="none"
              style={{
                width: ms(108),
                height: ms(72),
                flexShrink: 0,
                transform: [{ scale: sceneScaleAnim }],
              }}
            >
              <View
                style={{
                  position: 'absolute',
                  right: ms(10),
                  top: 0,
                  width: ms(46),
                  height: ms(46),
                  borderRadius: ms(23),
                  backgroundColor: activeScene.haloColor,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: ms(26),
                    height: ms(26),
                    borderRadius: ms(13),
                    backgroundColor: activeScene.orbColor,
                    opacity: 0.92,
                  }}
                />
              </View>
              {/* Fluffy 3-Bump Cloud overlapping Sun (Compact, shifted left) */}
              <View
                style={{
                  position: 'absolute',
                  right: ms(34),
                  top: ms(24),
                  width: ms(34),
                  height: ms(10),
                  borderRadius: ms(5),
                  backgroundColor: 'rgba(255, 255, 255, 0.96)',
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  right: ms(50),
                  top: ms(18),
                  width: ms(14),
                  height: ms(14),
                  borderRadius: ms(7),
                  backgroundColor: 'rgba(255, 255, 255, 0.96)',
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  right: ms(41),
                  top: ms(14),
                  width: ms(16),
                  height: ms(16),
                  borderRadius: ms(8),
                  backgroundColor: 'rgba(255, 255, 255, 0.96)',
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  right: ms(33),
                  top: ms(19),
                  width: ms(11),
                  height: ms(11),
                  borderRadius: ms(5.5),
                  backgroundColor: 'rgba(255, 255, 255, 0.96)',
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  right: ms(2),
                  bottom: ms(2),
                  width: ms(84),
                  height: ms(4),
                  borderRadius: ms(2),
                  backgroundColor: 'rgba(198, 40, 40, 0.22)',
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  right: ms(30),
                  bottom: ms(6),
                  width: ms(32),
                  height: ms(20),
                  borderRadius: ms(3),
                  backgroundColor: 'rgba(30, 41, 59, 0.85)',
                  padding: ms(3),
                }}
              >
                <View style={{ flex: 1, borderRadius: ms(1.5), backgroundColor: '#FFFFFF' }} />
              </View>
              <View
                style={{
                  position: 'absolute',
                  right: ms(14),
                  bottom: ms(6),
                  width: ms(9),
                  height: ms(11),
                  borderRadius: ms(2),
                  backgroundColor: 'rgba(198, 40, 40, 0.78)',
                }}
              />
            </Animated.View>
          </View>
        </View>

        {/* Soft Concave Bottom Curve (.hero-banner::after — exact arch across full width) */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: -winWidth * 1.7,
            bottom: -(winWidth * 4.4 - ms(24)),
            width: winWidth * 4.4,
            height: winWidth * 4.4,
            borderRadius: winWidth * 2.2,
            backgroundColor: '#F8FAFC',
            borderWidth: 1.5,
            borderColor: 'rgba(198, 40, 40, 0.22)',
            zIndex: 2,
          }}
        />
      </View>

        {/* Company identity card (Admin only) */}
        {isCompanyAdmin && (() => {
          const cityLine = [companyCity, companyState].filter(Boolean).join(', ');
          const officeLine = `${companyLocation || '—'}${companyPin ? ` (${companyPin})` : ''}`;
          return (
            <View
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: ms(22),
                borderWidth: 1,
                borderColor: 'rgba(198,40,40,0.16)',
                padding: ms(14),
                marginTop: ms(4),
                overflow: 'hidden',
                shadowColor: '#7F1D1D',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.09,
                shadowRadius: 14,
                elevation: 4,
              }}
            >
              {/* decorative bubbles + building illustration */}
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
                <View style={{ position: 'absolute', top: -ms(46), right: -ms(36), width: ms(140), height: ms(140), borderRadius: ms(70), backgroundColor: '#FCE8E8' }} />
                <View style={{ position: 'absolute', top: ms(70), right: ms(92), width: ms(12), height: ms(12), borderRadius: ms(6), backgroundColor: 'rgba(198,40,40,0.16)' }} />
                <View style={{ position: 'absolute', bottom: -ms(22), left: -ms(18), width: ms(64), height: ms(64), borderRadius: ms(32), borderWidth: 1.5, borderColor: 'rgba(198,40,40,0.14)' }} />
                <View style={{ position: 'absolute', top: ms(14), right: ms(14), alignItems: 'center' }}>
                  <Ionicons name="business" size={ms(42)} color="rgba(198,40,40,0.22)" />
                </View>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(12), paddingRight: ms(54) }}>
                <View
                  style={{
                    width: ms(50),
                    height: ms(50),
                    borderRadius: ms(16),
                    backgroundColor: '#C62828',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 3,
                    borderColor: '#FCE8E8',
                  }}
                >
                  <Text style={{ fontSize: ms(18), fontWeight: '800', fontFamily: HEADING_FONT, color: '#FFFFFF' }}>
                    {String(companyName || 'C').trim().charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: ms(11), fontWeight: '700', color: '#6B7280', letterSpacing: 0.4, textTransform: 'uppercase' }}>
                    {isHindi ? 'आपकी कंपनी' : 'Your Company'}
                  </Text>
                  <Text
                    style={{ fontSize: ms(18), fontWeight: '800', fontFamily: HEADING_FONT, color: '#111827', lineHeight: ms(22) }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {companyName}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(6), marginTop: ms(4) }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(4), backgroundColor: '#FCE8E8', borderRadius: 999, paddingHorizontal: ms(8), paddingVertical: ms(3) }}>
                      <Ionicons name="pricetag-outline" size={ms(10)} color="#C62828" />
                      <Text style={{ fontSize: ms(10.5), fontWeight: '800', color: '#C62828' }}>{companyCode || '—'}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(4), backgroundColor: '#DCFCE7', borderRadius: 999, paddingHorizontal: ms(8), paddingVertical: ms(3) }}>
                      <View style={{ width: ms(6), height: ms(6), borderRadius: ms(3), backgroundColor: '#16A34A' }} />
                      <Text style={{ fontSize: ms(10.5), fontWeight: '800', color: '#15803D' }}>{isHindi ? 'सक्रिय' : 'Active'}</Text>
                    </View>
                  </View>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: ms(8), marginTop: ms(14) }}>
                {[
                  { icon: 'location-outline', label: isHindi ? 'मुख्य कार्यालय' : 'Head Office', value: officeLine },
                  { icon: 'navigate-outline', label: isHindi ? 'शहर और क्षेत्र' : 'City & Region', value: cityLine || '—' },
                ].map((it) => (
                  <View
                    key={it.label}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: ms(8), backgroundColor: '#F6F7F9', borderRadius: ms(14), paddingHorizontal: ms(10), paddingVertical: ms(9) }}
                  >
                    <View style={{ width: ms(28), height: ms(28), borderRadius: ms(9), backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={it.icon} size={ms(14)} color="#C62828" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: ms(9.5), fontWeight: '700', color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.3 }} numberOfLines={1}>
                        {it.label}
                      </Text>
                      <Text style={{ fontSize: ms(12), fontWeight: '700', color: '#111827', marginTop: ms(1) }} numberOfLines={1}>
                        {it.value}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          );
        })()}

        {/* Enterprise overview: today's attendance strip + 4 stat tiles (Admin only) */}
        {isCompanyAdmin && (() => {
          const punched = adminTodayPunchedCount;
          const attPct =
            punched !== null && adminWorkersCount > 0
              ? Math.min(100, Math.round((punched / adminWorkersCount) * 100))
              : null;
          const tiles = [
            {
              key: 'units',
              icon: 'location-outline',
              value: String(adminUnitsCount),
              label: isHindi ? 'यूनिट्स' : 'Units',
              sub: isHindi ? 'सक्रिय साइट्स' : 'Active Sites',
              onPress: () => navigate('SiteUnits'),
            },
            {
              key: 'workers',
              icon: 'people-outline',
              value: String(adminWorkersCount),
              label: isHindi ? 'कर्मचारी' : 'Workers',
              sub: isHindi ? 'तैनात स्टाफ' : 'Deployed Staff',
              onPress: () => navigate('WorkersList'),
            },
            {
              key: 'punched',
              icon: 'finger-print-outline',
              value: punched !== null ? String(punched) : '—',
              label: isHindi ? 'आज पंच' : 'Punched',
              sub: isHindi ? 'पंच फ़ोटो देखें' : 'View punch photos',
              onPress: () => navigate('CompanyAttendanceReview'),
            },
            {
              key: 'photos',
              icon: 'images-outline',
              value: adminTodayWorkPhotosCount !== null ? String(adminTodayWorkPhotosCount) : '—',
              label: isHindi ? 'कार्य फ़ोटो' : 'Work Photos',
              sub: isHindi ? 'प्रमाण देखें' : 'View proofs',
              onPress: () => navigate('CompanyWorkImagesReview'),
            },
          ];
          return (
            <View style={{ marginTop: ms(16) }}>
              <Text style={{ fontSize: ms(15), fontWeight: '800', fontFamily: HEADING_FONT, color: '#111827', marginBottom: ms(10) }}>
                {isHindi ? 'कंपनी सारांश' : 'Enterprise Overview'}
              </Text>

              {/* Today's attendance strip */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => navigate('CompanyAttendanceReview')}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: ms(10),
                  backgroundColor: '#C62828',
                  borderRadius: ms(16),
                  paddingHorizontal: ms(12),
                  paddingVertical: ms(9),
                  marginBottom: ms(8),
                  overflow: 'hidden',
                }}
              >
                <View pointerEvents="none" style={{ position: 'absolute', top: -ms(30), right: -ms(20), width: ms(100), height: ms(100), borderRadius: ms(50), backgroundColor: 'rgba(255,255,255,0.10)' }} />
                <View pointerEvents="none" style={{ position: 'absolute', bottom: -ms(26), right: ms(70), width: ms(54), height: ms(54), borderRadius: ms(27), borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.18)' }} />
                <View style={{ width: ms(40), height: ms(40), borderRadius: ms(20), backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: ms(12), fontWeight: '800', fontFamily: HEADING_FONT, color: '#FFFFFF' }}>
                    {attPct !== null ? `${attPct}%` : '—'}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: ms(13.5), fontWeight: '800', color: '#FFFFFF' }} numberOfLines={1}>
                    {isHindi ? 'आज की उपस्थिति' : "Today's Attendance"}
                  </Text>
                  <Text style={{ fontSize: ms(11), fontWeight: '600', color: 'rgba(255,255,255,0.85)', marginTop: ms(1) }} numberOfLines={1}>
                    {punched !== null
                      ? isHindi
                        ? `${adminWorkersCount} में से ${punched} ने पंच किया`
                        : `${punched} of ${adminWorkersCount} staff punched in`
                      : isHindi
                      ? 'लाइव पंच लोड हो रहे हैं'
                      : 'Loading live punches'}
                  </Text>
                  <View style={{ height: ms(5), borderRadius: ms(3), backgroundColor: 'rgba(255,255,255,0.25)', marginTop: ms(7), overflow: 'hidden' }}>
                    <View style={{ width: `${attPct ?? 0}%`, height: '100%', borderRadius: ms(3), backgroundColor: '#FFFFFF' }} />
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={ms(18)} color="#FFFFFF" />
              </TouchableOpacity>

              {/* 4 equal square stat tiles in one row (all grow together if text/number is large) */}
              {(() => {
                const GAP = ms(8);
                // Width that shows exactly 3 tiles at a time (screen content padding = spacing.md on both sides)
                const fitW = Math.floor((winWidth - spacing.md * 2 - GAP * 2) / 3);
                // Width the content really needs: grows with system font size and the longest number
                const longest = Math.max(...tiles.map((t) => t.value.length), 1);
                const fs = Math.max(1, winFontScale || 1);
                const needW = Math.ceil(Math.max(ms(74) * fs, ms(16) * fs * 0.62 * longest + ms(16)));
                // All tiles share one size: square, and never squeezed below what the content needs
                const tileW = Math.max(fitW, needW);
                const trackW = ms(56);
                const visibleRatio = Math.min(1, overviewScroll.layout / Math.max(overviewScroll.content, 1));
                const thumbW = Math.max(ms(14), Math.round(trackW * visibleRatio));
                const maxX = Math.max(overviewScroll.content - overviewScroll.layout, 1);
                const thumbX = Math.round((trackW - thumbW) * Math.min(1, Math.max(0, overviewScroll.x / maxX)));
                return (
                  <>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    scrollEventThrottle={16}
                    onScroll={(e) => {
                      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                      setOverviewScroll({ x: contentOffset.x, content: contentSize.width, layout: layoutMeasurement.width });
                    }}
                    onContentSizeChange={(w) => setOverviewScroll((prev) => (prev.content === w ? prev : { ...prev, content: w }))}
                    onLayout={(e) => {
                      const w = e.nativeEvent.layout.width;
                      setOverviewScroll((prev) => (prev.layout === w ? prev : { ...prev, layout: w }));
                    }}
                    contentContainerStyle={{ flexDirection: 'row', alignItems: 'stretch', gap: GAP, paddingBottom: ms(4) }}
                  >
                    {tiles.map((tile) => (
                      <TouchableOpacity
                        key={tile.key}
                        activeOpacity={0.85}
                        onPress={tile.onPress}
                        accessibilityLabel={`${tile.label}: ${tile.value}`}
                        style={{
                          width: tileW,
                          minHeight: tileW,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: '#FFFFFF',
                          borderRadius: ms(14),
                          borderWidth: 1,
                          borderColor: 'rgba(198,40,40,0.14)',
                          paddingHorizontal: ms(4),
                          paddingVertical: ms(8),
                          shadowColor: '#7F1D1D',
                          shadowOffset: { width: 0, height: 3 },
                          shadowOpacity: 0.06,
                          shadowRadius: 8,
                          elevation: 2,
                        }}
                      >
                        <View
                          style={{
                            width: Math.round(tileW * 0.34),
                            height: Math.round(tileW * 0.34),
                            borderRadius: Math.round(tileW * 0.11),
                            backgroundColor: '#FCE8E8',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Ionicons name={tile.icon} size={Math.round(tileW * 0.19)} color="#C62828" />
                        </View>
                        <Text
                          style={{ fontSize: ms(16), fontWeight: '800', fontFamily: HEADING_FONT, color: '#111827', marginTop: ms(5), textAlign: 'center' }}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.6}
                        >
                          {tile.value}
                        </Text>
                        <Text
                          style={{ fontSize: ms(9.5), fontWeight: '600', color: '#6B7280', textAlign: 'center', marginTop: ms(1) }}
                          numberOfLines={2}
                        >
                          {tile.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  {/* Scroll indicator (crimson thumb moves with the swipe) */}
                  {visibleRatio < 1 && (
                    <View style={{ alignItems: 'center', marginTop: ms(6) }}>
                      <View style={{ width: trackW, height: ms(4), borderRadius: ms(2), backgroundColor: '#F2C6C6', overflow: 'hidden' }}>
                        <View style={{ position: 'absolute', left: thumbX, width: thumbW, height: '100%', borderRadius: ms(2), backgroundColor: '#C62828' }} />
                      </View>
                    </View>
                  )}
                  </>
                );
              })()}
            </View>
          );
        })()}

        {/* Company Admin modules: red-theme icon cards (admins get no bottom tab bar) */}
        {isCompanyAdmin && visibleCards.length > 0 && (() => {
          const ADMIN_ICONS: Record<string, string> = {
            SiteUnits: 'location-outline',
            AddStaff: 'person-add-outline',
            WorkersList: 'people-outline',
            CompanyAttendanceReview: 'camera-outline',
            CompanyWorkImagesReview: 'images-outline',
            AdminSalarySlip: 'cash-outline',
            DocumentVerify: 'shield-checkmark-outline',
            CreateRole: 'key-outline',
            RolePermissions: 'lock-closed-outline',
            LeavePolicy: 'calendar-outline',
            LeaveApproval: 'checkmark-done-outline',
            AttendanceQueryAdmin: 'document-text-outline',
            AssignedTasks: 'checkbox-outline',
          };
          const ADMIN_TITLES: Record<string, [string, string]> = {
            SiteUnits: ['Site Units', 'साइट यूनिट्स'],
            AddStaff: ['Add Worker', 'कर्मचारी जोड़ें'],
            WorkersList: ['Workers', 'कर्मचारी सूची'],
            CompanyAttendanceReview: ['Punch Photos', 'पंच फ़ोटो'],
            CompanyWorkImagesReview: ['Work Photos', 'कार्य फ़ोटो'],
            AttendanceQueryAdmin: ['Query Review', 'क्वेरी समीक्षा'],
            AssignedTasks: ['Assign Tasks', 'कार्य आवंटन'],
            AdminSalarySlip: ['Salary Slip', 'सैलरी स्लिप'],
            DocumentVerify: ['Doc Verify', 'दस्तावेज़ सत्यापन'],
            CreateRole: ['Create Role', 'भूमिका बनाएं'],
            RolePermissions: ['Permissions', 'अनुमतियाँ'],
            LeavePolicy: ['Leave Policy', 'छुट्टी नीति'],
            LeaveApproval: ['Approvals', 'छुट्टी स्वीकृति'],
          };
          // Same tile look as the employee bottom tab bar: pink rounded tile + crimson icon + label below
          const COLS = 3;
          const adminTile = Math.min(ms(58), Math.floor((winWidth - ms(32) - ms(24)) / COLS) - ms(14));
          const adminTileH = Math.round(adminTile * 0.92);
          const adminTileR = Math.round(adminTile * 0.3);
          const adminIcon = Math.min(ms(26), Math.round(adminTile * 0.48));
          return (
            <View style={{ marginTop: ms(16), marginBottom: ms(8) }}>
              <Text style={{ fontSize: ms(15), fontWeight: '800', fontFamily: HEADING_FONT, color: '#111827', marginBottom: ms(10) }}>
                {isHindi ? 'एडमिन मॉड्यूल' : 'Admin Modules'}
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  backgroundColor: '#FFF5F5',
                  borderWidth: 1,
                  borderColor: 'rgba(198, 40, 40, 0.16)',
                  borderRadius: ms(24),
                  paddingVertical: ms(10),
                  paddingHorizontal: ms(6),
                  rowGap: ms(12),
                }}
              >
                {visibleCards.map((card) => {
                  const ttl = ADMIN_TITLES[card.targetScreen];
                  return (
                    <TouchableOpacity
                      key={`admin-card-${card.id}`}
                      activeOpacity={0.75}
                      onPress={() => navigate(card.targetScreen)}
                      accessibilityLabel={card.title}
                      style={{ width: `${100 / COLS}%`, alignItems: 'center' }}
                    >
                      <View
                        style={{
                          width: adminTile,
                          height: adminTileH,
                          borderRadius: adminTileR,
                          backgroundColor: '#FCE8E8',
                          borderWidth: 1,
                          borderColor: 'rgba(198, 40, 40, 0.14)',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name={ADMIN_ICONS[card.targetScreen] || 'apps-outline'} size={adminIcon} color="#C62828" />
                      </View>
                      <Text
                        style={{
                          fontSize: ms(10.5),
                          fontWeight: '700',
                          color: '#4B5563',
                          marginTop: ms(5),
                          textAlign: 'center',
                          paddingHorizontal: ms(2),
                        }}
                        numberOfLines={2}
                      >
                        {ttl ? (isHindi ? ttl[1] : ttl[0]) : card.title}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        })()}

        {/* Syncing indicator */}
        {loading && !refreshing && (
          <View style={styles.syncBanner}>
            <ActivityIndicator size="small" color={brandColor} />
            <Text style={styles.syncBannerText}>
              {isHindi ? 'लाइव रिकॉर्ड अपडेट हो रहे हैं...' : 'Updating live records...'}
            </Text>
          </View>
        )}

        {/* Employee Clock, Circular Punch Button & 3-Column Time Stats (No card box) */}
        {canAccessPunch && !isCompanyAdmin && (
          <View style={{ marginBottom: ms(14) }}>
            <View style={styles.clockSection}>
              <Text
                style={[
                  styles.digitalTime,
                  {
                    fontSize: ms(22),
                    fontWeight: '900',
                    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
                    color: '#111827',
                  },
                ]}
              >
                {new Date().toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                })}
              </Text>
              <Text style={styles.dateText}>
                {new Date().toLocaleDateString('en-US', {
                  month: 'short',
                  day: '2-digit',
                  year: 'numeric',
                })}{' '}
                {' \u2022 '}{new Date().toLocaleDateString('en-US', { weekday: 'long' })}
              </Text>
            </View>

            {/* Center Stage: Both dials stay mounted; swipe morphs one down to the side and the other up to center */}
            <View ref={punchDialRef} collapsable={false} style={{ width: '100%', alignItems: 'center', marginBottom: ms(14) }}>
            <Animated.View
              {...(punchInfo.isDutyActive ? dialPanResponder.panHandlers : {})}
              style={{
                width: '100%',
                height: ms(225),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {/* PUNCH DIAL (morphs from center scale 1 -> left side scale 0.34) */}
              <Animated.View
                style={{
                  position: 'absolute',
                  transform: [
                    {
                      translateX: dialProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -ms(136)],
                      }),
                    },
                    {
                      scale: dialProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1, 0.34],
                      }),
                    },
                  ],
                  opacity: dialProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 0.88],
                  }),
                }}
              >
              {(() => {
                const hMatch = String(workingHoursTimer || '').match(/(\d+)h\s*(\d+)m/);
                const elapsedHrs = hMatch ? Number(hMatch[1]) + Number(hMatch[2]) / 60 : 0;
                const filledCount = punchInfo.isDutyActive
                  ? Math.min(12, Math.max(1, Math.ceil(elapsedHrs)))
                  : 0;

                let startSeg = 0;
                const inMatch = String(punchInfo.inTime || '').match(/(\d{1,2}):(\d{2})/);
                if (inMatch) {
                  startSeg = Number(inMatch[1]) % 12;
                }

                const ringSize = ms(204);
                const innerSize = ms(150);

                const polarToCartesian = (cx: number, cy: number, r: number, deg: number) => {
                  const rad = ((deg - 90) * Math.PI) / 180;
                  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
                };
                const describeArc = (cx: number, cy: number, r: number, sDeg: number, eDeg: number) => {
                  const start = polarToCartesian(cx, cy, r, eDeg);
                  const end = polarToCartesian(cx, cy, r, sDeg);
                  const large = eDeg - sDeg <= 180 ? '0' : '1';
                  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${large} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
                };

                let svgPaths = '';
                const step = 360 / 12;
                const gap = 3.5;
                for (let i = 0; i < 12; i++) {
                  const sDeg = i * step + gap / 2;
                  const eDeg = (i + 1) * step - gap / 2;
                  const d = describeArc(117, 117, 100, sDeg, eDeg);
                  const offsetIdx = (i - startSeg + 12) % 12;
                  const isFilled = punchInfo.isDutyActive && offsetIdx < filledCount;
                  svgPaths += `<path d="${d}" fill="none" stroke="${isFilled ? '#C62828' : '#DCE2EC'}" stroke-width="14" stroke-linecap="butt" />`;
                }

                const ringHtml = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no"/><style>*{margin:0;padding:0}html,body{width:100%;height:100%;background:transparent;overflow:hidden}svg{width:100%;height:100%;display:block}</style></head><body><svg viewBox="0 0 234 234">${svgPaths}</svg></body></html>`;

                return (
                  <View
                    style={{
                      width: ringSize,
                      height: ringSize,
                      borderRadius: ringSize / 2,
                      backgroundColor: '#EEF1F6',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative',
                    }}
                  >
                    <View
                      pointerEvents="none"
                      style={{ position: 'absolute', width: ringSize, height: ringSize }}
                    >
                      <WebViewComponent
                        originWhitelist={['*']}
                        source={{ html: ringHtml }}
                        style={{ width: ringSize, height: ringSize, backgroundColor: 'transparent' }}
                        scrollEnabled={false}
                        androidLayerType="hardware"
                      />
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.innerPunchBtn,
                        {
                          width: innerSize,
                          height: innerSize,
                          borderRadius: innerSize / 2,
                          gap: ms(5),
                        },
                      ]}
                      activeOpacity={0.85}
                      onPress={() => {
                        if (punchInfo.isDutyActive && breakStatus.isOnBreak) {
                          setAlertConfig({
                            visible: true,
                            type: 'warning',
                            title: isHindi ? 'ब्रेक जारी है' : 'Active Break in Progress',
                            message: isHindi
                              ? 'आप अभी ब्रेक पर हैं। पंच आउट करने से पहले कृपया अपना ब्रेक समाप्त करें।'
                              : 'You are currently on break. Please end your break before punching out.',
                            buttons: [
                              {
                                text: isHindi ? 'अभी ब्रेक समाप्त करें' : 'End Break Now',
                                style: 'default',
                                onPress: () => {
                                  setAlertConfig((prev) => ({ ...prev, visible: false }));
                                  handleBreakAction();
                                },
                              },
                              {
                                text: 'Cancel',
                                style: 'cancel',
                                onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                              },
                            ],
                          });
                          return;
                        }
                        navigate('GeofencePunch');
                      }}
                    >
                      <MaterialCommunityIcons name="gesture-tap" size={42} color="#C62828" />
                      <Text style={[styles.punchCircleLabel, punchInfo.isDutyActive && { color: '#C62828' }]}>
                        {punchInfo.isPunchedOut
                          ? isHindi ? 'पूर्ण' : 'COMPLETED'
                          : punchInfo.isDutyActive
                          ? isHindi ? 'पंच आउट' : 'PUNCH OUT'
                          : isHindi ? 'पंच इन' : 'PUNCH IN'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })()}
              </Animated.View>

              {/* BREAK DIAL (morphs from right side scale 0.34 -> center scale 1) */}
              {punchInfo.isDutyActive && (
              <Animated.View
                style={{
                  position: 'absolute',
                  transform: [
                    {
                      translateX: dialProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [ms(136), 0],
                      }),
                    },
                    {
                      scale: dialProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.34, 1],
                      }),
                    },
                  ],
                  opacity: dialProgress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.88, 1],
                  }),
                }}
              >
              {(() => {
                const bhMatch = String(breakElapsedTimer || '').match(/(\d+)h/);
                const bmMatch = String(breakElapsedTimer || '').match(/(\d+)m/);
                const bMins = (bhMatch ? Number(bhMatch[1]) * 60 : 0) + (bmMatch ? Number(bmMatch[1]) : 0);
                const bFilled = breakStatus.isOnBreak
                  ? Math.min(12, Math.max(1, Math.ceil(bMins / 5)))
                  : 0;

                let bStartSeg = 0;
                const bMatch = String(breakStatus.currentBreakStart || '').match(/(\d{1,2}):(\d{2})/);
                if (bMatch) {
                  bStartSeg = Math.floor(Number(bMatch[2]) / 5) % 12;
                }

                const ringSize = ms(204);
                const innerSize = ms(150);

                const polarToCartesian = (cx: number, cy: number, r: number, deg: number) => {
                  const rad = ((deg - 90) * Math.PI) / 180;
                  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
                };
                const describeArc = (cx: number, cy: number, r: number, sDeg: number, eDeg: number) => {
                  const start = polarToCartesian(cx, cy, r, eDeg);
                  const end = polarToCartesian(cx, cy, r, sDeg);
                  const large = eDeg - sDeg <= 180 ? '0' : '1';
                  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${large} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
                };

                let bSvgPaths = '';
                const step = 360 / 12;
                const gap = 3.5;
                for (let i = 0; i < 12; i++) {
                  const sDeg = i * step + gap / 2;
                  const eDeg = (i + 1) * step - gap / 2;
                  const d = describeArc(117, 117, 100, sDeg, eDeg);
                  const offsetIdx = (i - bStartSeg + 12) % 12;
                  const isFilled = breakStatus.isOnBreak && offsetIdx < bFilled;
                  bSvgPaths += `<path d="${d}" fill="none" stroke="${isFilled ? '#C62828' : '#DCE2EC'}" stroke-width="14" stroke-linecap="butt" />`;
                }

                const bRingHtml = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no"/><style>*{margin:0;padding:0}html,body{width:100%;height:100%;background:transparent;overflow:hidden}svg{width:100%;height:100%;display:block}</style></head><body><svg viewBox="0 0 234 234">${bSvgPaths}</svg></body></html>`;

                return (
                  <View
                    style={{
                      width: ringSize,
                      height: ringSize,
                      borderRadius: ringSize / 2,
                      backgroundColor: '#EEF1F6',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative',
                    }}
                  >
                    <View
                      pointerEvents="none"
                      style={{ position: 'absolute', width: ringSize, height: ringSize }}
                    >
                      <WebViewComponent
                        originWhitelist={['*']}
                        source={{ html: bRingHtml }}
                        style={{ width: ringSize, height: ringSize, backgroundColor: 'transparent' }}
                        scrollEnabled={false}
                        androidLayerType="hardware"
                      />
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.innerPunchBtn,
                        {
                          width: innerSize,
                          height: innerSize,
                          borderRadius: innerSize / 2,
                          gap: ms(5),
                        },
                      ]}
                      activeOpacity={0.85}
                      onPress={handleBreakAction}
                      disabled={breakLoading}
                    >
                      {breakLoading ? (
                        <ActivityIndicator size="small" color="#C62828" />
                      ) : (
                        <>
                          <Ionicons
                            name={breakStatus.isOnBreak ? 'play-outline' : 'cafe-outline'}
                            size={40}
                            color="#C62828"
                          />
                          <Text style={[styles.punchCircleLabel, { color: '#C62828' }]}>
                            {breakStatus.isOnBreak
                              ? isHindi ? 'ब्रेक समाप्त' : 'END BREAK'
                              : isHindi ? 'ब्रेक शुरू' : 'START BREAK'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })()}

              </Animated.View>
              )}
            </Animated.View>
            </View>

            {punchInfo.isDutyActive && (
              <Text
                style={{
                  fontSize: ms(10.5),
                  fontWeight: '600',
                  color: '#94A3B8',
                  textAlign: 'center',
                  marginBottom: ms(8),
                }}
              >
                {activeDial === 'punch'
                  ? isHindi ? '← ब्रेक के लिए स्वाइप करें →' : '← Swipe for Break →'
                  : isHindi ? '← पंच के लिए स्वाइप करें →' : '← Swipe for Punch →'}
              </Text>
            )}

            <View ref={timeStatsRef} collapsable={false} style={styles.timeStatsRow}>
              <View style={styles.statItem}>
                <Ionicons
                  name={activeDial === 'break' ? 'cafe-outline' : 'log-in-outline'}
                  size={24}
                  color="#C62828"
                />
                <Text style={styles.statValue}>
                  {activeDial === 'break'
                    ? (breakStatus.isOnBreak
                        ? breakStatus.breakStarts?.[breakStatus.breakStarts.length - 1]?.start_time || '--:--'
                        : '--:--')
                    : punchInfo.inTime}
                </Text>
                <Text style={styles.statCaption}>
                  {activeDial === 'break' ? (isHindi ? 'ब्रेक इन' : 'Break In') : t('in_time')}
                </Text>
              </View>
              <View style={styles.statItem}>
                <Ionicons
                  name={activeDial === 'break' ? 'cafe-outline' : 'log-out-outline'}
                  size={24}
                  color="#C62828"
                />
                <Text style={styles.statValue}>
                  {activeDial === 'break'
                    ? (breakStatus.isOnBreak
                        ? breakStatus.breakEnds?.[breakStatus.breakEnds.length - 1]?.end_time || '--:--'
                        : '--:--')
                    : punchInfo.outTime}
                </Text>
                <Text style={styles.statCaption}>
                  {activeDial === 'break' ? (isHindi ? 'ब्रेक आउट' : 'Break Out') : t('out_time')}
                </Text>
              </View>
              <View style={styles.statItem}>
                <Ionicons name="timer-outline" size={24} color="#C62828" />
                <Text style={styles.statValue}>
                  {activeDial === 'break'
                    ? (breakStatus.isOnBreak ? breakElapsedTimer : `${totalBreakDurationMinutes}m`)
                    : workingHoursTimer}
                </Text>
                <Text style={styles.statCaption}>
                  {activeDial === 'break'
                    ? (isHindi ? 'कुल ब्रेक' : 'Total Break')
                    : (isHindi ? 'कुल घंटे' : 'Total Hours')}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Shift Attendance Card (Admin only) */}
        {canAccessPunch && isCompanyAdmin && (
          <View style={styles.compactPunchCard}>
            <TouchableOpacity
              style={styles.punchCardHeaderRow}
              activeOpacity={0.8}
              onPress={() => navigate('GeofencePunch')}
            >
              <View style={styles.punchHeaderLeft}>
                <View style={[styles.punchIconCircle, { backgroundColor: '#FCE8E8' }]}>
                  <AppIcon name="fingerprint" size={20} color="#C62828" />
                </View>
                <View style={{ flex: 1, marginRight: ms(6) }}>
                  <View style={styles.punchCardTitleRow}>
                    <Text
                      style={styles.punchCardTitle}
                      numberOfLines={1}
                    >
                      {isHindi ? 'शिफ्ट उपस्थिति' : 'Shift Attendance'}
                    </Text>
                  </View>
                  <Text
                    style={styles.punchCardSubtitle}
                    numberOfLines={1}
                  >
                    {punchInfo.distanceText}
                  </Text>
                </View>
              </View>

              <View style={styles.punchHeaderRight}>
                <View
                  style={[
                    styles.punchStatusPill,
                    {
                      backgroundColor: breakStatus.isOnBreak ? '#FEF3C7' : punchInfo.statusBg,
                      borderColor: breakStatus.isOnBreak ? '#FDE68A' : punchInfo.statusBorder,
                    },
                  ]}
                >
                  <AppIcon
                    name={breakStatus.isOnBreak ? 'coffee' : (punchInfo.statusIcon as any)}
                    size={11}
                    color={breakStatus.isOnBreak ? '#D97706' : punchInfo.statusColor}
                  />
                  <Text
                    style={[
                      styles.punchStatusPillText,
                      { color: breakStatus.isOnBreak ? '#D97706' : punchInfo.statusColor },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {breakStatus.isOnBreak ? (isHindi ? 'ब्रेक पर' : 'ON BREAK') : punchInfo.statusLabel}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>

            {/* Active Break Banner */}
            {breakStatus.isOnBreak && (
              <View style={styles.breakActiveBanner}>
                <View style={styles.breakBannerLeft}>
                  <View style={styles.breakCupCircle}>
                    <AppIcon name="coffee" size={14} color="#D97706" />
                  </View>
                  <View style={{ flex: 1, marginRight: ms(6) }}>
                    <Text
                      style={styles.breakBannerTitle}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                    >
                      {isHindi ? `ब्रेक #${breakStatus.currentBreakNo || 1} जारी है` : `Break #${breakStatus.currentBreakNo || 1} in Progress`}
                    </Text>
                    <Text
                      style={styles.breakBannerSub}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {isHindi ? 'शुरू' : 'Started at'} {breakStatus.currentBreakStart ? formatTime12h(breakStatus.currentBreakStart) : (isHindi ? 'अभी' : 'Recently')} • {breakElapsedTimer}
                    </Text>
                  </View>
                </View>
                <View style={styles.breakPulsePill}>
                  <View style={styles.breakPulseDot} />
                  <Text
                    style={styles.breakPulseText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {isHindi ? 'सक्रिय' : 'ACTIVE'}
                  </Text>
                </View>
              </View>
            )}

            {/* Timings */}
            <View style={styles.timingSection}>
              <View style={styles.timeRecordRow}>
                <View style={styles.timeRecordLabelWrap}>
                  <View style={[styles.timeDot, { backgroundColor: '#10B981' }]} />
                  <Text
                    style={styles.timeRecordLabel}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {activeDial === 'break'
                      ? (isHindi ? 'ब्रेक इन' : 'BREAK IN')
                      : t('in_time')}
                  </Text>
                </View>
                <View style={styles.timeValueWrap}>
                  <View
                    style={[
                      styles.timeBadgeIcon,
                      (activeDial === 'break'
                        ? Boolean(breakStatus.breakStarts?.length)
                        : punchInfo.inTime !== '--:--') && styles.timeBadgeIconActive,
                    ]}
                  >
                    <AppIcon
                      name={activeDial === 'break' ? 'coffee' : 'clock'}
                      size={14}
                      color={
                        (activeDial === 'break'
                          ? Boolean(breakStatus.breakStarts?.length)
                          : punchInfo.inTime !== '--:--')
                          ? '#0D9488'
                          : '#94A3B8'
                      }
                    />
                  </View>
                  <Text
                    style={[
                      styles.timeRecordValue,
                      (activeDial === 'break'
                        ? Boolean(breakStatus.breakStarts?.length)
                        : punchInfo.inTime !== '--:--') && styles.timeRecordValueActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {activeDial === 'break'
                      ? breakStatus.breakStarts?.[breakStatus.breakStarts.length - 1]?.start_time || '--:--'
                      : punchInfo.inTime}
                  </Text>
                </View>
              </View>

              <View style={styles.timeDivider} />

              <View style={styles.timeRecordRow}>
                <View style={styles.timeRecordLabelWrap}>
                  <View style={[styles.timeDot, { backgroundColor: '#EF4444' }]} />
                  <Text
                    style={styles.timeRecordLabel}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {activeDial === 'break'
                      ? (isHindi ? 'ब्रेक आउट' : 'BREAK OUT')
                      : t('out_time')}
                  </Text>
                </View>
                <View style={styles.timeValueWrap}>
                  <View
                    style={[
                      styles.timeBadgeIcon,
                      (activeDial === 'break'
                        ? Boolean(breakStatus.breakEnds?.length)
                        : punchInfo.outTime !== '--:--') && styles.timeBadgeIconOutActive,
                    ]}
                  >
                    <AppIcon
                      name={activeDial === 'break' ? 'coffee' : 'clock'}
                      size={14}
                      color={
                        (activeDial === 'break'
                          ? Boolean(breakStatus.breakEnds?.length)
                          : punchInfo.outTime !== '--:--')
                          ? '#EF4444'
                          : '#94A3B8'
                      }
                    />
                  </View>
                  <Text
                    style={[
                      styles.timeRecordValue,
                      (activeDial === 'break'
                        ? Boolean(breakStatus.breakEnds?.length)
                        : punchInfo.outTime !== '--:--') && styles.timeRecordValueActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {activeDial === 'break'
                      ? breakStatus.breakEnds?.[breakStatus.breakEnds.length - 1]?.end_time || '--:--'
                      : punchInfo.outTime}
                  </Text>
                </View>
              </View>

              {/* Total Breaks Row when Break Dial is active */}
              {activeDial === 'break' && (
                <>
                  <View style={styles.timeDivider} />
                  <View style={styles.timeRecordRow}>
                    <View style={styles.timeRecordLabelWrap}>
                      <View style={[styles.timeDot, { backgroundColor: '#F59E0B' }]} />
                      <Text
                        style={styles.timeRecordLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {isHindi ? 'कुल ब्रेक' : 'TOTAL BREAK'}
                      </Text>
                    </View>
                    <View style={styles.timeValueWrap}>
                      <View
                        style={[styles.timeBadgeIcon, { backgroundColor: '#FEF3C7' }]}
                      >
                        <AppIcon name="coffee" size={13} color="#D97706" />
                      </View>
                      <Text
                        style={[
                          styles.timeRecordValue,
                          styles.timeRecordValueActive,
                          { color: '#B45309' },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {completedBreaks.length} {completedBreaks.length === 1 ? 'Break' : 'Breaks'}
                        {totalBreakDurationMinutes > 0 ? ` (${totalBreakDurationMinutes}m)` : ' (0m)'}
                      </Text>
                    </View>
                  </View>
                </>
              )}

              {activeDial === 'punch' && punchInfo.isPunchedOut && (
                <>
                  <View style={styles.timeDivider} />
                  <View style={styles.timeRecordRow}>
                    <View style={styles.timeRecordLabelWrap}>
                      <View style={[styles.timeDot, { backgroundColor: punchInfo.statusColor }]} />
                      <Text
                        style={styles.timeRecordLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {isHindi ? 'कुल कार्य समय' : 'TOTAL WORKED'}
                      </Text>
                    </View>
                    <View style={styles.timeValueWrap}>
                      <View
                        style={[styles.timeBadgeIcon, { backgroundColor: punchInfo.statusBg }]}
                      >
                        <AppIcon name="clock" size={14} color={punchInfo.statusColor} />
                      </View>
                      <Text
                        style={[
                          styles.timeRecordValue,
                          styles.timeRecordValueActive,
                          { color: punchInfo.statusColor },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {punchInfo.durationText}
                      </Text>
                    </View>
                  </View>
                </>
              )}
            </View>

            {/* Completed Breaks Detailed Breakdown (Visible after break ends) */}
            {completedBreaks.length > 0 && (
              <View style={styles.completedBreaksContainer}>
                <View style={styles.completedBreaksHeader}>
                  <View style={styles.completedBreaksHeaderLeft}>
                    <View style={styles.breakHistoryIconCircle}>
                      <AppIcon name="coffee" size={13} color="#D97706" />
                    </View>
                    <Text
                      style={styles.completedBreaksTitle}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                    >
                      {isHindi ? `कुल ब्रेक संख्या: ${completedBreaks.length}` : `Total Break Count: ${completedBreaks.length}`}
                    </Text>
                  </View>
                  {totalBreakDurationMinutes > 0 && (
                    <View style={styles.totalBreakDurationBadge}>
                      <Text
                        style={styles.totalBreakDurationText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {totalBreakDurationMinutes}m total
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.breaksList}>
                  {completedBreaks.map((b) => (
                    <View key={b.break_no} style={styles.breakRowItem}>
                      <View style={styles.breakItemLeft}>
                        <View style={styles.breakItemDot} />
                        <Text
                          style={styles.breakItemLabel}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                        >
                          Break #{b.break_no}
                        </Text>
                      </View>
                      <View style={styles.breakItemRight}>
                        <Text
                          style={styles.breakItemTime}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                        >
                          {b.formattedStart} - {b.formattedEnd}
                        </Text>
                        {b.durationText ? (
                          <Text
                            style={styles.breakItemDuration}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.85}
                          >
                            {b.durationText}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Action Buttons: Dual Action when Duty is Active, Single Action otherwise */}
            {punchInfo.isDutyActive ? (
              <Animated.View
                {...buttonPanResponder.panHandlers}
                style={{
                  ...styles.punchActionBtnRow,
                  transform: [
                    {
                      translateX: buttonProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -ms(8)],
                      }),
                    },
                  ],
                }}
              >
                {/* Small Break button on Left (visible when Shift is centered) */}
                {activeButton === 'shift' && (
                  <Animated.View
                    style={{
                      flex: 0.3,
                      opacity: buttonProgress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.5, 1] }),
                      transform: [{ scale: buttonProgress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
                    }}
                  >
                    <TouchableOpacity
                      style={[styles.breakActionBtn, breakStatus.isOnBreak ? styles.breakEndBtn : styles.breakStartBtn, { opacity: 0.75 }]}
                      activeOpacity={0.85}
                      onPress={() => switchButton('break')}
                      disabled={breakLoading}
                    >
                      <View style={styles.breakActionIconWrap}>
                        <AppIcon name={breakStatus.isOnBreak ? 'play' : 'coffee'} size={13} color="#FFFFFF" />
                      </View>
                      <Text style={[styles.breakActionBtnText, { fontSize: ms(10) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                        {breakStatus.isOnBreak ? t('break_end') : t('break_start')}
                      </Text>
                    </TouchableOpacity>
                  </Animated.View>
                )}

                {/* BIG CENTER button — Break (default) or Shift OUT (when swiped) */}
                <Animated.View
                  style={{
                    flex: activeButton === 'shift' ? 0.7 : 1,
                    opacity: buttonProgress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.6, 0] }),
                    transform: [{ scale: buttonProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.85] }) }],
                  }}
                >
                  {activeButton === 'break' ? (
                    <TouchableOpacity
                      style={[styles.breakActionBtn, breakStatus.isOnBreak ? styles.breakEndBtn : styles.breakStartBtn]}
                      activeOpacity={0.85}
                      onPress={handleBreakAction}
                      disabled={breakLoading}
                    >
                      {breakLoading ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <View style={styles.breakActionIconWrap}>
                            <AppIcon name={breakStatus.isOnBreak ? 'play' : 'coffee'} size={13} color="#FFFFFF" />
                          </View>
                          <Text style={styles.breakActionBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                            {breakStatus.isOnBreak ? t('break_end') : t('break_start')}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.shiftPunchBtn, { backgroundColor: '#EF4444' }]}
                      activeOpacity={0.88}
                      onPress={() => {
                        if (breakStatus.isOnBreak) {
                          setAlertConfig({
                            visible: true,
                            type: 'warning',
                            title: isHindi ? 'ब्रेक जारी है' : 'Active Break in Progress',
                            message: isHindi
                              ? 'आप अभी ब्रेक पर हैं। पंच आउट करने से पहले कृपया अपना ब्रेक समाप्त करें।'
                              : 'You are currently on break. Please end your break before punching out.',
                            buttons: [
                              {
                                text: isHindi ? 'अभी ब्रेक समाप्त करें' : 'End Break Now',
                                style: 'default',
                                onPress: () => {
                                  setAlertConfig((prev) => ({ ...prev, visible: false }));
                                  handleBreakAction();
                                },
                              },
                              {
                                text: 'Cancel',
                                style: 'cancel',
                                onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                              },
                            ],
                          });
                          return;
                        }
                        navigate('GeofencePunch');
                      }}
                    >
                      <View style={styles.shiftPunchIconWrap}>
                        <AppIcon name="fingerprint" size={14} color="#FFFFFF" />
                      </View>
                      <Text style={styles.shiftPunchBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                        {isHindi ? 'शिफ्ट आउट (OUT)' : 'Shift OUT'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </Animated.View>

                {/* Small Shift OUT button on Right (visible when Break is centered) */}
                {activeButton === 'break' && (
                  <Animated.View
                    style={{
                      flex: 0.3,
                      opacity: buttonProgress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.5, 1] }),
                      transform: [{ scale: buttonProgress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
                    }}
                  >
                    <TouchableOpacity
                      style={[styles.shiftPunchBtn, { backgroundColor: '#EF4444', opacity: 0.75 }]}
                      activeOpacity={0.88}
                      onPress={() => switchButton('shift')}
                    >
                      <View style={styles.shiftPunchIconWrap}>
                        <AppIcon name="fingerprint" size={14} color="#FFFFFF" />
                      </View>
                      <Text style={[styles.shiftPunchBtnText, { fontSize: ms(10) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                        {isHindi ? 'आउट' : 'OUT'}
                      </Text>
                    </TouchableOpacity>
                  </Animated.View>
                )}
              </Animated.View>
            ) : punchInfo.isPunchedOut ? (
              <TouchableOpacity
                style={[styles.heroPunchBtn, { backgroundColor: '#64748B' }]}
                activeOpacity={0.88}
                onPress={() => navigate('GeofencePunch')}
              >
                <View style={styles.heroPunchBtnInner}>
                  <View style={styles.heroPunchIconCircle}>
                    <AppIcon name="fingerprint" size={18} color="#FFFFFF" />
                  </View>
                  <Text
                    style={styles.heroPunchBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {isHindi ? 'देखें / पुनः पंच करें' : 'View / Re-punch'}
                  </Text>
                </View>
                <View style={styles.heroPunchArrowCircle}>
                  <AppIcon name="chevronRight" size={14} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.heroPunchBtn, { backgroundColor: brandColor }]}
                activeOpacity={0.88}
                onPress={() => navigate('GeofencePunch')}
              >
                <View style={styles.heroPunchBtnInner}>
                  <View style={styles.heroPunchIconCircle}>
                    <AppIcon name="fingerprint" size={18} color="#FFFFFF" />
                  </View>
                  <Text
                    style={styles.heroPunchBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {isHindi ? 'शिफ्ट इन (IN) दर्ज करें' : 'Mark Shift IN'}
                  </Text>
                </View>
                <View style={styles.heroPunchArrowCircle}>
                  <AppIcon name="chevronRight" size={14} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Branch & Company Details Card is pinned in AppScreenContainer header above */}

      {/* Global Custom Logout Alert Modal Card */}
      <CustomAlertModal
        visible={logoutModalVisible}
        type="warning"
        icon="log-out-outline"
        title="Sign Out"
        message="Are you sure you want to disconnect from your active session?"
        buttons={[
          {
            text: 'Sign Out',
            style: 'destructive',
            onPress: () => {
              setLogoutModalVisible(false);
              logout();
            },
          },
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setLogoutModalVisible(false),
          },
        ]}
        onClose={() => setLogoutModalVisible(false)}
      />

      {/* Dynamic Generic Modal Alert */}
      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type || 'info'}
        icon={alertConfig.icon}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig((prev) => ({ ...prev, visible: false }))}
      />
    </AppScreenContainer>

    {/* Zero-Overlap Bottom Dock: Company Details Card + Bottom Tabs stacked in normal flex flow */}
    {((!isCompanyAdmin && (assignedUnitName || companyName)) || (!isCompanyAdmin && visibleCards.length > 0)) && (
      <View
        style={{
          paddingHorizontal: ms(14),
          paddingTop: ms(6),
          paddingBottom: Math.max(insets.bottom + ms(8), ms(14)),
          gap: ms(8),
          backgroundColor: '#F8FAFC',
          zIndex: 35,
        }}
      >
        {stickyCompanyDetailsHeader}

    {/* EXPANDABLE LIGHT-THEME BOTTOM TABS BAR (3 Icons + Up/Down Expand Arrow) */}
    {!isCompanyAdmin && visibleCards.length > 0 && (() => {
      const ION_MAP: Record<string, string> = {
        MonthlyCalendar: 'calendar-outline',
        SalarySlip: 'cash-outline',
        LeaveApply: 'time-outline',
        DocumentStatus: 'id-card-outline',
        WorkProofPhotos: 'camera-outline',
        SiteAudit: 'clipboard-outline',
        EmergencyDirectory: 'call-outline',
        Profile: 'person-outline',
        ProfileTab: 'person-outline',
        GeofencePunch: 'finger-print-outline',
        LeaveApproval: 'checkmark-done-outline',
        PettyCash: 'wallet-outline',
        MusterRoll: 'people-outline',
        TravelExpense: 'car-outline',
        FireExtinguisher: 'flame-outline',
        SpotRecruitment: 'person-add-outline',
        MaterialCheck: 'cube-outline',
        GroomingChecklist: 'shirt-outline',
        ServiceQualityRating: 'star-outline',
        AdminSalarySlip: 'cash-outline',
        DocumentVerify: 'shield-checkmark-outline',
        CompanyAttendanceReview: 'camera-outline',
        CompanyWorkImagesReview: 'images-outline',
        WorkersList: 'people-outline',
        SiteUnits: 'location-outline',
      };
      const HI_CARD_TITLES: Record<string, string> = {
        MonthlyCalendar: t('attendance_calendar'),
        SalarySlip: t('salary_slip'),
        LeaveApply: t('apply_leave'),
        DocumentStatus: t('kyc_documents'),
        WorkProofPhotos: t('work_proof_photos'),
        SiteAudit: t('site_audit'),
        MusterRoll: 'गार्ड मस्टर रोल',
        GroomingChecklist: 'ग्रूमिंग चेकलिस्ट',
        ServiceQualityRating: 'सेवा गुणवत्ता रेटिंग',
        MaterialCheck: t('material_check'),
        PettyCash: t('petty_cash'),
        TravelExpense: t('travel_expense'),
        SpotRecruitment: 'स्पॉट भर्ती',
        EmergencyDirectory: t('emergency_directory'),
        ProfileTab: t('my_profile'),
        SiteUnits: 'साइट और यूनिट्स',
        CreateRole: 'भूमिका बनाएं',
        RolePermissions: t('role_permissions'),
        AddStaff: 'स्टाफ जोड़ें',
        WorkersList: t('workers_list'),
        LeavePolicy: t('leave_policy'),
        LeaveApproval: t('leave_approvals'),
        AdminSalarySlip: t('admin_salary_slip'),
        DocumentVerify: 'दस्तावेज़ सत्यापन',
        CompanyAttendanceReview: 'उपस्थिति समीक्षा',
        CompanyWorkImagesReview: 'कार्य फ़ोटो समीक्षा',
        GeofencePunch: t('mark_attendance'),
      };
      // Short labels under the bottom-bar icons (full titles are too long for a tab)
      const SHORT_LABELS: Record<string, [string, string]> = {
        MonthlyCalendar: ['Attendance', 'उपस्थिति'],
        AttendanceQuery: ['Query', 'क्वेरी'],
        AssignedTasks: ['My Tasks', 'मेरे कार्य'],
        SalarySlip: ['Salary', 'सैलरी'],
        LeaveApply: ['Leave', 'छुट्टी'],
        DocumentStatus: ['KYC', 'KYC'],
        WorkProofPhotos: ['Work Proof', 'कार्य फ़ोटो'],
        SiteAudit: ['Audit', 'ऑडिट'],
        EmergencyDirectory: ['Emergency', 'आपातकाल'],
        Profile: ['Profile', 'प्रोफ़ाइल'],
        ProfileTab: ['Profile', 'प्रोफ़ाइल'],
        GeofencePunch: ['Punch', 'पंच'],
        LeaveApproval: ['Approvals', 'स्वीकृति'],
        PettyCash: ['Petty Cash', 'पेटी कैश'],
        MusterRoll: ['Muster', 'मस्टर'],
        TravelExpense: ['Travel', 'यात्रा'],
        FireExtinguisher: ['Fire Safety', 'अग्नि सुरक्षा'],
        SpotRecruitment: ['Recruit', 'भर्ती'],
        MaterialCheck: ['Material', 'सामग्री'],
        GroomingChecklist: ['Grooming', 'ग्रूमिंग'],
        ServiceQualityRating: ['Rating', 'रेटिंग'],
        AdminSalarySlip: ['Salary', 'सैलरी'],
        DocumentVerify: ['Verify', 'सत्यापन'],
        CompanyAttendanceReview: ['Attendance', 'उपस्थिति'],
        CompanyWorkImagesReview: ['Work Photos', 'कार्य फ़ोटो'],
        WorkersList: ['Workers', 'कर्मचारी'],
        SiteUnits: ['Sites', 'साइट्स'],
      };
      const tabLabel = (card: { targetScreen: string; title: string }) => {
        const short = SHORT_LABELS[card.targetScreen];
        if (short) return isHindi ? short[1] : short[0];
        return isHindi ? HI_CARD_TITLES[card.targetScreen] || card.title : card.title;
      };
      const primaryCards = visibleCards.slice(0, 3);
      const extraCards = visibleCards.slice(3);

      const tileWidth = Math.min(ms(56), Math.floor((winWidth - ms(72)) / 4));
      const tileHeight = Math.round(tileWidth * 0.92);
      const tileRadius = Math.round(tileWidth * 0.3);
      const tileIconSize = Math.min(ms(26), Math.round(tileWidth * 0.48));
      const labelStyle = {
        fontSize: ms(10),
        fontWeight: '700' as const,
        color: '#4B5563',
        marginTop: ms(4),
        textAlign: 'center' as const,
        maxWidth: tileWidth + ms(18),
      };

      return (
        <View
          ref={bottomBarRef}
          collapsable={false}
          style={{
            zIndex: 30,
            backgroundColor: '#FFF5F5',
            borderWidth: 1,
            borderColor: 'rgba(198, 40, 40, 0.16)',
            borderRadius: ms(24),
            paddingVertical: ms(7),
            paddingHorizontal: ms(6),
          }}
        >
          {/* Primary Bottom Bar Row (Equal-spaced columns; stays at top when expanded) */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            {primaryCards.map((card) => {
              const ionIconName = ION_MAP[card.targetScreen] || 'apps-outline';
              const isMonthlyAttendanceCard = card.targetScreen === 'MonthlyCalendar';
              return (
                <View
                  key={card.id}
                  ref={isMonthlyAttendanceCard ? monthlyAttendanceIconRef : undefined}
                  collapsable={false}
                  style={{ flex: 1 }}
                >
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    if (isBottomDrawerOpen) toggleBottomDrawer();
                    navigate(card.targetScreen);
                  }}
                  accessibilityLabel={card.title}
                  style={{ alignItems: 'center' }}
                >
                  <View
                    style={{
                      width: tileWidth,
                      height: tileHeight,
                      borderRadius: tileRadius,
                      backgroundColor: '#FCE8E8',
                      borderWidth: 1,
                      borderColor: 'rgba(198, 40, 40, 0.14)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name={ionIconName} size={tileIconSize} color="#C62828" />
                  </View>
                  <Text style={labelStyle} numberOfLines={1}>
                    {tabLabel(card)}
                  </Text>
                </TouchableOpacity>
                </View>
              );
            })}

            {extraCards.length > 0 && (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={toggleBottomDrawer}
                accessibilityLabel={isBottomDrawerOpen ? 'Collapse features' : 'Expand more features'}
                style={{ flex: 1, alignItems: 'center' }}
              >
                <View
                  style={{
                    width: tileWidth,
                    height: tileHeight,
                    borderRadius: tileRadius,
                    backgroundColor: isBottomDrawerOpen ? '#C62828' : '#FFFFFF',
                    borderWidth: 1,
                    borderColor: isBottomDrawerOpen ? '#C62828' : 'rgba(198, 40, 40, 0.25)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons
                    name={isBottomDrawerOpen ? 'chevron-down' : 'chevron-up'}
                    size={tileIconSize}
                    color={isBottomDrawerOpen ? '#FFFFFF' : '#C62828'}
                  />
                </View>
                <Text style={[labelStyle, isBottomDrawerOpen && { color: '#C62828' }]} numberOfLines={1}>
                  {isBottomDrawerOpen ? (isHindi ? 'कम' : 'Less') : (isHindi ? 'और' : 'More')}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Smooth Sliding Expanded Drawer Grid (Appears BELOW the primary row) */}
          {extraCards.length > 0 && (
            <Animated.View
              pointerEvents={isBottomDrawerOpen ? 'auto' : 'none'}
              style={{
                maxHeight: drawerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, ms(270)],
                }),
                opacity: drawerAnim,
                marginTop: drawerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, ms(8)],
                }),
                overflow: 'hidden',
              }}
            >
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                  paddingTop: ms(2),
                  paddingBottom: ms(2),
                }}
              >
                {Array.from({ length: Math.ceil(extraCards.length / 3) }, (_, rowIdx) =>
                  extraCards.slice(rowIdx * 3, rowIdx * 3 + 3)
                ).map((rowCards, rowIdx) => (
                  <View
                    key={`extra-row-${rowIdx}`}
                    style={{ flexDirection: 'row', alignItems: 'flex-start' }}
                  >
                    {rowCards.map((card) => {
                      const ionIconName = ION_MAP[card.targetScreen] || 'apps-outline';
                      return (
                        <TouchableOpacity
                          key={card.id}
                          activeOpacity={0.78}
                          onPress={() => {
                            if (isBottomDrawerOpen) toggleBottomDrawer();
                            navigate(card.targetScreen);
                          }}
                          accessibilityLabel={card.title}
                          style={{
                            width: '25%',
                            alignItems: 'center',
                            marginBottom: ms(8),
                          }}
                        >
                          <View
                            style={{
                              width: tileWidth,
                              height: tileHeight,
                              borderRadius: tileRadius,
                              backgroundColor: '#FCE8E8',
                              borderWidth: 1,
                              borderColor: 'rgba(198, 40, 40, 0.14)',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name={ionIconName} size={tileIconSize} color="#C62828" />
                          </View>
                          <Text style={labelStyle} numberOfLines={1}>
                            {tabLabel(card)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}
              </ScrollView>
            </Animated.View>
          )}
        </View>
      );
    })()}
      </View>
    )}

    <Modal
      visible={policyInfoModalVisible}
      transparent
      animationType="fade"
      onRequestClose={() => setPolicyInfoModalVisible(false)}
    >
      <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: 18 }}>
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, maxHeight: '85%', overflow: 'hidden', borderWidth: 1, borderColor: '#E2E8F0' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', backgroundColor: '#FEF2F2' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="information-circle" size={22} color="#C62828" />
              <Text style={{ fontSize: 16, fontWeight: '700', color: '#0F172A' }}>
                {isHindi ? 'उपस्थिति नियम और नीति' : 'Attendance Policy & Rules'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setPolicyInfoModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={22} color="#475569" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} showsVerticalScrollIndicator={false}>
            <View style={{ backgroundColor: '#F0FDF4', borderRadius: 12, padding: 13, borderWidth: 1, borderColor: '#BBF7D0' }}>
              <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#15803D', marginBottom: 6 }}>
                {isHindi ? '1. उपस्थिति कैसे गिनी जाती है? (P / HD / A)' : '1. How Attendance is Calculated (P / HD / A)'}
              </Text>
              <Text style={{ fontSize: 12.5, color: '#1E293B', lineHeight: 19, textAlign: 'left' }}>
                {isHindi
                  ? '✅ Present (P): अपनी पूरी शिफ्ट (जैसे 9 घंटे, या असाइन की गई शिफ्ट) पूरी करने पर।\n⚠️ Half Day (HD): कम से कम 5 घंटे काम करने पर, लेकिन पूरी शिफ्ट से कम होने पर।\n❌ Absent (A): पंच-इन न करने पर, पंच-आउट भूल जाने पर (0 घंटे माने जाते हैं), या 5 घंटे से कम काम पर।\n⏰ लेट नियम: शिफ्ट शुरू होने के 15 मिनट तक ग्रेस है। सप्ताह (सोम–रवि) में 1st लेट पर P + चेतावनी मिलती है; 2nd+ लेट पर पूरे घंटे होने के बावजूद HD हो जाता है।\n☕ ब्रेक: ब्रेक टाइम कुल शिफ्ट घंटों में शामिल रहता है।'
                  : '✅ Present (P): Completing your full shift hours (default 9h, or your assigned shift).\n⚠️ Half Day (HD): Working at least 5 hours, but less than full shift hours.\n❌ Absent (A): No punch-in, missed punch-out (counted as 0 hours), or working less than 5 hours.\n⏰ Late Rule: 15-min grace after shift start. 1st late in a Mon–Sun week = P + warning; 2nd+ late = HD even if full hours are worked.\n☕ Breaks: Break time is included in shift hours.'}
              </Text>
            </View>

            <View style={{ backgroundColor: '#EFF6FF', borderRadius: 12, padding: 13, borderWidth: 1, borderColor: '#BFDBFE' }}>
              <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#1D4ED8', marginBottom: 6 }}>
                {isHindi ? '2. Onsite / Offsite / WFH मोड' : '2. Onsite / Offsite / WFH Modes'}
              </Text>
              <Text style={{ fontSize: 12.5, color: '#1E293B', lineHeight: 19 }}>
                {isHindi
                  ? '📍 Onsite: जब आप अपनी असाइन की गई साइट/ऑफिस की जियोफेंस सीमा के अंदर हों।\n🚗 Offsite: क्लाइंट विज़िट, फील्ड वर्क, या साइट के बाहर से काम करने पर।\n🏠 WFH: जब आपको घर से काम (Work From Home) की अनुमति मिली हो।'
                  : '📍 Onsite: Use when you are inside your assigned site/unit geofence.\n🚗 Offsite: Use for client visits, field work, or when punching outside the site.\n🏠 WFH: Use when Work From Home is approved for you.'}
              </Text>
            </View>

            <View style={{ backgroundColor: '#FFFBEB', borderRadius: 12, padding: 13, borderWidth: 1, borderColor: '#FDE68A' }}>
              <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#B45309', marginBottom: 6 }}>
                {isHindi ? '3. GPS कमजोर हो या लोकेशन न आए तो क्या करें?' : '3. What if GPS is Weak or Not Loading?'}
              </Text>
              <Text style={{ fontSize: 12.5, color: '#1E293B', lineHeight: 19 }}>
                {isHindi
                  ? '📡 नेटवर्क बदलें: अगर आपके फोन में GPS सिग्नल कमजोर है या लोकेशन नहीं आ रही, तो मोबाइल डेटा / Wi-Fi स्विच करें और खुली जगह पर जाकर GPS रीफ्रेश करें।\n🔄 Offsite चुनें: अगर फिर भी GPS लॉक न हो, तो आप Offsite मोड चुनकर पंच-इन कर सकते हैं — आपकी उपस्थिति ब्लॉक नहीं होगी।\n🤳 सेल्फी: हर पंच-इन और पंच-आउट पर फ्रंट कैमरे से ताज़ा सेल्फी लेना ज़रूरी है।'
                  : '📡 Switch Network: If GPS is weak or not detecting on your device, switch between Mobile Data / Wi-Fi, move to an open area, and tap Refresh GPS.\n🔄 Use Offsite Mode: If GPS still does not lock properly, select Offsite mode and punch in — your attendance will not be blocked.\n🤳 Live Selfie: A fresh front-camera selfie is required for every punch-in and punch-out.'}
              </Text>
            </View>
          </ScrollView>

          <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
            <TouchableOpacity
              onPress={() => setPolicyInfoModalVisible(false)}
              style={{ backgroundColor: '#C62828', paddingVertical: 11, borderRadius: 10, alignItems: 'center' }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                {isHindi ? 'समझ गया' : 'Got It'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>

    <DashboardTutorialOverlay
      visible={showDashboardTutorial && !isCompanyAdmin && !isSuperAdmin}
      steps={dashboardTutorialSteps}
      isHindi={isHindi}
      onFinish={() => {
        setShowDashboardTutorial(false);
        markDashboardDone(empCode);
      }}
      onSkipAll={() => {
        setShowDashboardTutorial(false);
        skipAllTutorials(empCode);
      }}
    />
    </View>
  );
};

