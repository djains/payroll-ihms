import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Image, RefreshControl } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './MonthlyCalendarScreen.styles';
import { AppScreenContainer, AppHeader } from '../../../components/common';
import { useTranslation } from '../../../i18n';
import { useNavigation, useNavigationState } from '../../../navigation/navigationContext';
import { DayAttendance } from '../../../types/api.types';
import { useAuthStore } from '../../../store/authStore';
import { staffApi, apiConfig, apiClient, API_ENDPOINTS } from '../../../api';
import { ANDROID_API_KEY } from '../../../api/config';
import { colors } from '../../../theme/colors';
import { ms } from '../../../theme/responsive';

const STATUS_COLORS: Record<string, string> = {
  PRESENT: '#10B981',    // Emerald Green
  HALF_DAY: '#F59E0B',   // Amber
  ABSENT: '#EF4444',     // Crimson Red
  LEAVE: '#8B5CF6',      // Purple for Paid Leave
  WEEKLY_OFF: '#3B82F6', // Royal Blue
  HOLIDAY: '#0D9488',    // Deep Teal for Paid Government Holiday (PH)
  UPCOMING: '#94A3B8',   // Slate Gray for Scheduled Future Days
};

const STATUS_CODES: Record<string, string> = {
  PRESENT: 'P',
  HALF_DAY: 'HD',
  ABSENT: 'A',
  LEAVE: 'PL',           // Paid Leave
  WEEKLY_OFF: 'WO',
  HOLIDAY: 'PH',         // Paid Holiday (Govt Gazetted)
  UPCOMING: '—',
};

// No hardcoded holidays: strictly fetched from MySQL (pay_holiday_master / master_holiday)
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Static stable date references to prevent render loops & screen flickering
const CURRENT_DATE = new Date();
const TODAY_YEAR = CURRENT_DATE.getFullYear();
const TODAY_MONTH = CURRENT_DATE.getMonth();
const TODAY_DAY = CURRENT_DATE.getDate();
const TODAY_DATE_STR = `${TODAY_YEAR}-${String(TODAY_MONTH + 1).padStart(2, '0')}-${String(TODAY_DAY).padStart(2, '0')}`;

function parseDateKey(rawStr: string): string {
  if (!rawStr) return '';
  const s = String(rawStr).trim();
  if (s.includes('/')) {
    const parts = s.split(' ')[0].split('/');
    if (parts.length >= 3) {
      if (parts[2].length === 4) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      } else if (parts[0].length === 4) {
        return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      }
    }
  }
  if (s.includes('-')) {
    const datePart = s.split(/[ T]/)[0];
    const parts = datePart.split('-');
    if (parts.length >= 3) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
  }
  return s.substring(0, 10);
}

function formatTime12(rawStr: string): string {
  if (!rawStr) return '';
  const s = String(rawStr).trim();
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
  return s.substring(0, 5);
}

function parseDateTime(rawStr: string): Date | null {
  if (!rawStr) return null;
  const s = String(rawStr).trim();
  if (s.includes('/')) {
    const parts = s.split(' ');
    const dateParts = parts[0].split('/');
    if (dateParts.length >= 3) {
      let d = parseInt(dateParts[0], 10);
      let m = parseInt(dateParts[1], 10) - 1;
      let y = parseInt(dateParts[2], 10);
      if (dateParts[0].length === 4) {
        y = parseInt(dateParts[0], 10);
        d = parseInt(dateParts[2], 10);
      }
      let hh = 0, mm = 0, ss = 0;
      if (parts.length > 1) {
        const timeMatch = parts.slice(1).join(' ').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
        if (timeMatch) {
          hh = parseInt(timeMatch[1], 10);
          mm = parseInt(timeMatch[2], 10);
          ss = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
          const hasPM = /\bPM\b/i.test(s);
          const hasAM = /\bAM\b/i.test(s);
          if (hasPM && hh < 12) hh += 12;
          if (hasAM && hh === 12) hh = 0;
        }
      }
      const dt = new Date(y, m, d, hh, mm, ss);
      return isNaN(dt.getTime()) ? null : dt;
    }
  }
  const clean = s.replace(' ', 'T');
  const d = new Date(clean);
  if (!isNaN(d.getTime())) return d;
  return null;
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

interface ApprovedSalaryRecord {
  month: number;
  year: number;
  tot_days_present: number;
  month_days: number;
  tot_absent?: number;
  sundays?: number;
  holidays?: number;
  paid_leaves?: number;
}

export const MonthlyCalendarScreen: React.FC = () => {
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();
  const { currentRoute } = useNavigationState();
  const { t, isHindi } = useTranslation();

  // Navigation state for month & year (Defaults to CURRENT live month: November 2026)
  const [selectedYear, setSelectedYear] = useState<number>(TODAY_YEAR);
  const [selectedMonth, setSelectedMonth] = useState<number>(TODAY_MONTH); // Current month (November)

  const [activeTab, setActiveTab] = useState<'calendar' | 'break'>('calendar');
  const [breakRecords, setBreakRecords] = useState<
    Array<{ breakNo: number; startTime: string; endTime: string; durationMins: number; isActive: boolean }>
  >([]);
  const [totalBreakMins, setTotalBreakMins] = useState<number>(0);

  const [days, setDays] = useState<DayAttendance[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedDay, setSelectedDay] = useState<DayAttendance | null>(null);

  const [approvedRecords, setApprovedRecords] = useState<ApprovedSalaryRecord[]>([]);
  const [joiningDateStr, setJoiningDateStr] = useState<string>(currentUser?.joiningDate || '');

  const [policyInfo, setPolicyInfo] = useState<{
    policyName: string;
    workingHours: number;
    shortHours: number;
    lateIn?: number | null;
    earlyIn?: number | null;
    weekOffLabel?: string;
  }>({
    policyName: 'Standard 8-Hour Shift',
    workingHours: 8.0,
    shortHours: 4.0,
    lateIn: null,
    earlyIn: null,
    weekOffLabel: 'Sun',
  });

  const empCode = currentUser?.empCode || currentUser?.username || '';
  const unitCode = currentUser?.branchOrUnit || (currentUser as any)?.unitCode || (currentUser as any)?.unit_code || (currentUser as any)?.scope?.unit_code || '';

  // Display string for the selected month/year
  const monthDate = useMemo(() => new Date(selectedYear, selectedMonth, 1), [selectedYear, selectedMonth]);
  const monthName = useMemo(() => monthDate.toLocaleString('default', { month: 'long', year: 'numeric' }), [monthDate]);
  const daysInMonth = useMemo(() => new Date(selectedYear, selectedMonth + 1, 0).getDate(), [selectedYear, selectedMonth]);
  const firstDayOfWeek = useMemo(() => new Date(selectedYear, selectedMonth, 1).getDay(), [selectedYear, selectedMonth]);

  // Navigate to previous month
  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  // Navigate to next month
  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  // Switch directly to month/year
  const handleSelectMonthPill = (m: number, y: number) => {
    setSelectedMonth(m - 1); // 1-indexed to 0-indexed
    setSelectedYear(y);
  };

  const fetchLiveAttendance = useCallback(async () => {
    setLoading(true);

    let workingThreshold = 8.0;
    let shortThreshold = 4.0;
    let polName = 'Standard 8-Hour Shift';
    let lateInThreshold: number | null = null;
    let earlyInThreshold: number | null = null;
    let weekOffDays: number[] = [0]; // Default Sunday
    let weekOffLabel = 'Sun';
    let defaultShiftInHour: number | null = null;
    const shiftInHourByDay: Record<number, number> = {};

    const DAY_NAME_TO_INDEX: Record<string, number> = {
      sunday: 0, sun: 0,
      monday: 1, mon: 1,
      tuesday: 2, tue: 2, tues: 2,
      wednesday: 3, wed: 3,
      thursday: 4, thu: 4, thur: 4, thurs: 4,
      friday: 5, fri: 5,
      saturday: 6, sat: 6,
    };
    const DAY_INDEX_TO_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const parseShiftInHour = (shiftFrom?: string): number | null => {
      if (!shiftFrom) return null;
      const match = shiftFrom.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
      if (!match) return null;
      let hh = parseInt(match[1], 10);
      const mm = parseInt(match[2], 10);
      const meridiem = match[3]?.toUpperCase();
      if (meridiem === 'PM' && hh < 12) hh += 12;
      if (meridiem === 'AM' && hh === 12) hh = 0;
      if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
      return hh + mm / 60;
    };

    // 0. Fetch authentic Date of Joining (DOJ) for accurate attendance calculation
    let activeJoiningDate = currentUser?.joiningDate || joiningDateStr || '';
    if (!activeJoiningDate && empCode) {
      try {
        const udRes = await apiClient.get<any>(
          `/api/mobile/GetUserDetails/?userName=${encodeURIComponent(empCode)}`,
          { 'X-API-Key': ANDROID_API_KEY }
        );
        if (udRes.success && udRes.data) {
          const uList = Array.isArray(udRes.data) ? udRes.data : [udRes.data];
          if (uList[0]?.JOINING_DATE) {
            activeJoiningDate = uList[0].JOINING_DATE;
            setJoiningDateStr(activeJoiningDate);
            useAuthStore.getState().updateCurrentUser({ joiningDate: activeJoiningDate });
          }
        }
      } catch (err) {
        console.warn('Could not fetch GetUserDetails DOJ:', err);
      }
    }

    // 1. Fetch live policy thresholds, employee assigned shift, and break logs in parallel
    try {
      const [pRes, shiftRes, breakRes] = await Promise.all([
        staffApi.getPolicyThresholds(empCode),
        empCode
          ? staffApi.getEmployeeShift(empCode, selectedMonth + 1, selectedYear).catch(() => null)
          : Promise.resolve(null),
        empCode
          ? staffApi.getBreakStatus(empCode, currentUser?.companyId || '').catch(() => null)
          : Promise.resolve(null),
      ]);

      if (breakRes?.success && breakRes.data) {
        const bd = breakRes.data;
        const starts = Array.isArray(bd.break_start) ? bd.break_start : [];
        const ends = Array.isArray(bd.break_end) ? bd.break_end : [];
        const parsedBreaks: Array<{
          breakNo: number;
          startTime: string;
          endTime: string;
          durationMins: number;
          isActive: boolean;
        }> = [];
        let sumMins = 0;

        starts.forEach((st: any, idx: number) => {
          const bNo = st.break_no ?? idx + 1;
          const matchingEnd = ends.find((en: any) => (en.break_no ?? -1) === bNo) || ends[idx];
          const rawStart = String(st.start_time || '').trim();
          const rawEnd = matchingEnd ? String(matchingEnd.end_time || '').trim() : '';

          let mins = 0;
          if (rawStart && rawEnd) {
            const parseTimeMins = (t: string) => {
              const m = t.match(/(\d{1,2}):(\d{2})/);
              if (!m) return null;
              let hh = parseInt(m[1], 10);
              const mm = parseInt(m[2], 10);
              if (/PM/i.test(t) && hh < 12) hh += 12;
              if (/AM/i.test(t) && hh === 12) hh = 0;
              return hh * 60 + mm;
            };
            const sM = parseTimeMins(rawStart);
            const eM = parseTimeMins(rawEnd);
            if (sM !== null && eM !== null) {
              mins = eM >= sM ? eM - sM : 24 * 60 - sM + eM;
            }
          }
          sumMins += mins;
          parsedBreaks.push({
            breakNo: bNo,
            startTime: rawStart ? formatTime12(rawStart) : '—',
            endTime: rawEnd ? formatTime12(rawEnd) : isHindi ? 'जारी है' : 'Active',
            durationMins: mins,
            isActive: !rawEnd,
          });
        });

        setBreakRecords(parsedBreaks);
        setTotalBreakMins(sumMins);
      }

      if (shiftRes?.success && shiftRes.data) {
        const sData = shiftRes.data;
        if (Array.isArray(sData.days)) {
          for (const item of sData.days) {
            const parsed = parseShiftInHour(item.shift_from);
            if (parsed !== null && typeof item.day === 'number') {
              shiftInHourByDay[item.day] = parsed;
            }
          }
        }
        defaultShiftInHour =
          parseShiftInHour(sData.today?.shift_from) ??
          parseShiftInHour(sData.shifts?.[0]?.shift_from) ??
          null;
      }

      if (pRes.success && pRes.data) {
        const pData = pRes.data as any;
        workingThreshold = Number(pData.working_hours) || 8.0;
        shortThreshold = Number(pData.short_hours) || 4.0;
        polName = pData.policy_name || polName;

        const rawLate = pData.late_in;
        if (rawLate !== undefined && rawLate !== null && String(rawLate).trim() !== '') {
          const parsedLate = Number(rawLate);
          if (Number.isFinite(parsedLate)) lateInThreshold = parsedLate;
        }
        const rawEarly = pData.early_in;
        if (rawEarly !== undefined && rawEarly !== null && String(rawEarly).trim() !== '') {
          const parsedEarly = Number(rawEarly);
          if (Number.isFinite(parsedEarly)) earlyInThreshold = parsedEarly;
        }

        const rawWeakOff = String(pData.weak_off || '').trim();
        if (rawWeakOff) {
          const parsedDays = rawWeakOff
            .split(/[,/;]+/)
            .map((tok) => tok.trim().toLowerCase())
            .filter(Boolean)
            .map((tok) => {
              if (tok in DAY_NAME_TO_INDEX) return DAY_NAME_TO_INDEX[tok];
              const num = Number(tok);
              return Number.isInteger(num) && num >= 0 && num <= 6 ? num : -1;
            })
            .filter((n) => n >= 0 && n <= 6);
          if (parsedDays.length > 0) {
            weekOffDays = Array.from(new Set(parsedDays));
            weekOffLabel = weekOffDays.map((idx) => DAY_INDEX_TO_SHORT[idx]).join('/');
          }
        }

        setPolicyInfo({
          policyName: polName,
          workingHours: workingThreshold,
          shortHours: shortThreshold,
          lateIn: lateInThreshold,
          earlyIn: earlyInThreshold,
          weekOffLabel,
        });
      }
    } catch (pe) {
      console.warn('Could not fetch SQL policy thresholds:', pe);
    }

    // 2. Fetch approved processed salary records from MySQL (payroll_staff_salary_pro)
    // ONLY used for past completed months for THIS specific employee (strictly matched on emp_code)
    let matchedApproved: ApprovedSalaryRecord | undefined = undefined;
    const isCurrentMonth = selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH;
    try {
      const proRes = await staffApi.getApprovedSalaryList({
        unit_code: unitCode,
        emp_code: empCode,
        month: selectedMonth + 1,
        year: selectedYear,
      });
      if (proRes.success && Array.isArray(proRes.data)) {
        const records = proRes.data as any[];
        setApprovedRecords(records);
        matchedApproved = records.find(
          (r: any) =>
            String(r.emp_code || '').trim().toLowerCase() === empCode.trim().toLowerCase() &&
            Number(r.month) === selectedMonth + 1 &&
            Number(r.year) === selectedYear
        );
      }
    } catch (err) {
      console.warn('Could not fetch approved salary muster records:', err);
    }

    // 2b. Fetch dynamic holidays from MySQL (pay_holiday_master / master_holiday)
    const sqlHolidays: Record<string, string> = {};
    try {
      const hRes = await staffApi.getHolidays();
      if (hRes.success && hRes.data) {
        const hList = Array.isArray(hRes.data.results)
          ? hRes.data.results
          : (Array.isArray(hRes.data) ? hRes.data : []);
        hList.forEach((h: any) => {
          const rawDate = h.holiday_date;
          if (rawDate) {
            const parsed = parseDateKey(rawDate);
            if (parsed) {
              sqlHolidays[parsed] = h.occassion || h.holiday_name || 'Paid Holiday';
            }
          }
        });
      }
    } catch (he) {
      console.warn('Could not fetch MySQL holidays:', he);
    }

    // 3. Fetch real-time Android mobile punch logs from MySQL (pay_android_attendance_logs)
    const dayPunches: Record<
      string,
      {
        inTimes: string[];
        outTimes: string[];
        inImages: string[];
        outImages: string[];
        distances: string[];
        addresses: string[];
      }
    > = {};

    try {
      const res = await staffApi.getLivePunchLogs(empCode);
      if (res.success && res.data) {
        const logs = (res.data as any).results || res.data;
        if (Array.isArray(logs)) {
          logs.forEach((log: any) => {
            const rawDt = log.date_time || log.Date_Time || log.attendances_intime || log.attendances_outtime;
            if (rawDt) {
              const dateKey = parseDateKey(rawDt);
              if (dateKey) {
                if (!dayPunches[dateKey]) {
                  dayPunches[dateKey] = {
                    inTimes: [],
                    outTimes: [],
                    inImages: [],
                    outImages: [],
                    distances: [],
                    addresses: [],
                  };
                }
                const p = dayPunches[dateKey];
                const rawIn = log.camera_intime || log.Camera_intime || log.attendances_intime;
                const rawOut = log.camera_outtime || log.Camera_outtime || log.attendances_outtime;
                if (rawIn) p.inTimes.push(String(rawIn));
                if (rawOut) p.outTimes.push(String(rawOut));

                const imgInName = log.Camera_intime_images || log.camera_intime_images || log.attendances_intime_images || log.Attendances_intime_images || '';
                const inImg = log.intime_image_url || (imgInName ? `/media/attendance_images/${imgInName}` : '');
                const imgOutName = log.Camera_outtime_images || log.camera_outtime_images || log.attendances_outtime_images || log.Attendances_outtime_images || '';
                const outImg = log.outtime_image_url || (imgOutName ? `/media/attendance_images/${imgOutName}` : '');
                if (inImg) p.inImages.push(inImg);
                if (outImg) p.outImages.push(outImg);

                if (log.distances) p.distances.push(String(log.distances));
                if (log.address) p.addresses.push(String(log.address));
              }
            }
          });
        }
      }
    } catch (err) {
      console.warn('Could not fetch MySQL Android punch logs:', err);
    }

    // 3b. Fetch rich punch photos from MySQL portal logs (includes Camera_intime_images & Camera_outtime_images)
    try {
      const selMonth = String(selectedMonth + 1).padStart(2, '0');
      const selYear = selectedYear;
      const lastDay = String(new Date(selYear, selectedMonth + 1, 0).getDate()).padStart(2, '0');
      const portalUrl = `/api/attendance/android-logs-portal/attendance-logs/?from_date=01/${selMonth}/${selYear}&to_date=${lastDay}/${selMonth}/${selYear}&state_name=ALL&unit_code=ALL&client_code=ALL`;
      const portalRes = await apiClient.get<any>(portalUrl);
      if (portalRes.success && portalRes.data) {
        const pRows = Array.isArray(portalRes.data) ? portalRes.data : portalRes.data.results || [];
        pRows.forEach((r: any) => {
          if (String(r.emp_code || '').trim().toLowerCase() === empCode.trim().toLowerCase()) {
            const rawDt = r.Date_Time || r.date_time || r.attendances_intime || r.attendances_outtime;
            if (rawDt) {
              const dateKey = parseDateKey(rawDt);
              if (dateKey) {
                if (!dayPunches[dateKey]) {
                  dayPunches[dateKey] = {
                    inTimes: [],
                    outTimes: [],
                    inImages: [],
                    outImages: [],
                    distances: [],
                    addresses: [],
                  };
                }
                const p = dayPunches[dateKey];
                const rawIn = r.camera_intime || r.Camera_intime || r.attendances_intime;
                const rawOut = r.camera_outtime || r.Camera_outtime || r.attendances_outtime;
                if (rawIn && !p.inTimes.includes(String(rawIn))) p.inTimes.push(String(rawIn));
                if (rawOut && !p.outTimes.includes(String(rawOut))) p.outTimes.push(String(rawOut));

                const imgInName = r.Camera_intime_images || r.camera_intime_images || r.attendances_intime_images || r.Attendances_intime_images || '';
                if (imgInName) {
                  const cleanIn = imgInName.startsWith('http') ? imgInName : `/media/attendance_images/${imgInName.replace(/^\/+/, '')}`;
                  if (!p.inImages.includes(cleanIn)) p.inImages.unshift(cleanIn);
                }

                const imgOutName = r.Camera_outtime_images || r.camera_outtime_images || r.attendances_outtime_images || r.Attendances_outtime_images || '';
                if (imgOutName) {
                  const cleanOut = imgOutName.startsWith('http') ? imgOutName : `/media/attendance_images/${imgOutName.replace(/^\/+/, '')}`;
                  if (!p.outImages.includes(cleanOut)) p.outImages.unshift(cleanOut);
                }
              }
            }
          }
        });
      }
    } catch (portalErr) {
      // non-blocking fallback
    }

    // 3b. Fetch Approved Leaves from SQL (leave_transaction) for this employee
    const paidLeaveDates: Record<string, string> = {};
    const unpaidLeaveDates: Record<string, string> = {};
    try {
      const lvRes = await apiClient.get<any>(`${API_ENDPOINTS.LEAVE_APPLICATIONS}?page_size=all`);
      if (lvRes.success && lvRes.data) {
        const lvList: any[] = Array.isArray(lvRes.data) ? lvRes.data : lvRes.data.results || [];
        const cleanEmp = String(empCode || '').trim().toUpperCase();
        lvList.forEach((lv: any) => {
          if (String(lv.emp_code || '').trim().toUpperCase() !== cleanEmp) return;
          if (String(lv.leave_status || '').trim().toLowerCase() !== 'approved') return;
          if (!lv.from_date || !lv.to_date) return;

          const balAtApply = parseFloat(String(lv.max_no_of_leave ?? '0'));
          const isPaid = !isNaN(balAtApply) && balAtApply > 0;
          const lType = String(lv.leave_type || 'Leave').trim();

          const start = new Date(lv.from_date);
          const end = new Date(lv.to_date);
          if (isNaN(start.getTime()) || isNaN(end.getTime())) return;

          for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
            const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
            if (isPaid) {
              paidLeaveDates[key] = lType;
            } else {
              unpaidLeaveDates[key] = lType;
            }
          }
        });
      }
    } catch {}

    // 4. Construct Day-by-Day attendance records for the selected month
    const calculatedDays: DayAttendance[] = [];

    // Fallback/reference for approved months
    const approvedPresent = matchedApproved ? Number(matchedApproved.tot_days_present) : null;
    const approvedHolidays = matchedApproved ? Number(matchedApproved.holidays || 0) : 0;

    const dojDate = parseDojDate(activeJoiningDate);
    const dojMidnight = dojDate ? new Date(dojDate.getFullYear(), dojDate.getMonth(), dojDate.getDate(), 0, 0, 0).getTime() : null;

    for (let i = 1; i <= daysInMonth; i++) {
      const d = new Date(selectedYear, selectedMonth, i);
      const isWeeklyOff = weekOffDays.includes(d.getDay());
      const dayShiftInHour = shiftInHourByDay[i] ?? defaultShiftInHour;
      const isToday =
        selectedYear === TODAY_YEAR &&
        selectedMonth === TODAY_MONTH &&
        i === TODAY_DAY;
      const isPast =
        selectedYear < TODAY_YEAR ||
        (selectedYear === TODAY_YEAR && selectedMonth < TODAY_MONTH) ||
        (selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH && i < TODAY_DAY);

      const dateStr = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      const group = dayPunches[dateStr];
      const gazettedName = sqlHolidays[dateStr] || undefined;

      const currentDayMid = new Date(selectedYear, selectedMonth, i, 12, 0, 0).getTime();
      const isBeforeJoining = dojMidnight ? currentDayMid < dojMidnight : false;

      let status: 'PRESENT' | 'HALF_DAY' | 'ABSENT' | 'LEAVE' | 'WEEKLY_OFF' | 'HOLIDAY' | 'UPCOMING' = 'ABSENT';
      let inTime: string | undefined = undefined;
      let outTime: string | undefined = undefined;
      let totalHours: string | undefined = undefined;
      let inImageUrl: string | undefined = undefined;
      let outImageUrl: string | undefined = undefined;
      let distance: string | undefined = undefined;
      let address: string | undefined = undefined;
      let holidayName: string | undefined = gazettedName;

      if (isBeforeJoining) {
        // STRICT RULE: Days before employee's Date of Joining (DOJ) must NEVER be marked as ABSENT!
        status = 'UPCOMING';
        inTime = '—';
        outTime = '—';
        totalHours = 'Before Joining';
        holidayName = undefined;
      } else if (group && (group.inTimes.length > 0 || group.outTimes.length > 0)) {
        let dtIn: Date | null = null;
        let dtOut: Date | null = null;

        if (group.inTimes.length > 0) {
          const sortedIn = [...group.inTimes].sort(
            (a, b) => (parseDateTime(a)?.getTime() || 0) - (parseDateTime(b)?.getTime() || 0)
          );
          inTime = formatTime12(sortedIn[0]);
          dtIn = parseDateTime(sortedIn[0]);
        }
        if (group.outTimes.length > 0) {
          const sortedOut = [...group.outTimes].sort(
            (a, b) => (parseDateTime(a)?.getTime() || 0) - (parseDateTime(b)?.getTime() || 0)
          );
          outTime = formatTime12(sortedOut[sortedOut.length - 1]);
          dtOut = parseDateTime(sortedOut[sortedOut.length - 1]);
        }
        if (group.inImages.length > 0) inImageUrl = group.inImages[0];
        if (group.outImages.length > 0) outImageUrl = group.outImages[0];
        if (group.distances.length > 0) distance = group.distances[0];
        if (group.addresses.length > 0) address = group.addresses[0];

        if (dtIn && dtOut) {
          if (dtIn && dtOut) {
            const diffHours = (dtOut.getTime() - dtIn.getTime()) / (1000 * 60 * 60);
            totalHours = gazettedName
              ? `${Math.max(0, diffHours).toFixed(1)} hrs (Duty on Holiday • Extra PH Credit)`
              : `${Math.max(0, diffHours).toFixed(1)} hrs`;
            // Match backend policy_calculation.py decide() exact HH.mm arithmetic & branches
            if (lateInThreshold !== null && earlyInThreshold !== null && dayShiftInHour !== null) {
              const toHhMm = (dt: Date) => Number(`${String(dt.getHours()).padStart(2, '0')}.${String(dt.getMinutes()).padStart(2, '0')}`);
              const tIn = toHhMm(dtIn);
              let tOut = toHhMm(dtOut);
              if (tOut < tIn) tOut += 24;
              const shiftVal = Math.floor(dayShiftInHour) + 0.60;
              const late = tIn - (shiftVal - 1);
              const early = (shiftVal - 1) - tIn;
              const worked = tOut - tIn;

              let decided: 'PRESENT' | 'HALF_DAY' | 'ABSENT' | null = null;
              if (worked >= workingThreshold) {
                if (late > lateInThreshold || early > earlyInThreshold) decided = 'PRESENT';
              } else if (worked >= shortThreshold) {
                if (late > lateInThreshold || early > earlyInThreshold) decided = 'HALF_DAY';
              } else if (late > lateInThreshold || (early > lateInThreshold && worked < workingThreshold)) {
                decided = 'ABSENT';
              }

              if (decided !== null) {
                status = decided;
              } else if (diffHours >= workingThreshold) {
                status = 'PRESENT';
              } else if (diffHours >= shortThreshold) {
                status = 'HALF_DAY';
              } else {
                status = 'ABSENT';
              }
            } else {
              if (diffHours >= workingThreshold) {
                status = 'PRESENT';
              } else if (diffHours >= shortThreshold) {
                status = 'HALF_DAY';
              } else {
                status = 'ABSENT';
              }
            }
          } else {
            status = 'PRESENT';
            totalHours = gazettedName ? '8.0 hrs (Duty on Holiday)' : '8.0 hrs';
          }
        } else if (group.inTimes.length > 0) {
          if (isToday) {
            status = 'PRESENT';
            totalHours = 'In Progress';
          } else {
            // Match backend policy_calculation.py: skip / do not award Half Day when Punch-Out is missing on past days
            status = 'ABSENT';
            totalHours = 'Missing OUT';
          }
        }
      } else if (!isCurrentMonth && matchedApproved) {
        // Official HR-approved muster record in MySQL (payroll_staff_salary_pro) for past completed month
        if (approvedHolidays > 0 && i > (daysInMonth - approvedHolidays)) {
          // Designated approved Gazetted Government Holiday in official muster
          status = 'HOLIDAY';
          holidayName = gazettedName || 'Company Approved Gazetted Holiday';
          inTime = 'Paid Holiday';
          outTime = 'Paid Holiday';
          totalHours = 'Paid Shift Credit';
        } else if (gazettedName) {
          status = 'HOLIDAY';
          holidayName = gazettedName;
          inTime = 'Paid Holiday';
          outTime = 'Paid Holiday';
          totalHours = 'Paid Shift Credit';
        } else if (approvedPresent !== null && i <= approvedPresent) {
          // Marked Present in approved payroll muster
          status = 'PRESENT';
          inTime = 'Approved Muster';
          outTime = 'Approved Muster';
          totalHours = 'Muster Record';
        } else if (isWeeklyOff) {
          status = 'WEEKLY_OFF';
          inTime = 'Weekly Off';
          outTime = 'Weekly Off';
          totalHours = 'Rest Day';
        } else {
          status = 'ABSENT';
          inTime = 'No Punch';
          outTime = 'No Punch';
          totalHours = '0.0 hrs';
        }
      } else if (isToday) {
        // Current ongoing day (Today)
        if (gazettedName) {
          // Today is a gazetted holiday!
          status = 'HOLIDAY';
          holidayName = gazettedName;
          inTime = 'Paid Holiday';
          outTime = 'Paid Holiday';
          totalHours = 'Paid Shift Credit';
        } else if (paidLeaveDates[dateStr]) {
          // Approved Paid Leave whose day has arrived -> PL (Payable)
          status = 'LEAVE';
          inTime = 'Paid Leave';
          outTime = paidLeaveDates[dateStr];
          totalHours = 'Approved Paid Leave';
        } else if (unpaidLeaveDates[dateStr]) {
          status = 'ABSENT';
          inTime = 'Unpaid Leave (LWP)';
          outTime = unpaidLeaveDates[dateStr];
          totalHours = '0.0 hrs (Salary Cut)';
        } else {
          status = 'UPCOMING';
          inTime = 'Pending Shift IN';
          outTime = '--:--';
          totalHours = 'Ready to Punch';
        }
      } else if (isPast) {
        // Past day with no punch
        if (gazettedName) {
          // Past gazetted holiday that already occurred
          status = 'HOLIDAY';
          holidayName = gazettedName;
          inTime = 'Paid Holiday';
          outTime = 'Paid Holiday';
          totalHours = 'Paid Shift Credit';
        } else if (isWeeklyOff) {
          status = 'WEEKLY_OFF';
          inTime = 'Weekly Off';
          outTime = 'Weekly Off';
          totalHours = 'Rest Day';
        } else if (paidLeaveDates[dateStr]) {
          // Past Approved Paid Leave -> PL (Payable)
          status = 'LEAVE';
          inTime = 'Paid Leave';
          outTime = paidLeaveDates[dateStr];
          totalHours = 'Approved Paid Leave';
        } else if (unpaidLeaveDates[dateStr]) {
          status = 'ABSENT';
          inTime = 'Unpaid Leave (LWP)';
          outTime = unpaidLeaveDates[dateStr];
          totalHours = '0.0 hrs (Salary Cut)';
        } else {
          status = 'ABSENT';
          inTime = 'No Punch';
          outTime = 'No Punch';
          totalHours = '0.0 hrs';
        }
      } else {
        // Future day - STRICT RULE: Never count future days as Present/Paid Leave before the date arrives!
        if (isWeeklyOff) {
          status = 'WEEKLY_OFF';
          inTime = 'Weekly Off';
          outTime = 'Weekly Off';
          totalHours = 'Rest Day';
        } else if (gazettedName) {
          // Future gazetted holiday - marked as HOLIDAY (PH) on calendar grid so user sees the date is a Paid Holiday
          status = 'HOLIDAY';
          holidayName = gazettedName;
          inTime = 'Paid Holiday';
          outTime = 'Paid Holiday';
          totalHours = 'Paid Shift Credit';
        } else if (paidLeaveDates[dateStr]) {
          // Future Approved Paid Leave - marked as LEAVE (PL) on calendar grid so user sees it, counted only when date arrives
          status = 'LEAVE';
          inTime = 'Scheduled Paid Leave';
          outTime = paidLeaveDates[dateStr];
          totalHours = 'Starts on Date';
        } else {
          status = 'UPCOMING';
          inTime = 'Scheduled';
          outTime = 'Scheduled';
          totalHours = '8.0h Shift';
        }
      }

      calculatedDays.push({
        date: dateStr,
        status,
        inTime,
        outTime,
        totalHours,
        inImageUrl,
        outImageUrl,
        distance,
        address,
        holidayName,
        shiftName: isBeforeJoining
          ? 'Not Joined Yet'
          : holidayName
          ? `${holidayName} (Holiday)`
          : 'General Shift',
      });
    }

    setDays(calculatedDays);
    setLoading(false);
    setRefreshing(false);

    // Auto-select today if viewing current month, or keep selected, or first/last day
    setSelectedDay((prev) => {
      if (selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH) {
        const foundToday = calculatedDays.find((d) => d.date === TODAY_DATE_STR);
        if (foundToday) return foundToday;
      }
      if (prev && calculatedDays.some((d) => d.date === prev.date)) {
        return calculatedDays.find((d) => d.date === prev.date) || prev;
      }
      const foundToday = calculatedDays.find((d) => d.date === TODAY_DATE_STR);
      return foundToday || (calculatedDays.length > 0 ? calculatedDays[calculatedDays.length - 1] : null);
    });
  }, [selectedYear, selectedMonth, empCode, unitCode, joiningDateStr, currentUser?.joiningDate]);

  useEffect(() => {
    fetchLiveAttendance();
  }, [fetchLiveAttendance, currentRoute?.name]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchLiveAttendance();
  };

  const handleSelectDay = (day: DayAttendance) => {
    setSelectedDay(day);
  };

  // Date of Joining (DOJ) based attendance calculation
  const dojDate = parseDojDate(joiningDateStr || currentUser?.joiningDate);
  const isJoiningMonth = Boolean(dojDate && dojDate.getFullYear() === selectedYear && dojDate.getMonth() === selectedMonth);
  const isPriorMonth = Boolean(dojDate && (
    selectedYear < dojDate.getFullYear() ||
    (selectedYear === dojDate.getFullYear() && selectedMonth < dojDate.getMonth())
  ));

  const effectiveDaysInMonth = isPriorMonth
    ? 0
    : isJoiningMonth && dojDate
    ? Math.max(1, daysInMonth - dojDate.getDate() + 1)
    : daysInMonth;

  // Metrics computation for selected month:
  // Strictly count only days that have arrived (isPast or isToday) to prevent false advance attendance!
  const fullPresentCount = days.filter((d) => d.status === 'PRESENT').length;
  const halfDayCount = days.filter((d) => d.status === 'HALF_DAY').length;
  // absentCount automatically excludes days before DOJ because they have status === 'UPCOMING' and totalHours === 'Before Joining'
  const absentCount = days.filter((d) => d.status === 'ABSENT').length;
  // Reached paid leaves (only count towards accumulated attendance if the date has arrived <= TODAY)
  const leaveCount = days.filter((d) => {
    if (d.status !== 'LEAVE') return false;
    if (selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH) {
      const dayNum = parseInt(d.date.split('-')[2], 10);
      return dayNum <= TODAY_DAY;
    }
    return true;
  }).length;

  // Reached paid holidays (only count towards accumulated attendance if the date has arrived <= TODAY)
  const holidayCount = days.filter((d) => {
    if (d.status !== 'HOLIDAY') return false;
    if (selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH) {
      const dayNum = parseInt(d.date.split('-')[2], 10);
      return dayNum <= TODAY_DAY;
    }
    return true;
  }).length;

  const weeklyOffCount = days.filter((d) => {
    if (d.status !== 'WEEKLY_OFF') return false;
    if (selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH) {
      const dayNum = parseInt(d.date.split('-')[2], 10);
      return dayNum <= TODAY_DAY;
    }
    return true;
  }).length;

  // Total Payable Present Days = Full Present + (0.5 * Half Day) + Weekly Offs + Paid Holidays + Paid Leaves
  const totalPayablePresent = fullPresentCount + 0.5 * halfDayCount + weeklyOffCount + holidayCount + leaveCount;
  const attendanceRatioText = isPriorMonth ? `0 / ${daysInMonth}` : `${totalPayablePresent} / ${daysInMonth}`;
  const compliancePercent = effectiveDaysInMonth > 0
    ? Math.min(100, Math.round((totalPayablePresent / effectiveDaysInMonth) * 100))
    : 0;

  // Compute total actual worked hours (strictly from arrived working days where employee was physically present)
  const totalWorkedHours = days.reduce((sum, d) => {
    const dayNum = parseInt(d.date.split('-')[2], 10);
    const hasArrived =
      selectedYear < TODAY_YEAR ||
      (selectedYear === TODAY_YEAR && selectedMonth < TODAY_MONTH) ||
      (selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH && dayNum <= TODAY_DAY);

    if (hasArrived && (d.status === 'PRESENT' || d.status === 'HALF_DAY')) {
      if (d.totalHours && d.totalHours.includes('hrs') && !d.totalHours.includes('Credit')) {
        const h = parseFloat(d.totalHours) || 0;
        return sum + h;
      }
    }
    return sum;
  }, 0);

  return (
    <AppScreenContainer
      scrollable
      backgroundColor="#F8FAFC"
      contentContainerStyle={[styles.container, { backgroundColor: '#F8FAFC', paddingTop: ms(8) }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#C62828']} tintColor="#C62828" />}
    >
      {/* Clean Top Header (Dashboard Theme, No Heavy Card) */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: ms(12),
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(10) }}>
          <TouchableOpacity
            onPress={goBack}
            activeOpacity={0.75}
            accessibilityLabel="Back"
            style={{
              width: ms(36),
              height: ms(36),
              borderRadius: ms(18),
              backgroundColor: '#FFFFFF',
              borderWidth: 1,
              borderColor: '#F2C6C6',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="chevron-back" size={ms(20)} color="#C62828" />
          </TouchableOpacity>
          <View>
            <Text style={{ fontSize: ms(18), fontWeight: '800', color: '#111827', letterSpacing: -0.2 }}>
              {isHindi ? 'उपस्थिति इतिहास' : 'Attendance History'}
            </Text>
            <Text style={{ fontSize: ms(11), fontWeight: '500', color: '#6B7280' }}>
              {isHindi ? 'कैलेंडर और ब्रेक रिकॉर्ड' : 'Calendar & Break Records'}
            </Text>
          </View>
        </View>
      </View>
      {/* Top 2 Segmented Tabs: Calendar & Break Time */}
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: '#FFFFFF',
          borderRadius: ms(14),
          padding: ms(5),
          gap: ms(6),
          borderWidth: 1,
          borderColor: '#ECEEF2',
          marginBottom: ms(14),
          elevation: 2,
          shadowColor: '#0F172A',
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
        }}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveTab('calendar')}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: ms(6),
            paddingVertical: ms(9),
            borderRadius: ms(10),
            backgroundColor: activeTab === 'calendar' ? '#C62828' : 'transparent',
          }}
        >
          <Ionicons
            name="calendar-outline"
            size={ms(15)}
            color={activeTab === 'calendar' ? '#FFFFFF' : '#4B5563'}
          />
          <Text
            style={{
              fontSize: ms(12.5),
              fontWeight: '700',
              color: activeTab === 'calendar' ? '#FFFFFF' : '#4B5563',
            }}
          >
            {isHindi ? 'कैलेंडर' : 'Calendar'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveTab('break')}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: ms(6),
            paddingVertical: ms(9),
            borderRadius: ms(10),
            backgroundColor: activeTab === 'break' ? '#C62828' : 'transparent',
          }}
        >
          <Ionicons
            name="cafe-outline"
            size={ms(15)}
            color={activeTab === 'break' ? '#FFFFFF' : '#4B5563'}
          />
          <Text
            style={{
              fontSize: ms(12.5),
              fontWeight: '700',
              color: activeTab === 'break' ? '#FFFFFF' : '#4B5563',
            }}
          >
            {isHindi ? 'ब्रेक समय' : 'Break Time'}
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'calendar' ? (
      <>
      {/* Month Navigation & Switcher Card */}
      <View style={styles.monthNavCard}>
        <View style={styles.monthNavRow}>
          <TouchableOpacity
            style={styles.navArrowBtn}
            onPress={handlePrevMonth}
            activeOpacity={0.7}
            accessibilityLabel="Previous Month"
          >
            <Text style={styles.navArrowText}>‹</Text>
          </TouchableOpacity>

          <View>
            <Text style={styles.monthTitleText}>{monthName}</Text>
            <Text style={styles.monthSubText}>Unit: {unitCode} • Employee: {empCode}</Text>
          </View>

          <TouchableOpacity
            style={styles.navArrowBtn}
            onPress={handleNextMonth}
            activeOpacity={0.7}
            accessibilityLabel="Next Month"
          >
            <Text style={styles.navArrowText}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Quick Month Jump Pills */}
        <View style={styles.pillsRow}>
          {/* Live Current Month Pill (Nov 2026) */}
          <TouchableOpacity
            style={[styles.pillBtn, selectedMonth === TODAY_MONTH && selectedYear === TODAY_YEAR && styles.pillBtnActive]}
            onPress={() => {
              setSelectedMonth(TODAY_MONTH);
              setSelectedYear(TODAY_YEAR);
            }}
            activeOpacity={0.7}
          >
            <Text style={[styles.pillText, selectedMonth === TODAY_MONTH && selectedYear === TODAY_YEAR && styles.pillTextActive]}>
              {new Date(TODAY_YEAR, TODAY_MONTH, 1).toLocaleString('default', { month: 'short' })} {TODAY_YEAR} (Live)
            </Text>
          </TouchableOpacity>

          {/* Past Approved Months Pills */}
          {approvedRecords.map((r) => {
            if (r.month - 1 === TODAY_MONTH && r.year === TODAY_YEAR) return null;
            const isPillActive = selectedMonth === r.month - 1 && selectedYear === r.year;
            const mShort = new Date(r.year, r.month - 1, 1).toLocaleString('default', { month: 'short' });
            return (
              <TouchableOpacity
                key={`${r.year}-${r.month}`}
                style={[styles.pillBtn, isPillActive && styles.pillBtnActive]}
                onPress={() => handleSelectMonthPill(r.month, r.year)}
                activeOpacity={0.7}
              >
                <Text style={[styles.pillText, isPillActive && styles.pillTextActive]}>
                  {mShort} {r.year} ({r.tot_days_present}/{r.month_days})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Attendance Ratio Hero Card */}
      <View style={styles.ratioCard}>
        <View style={styles.ratioTopRow}>
          <Text style={styles.ratioLabel} numberOfLines={1}>
            {isHindi ? 'मासिक उपस्थिति' : 'Monthly Attendance'}
          </Text>
          <View style={styles.ratioBadge}>
            <Text style={styles.ratioBadgeText} numberOfLines={1} adjustsFontSizeToFit>
              {compliancePercent}% {isHindi ? 'उपस्थिति दर' : 'Compliance'}
            </Text>
          </View>
        </View>

        <View style={styles.ratioScoreRow}>
          <Text style={styles.ratioScoreMain}>{totalPayablePresent}</Text>
          <Text style={styles.ratioScoreTotal}>/ {daysInMonth}</Text>
          <Text style={styles.ratioScoreUnit}>{isHindi ? 'कुल भुगतान दिवस' : 'Total Paid Days'}</Text>
        </View>

        {/* Visual Progress Bar */}
        <View style={styles.progressBarTrack}>
          <View style={[styles.progressBarFill, { width: `${compliancePercent}%` }]} />
        </View>

        <View style={styles.ratioFooterRow}>
          <Text style={styles.ratioFooterText}>
            {isHindi ? `कार्य दिवस: ${fullPresentCount + 0.5 * halfDayCount} दिन` : `Physical Worked: ${fullPresentCount + 0.5 * halfDayCount} Days`}
          </Text>
          <Text style={styles.ratioFooterText}>
            {isJoiningMonth
              ? `${isHindi ? 'जॉइनिंग' : 'Joined'}: ${joiningDateStr || currentUser?.joiningDate || '—'} • ${isHindi ? 'सक्रिय' : 'Active'}: ${effectiveDaysInMonth}d`
              : `${isHindi ? 'कुल कार्य' : 'Total Worked'}: ${totalWorkedHours.toFixed(1)} hrs`}
          </Text>
        </View>
      </View>

      {/* Policy Rule Banner */}
      <View style={styles.policyBanner}>
        <Text style={styles.policyBannerText} numberOfLines={1} adjustsFontSizeToFit>
          📋 {isHindi ? 'नीति' : 'Policy'}: {policyInfo.policyName} • {isHindi ? 'पूर्ण' : 'Full'}: ≥{policyInfo.workingHours}h • {isHindi ? 'आधा' : 'Half'}: ≥{policyInfo.shortHours}h • {isHindi ? 'अवकाश' : 'Off'}: {policyInfo.weekOffLabel || 'Sun'}
        </Text>
      </View>

      {/* 6-Grid Executive Summary Counters */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricCard}>
          <Text style={[styles.metricVal, { color: STATUS_COLORS.PRESENT }]}>
            {fullPresentCount}
          </Text>
          <Text style={styles.metricLabel}>{isHindi ? 'पूर्ण दिन' : 'Full Days'}</Text>
        </View>

        <View style={styles.metricCard}>
          <Text style={[styles.metricVal, { color: STATUS_COLORS.HALF_DAY }]}>
            {halfDayCount}
          </Text>
          <Text style={styles.metricLabel}>{isHindi ? 'आधे दिन' : 'Half Days'}</Text>
        </View>

        <View style={styles.metricCard}>
          <Text style={[styles.metricVal, { color: STATUS_COLORS.ABSENT }]}>
            {absentCount}
          </Text>
          <Text style={styles.metricLabel}>{isHindi ? 'अनुपस्थित' : 'Absent Days'}</Text>
        </View>

        <View style={styles.metricCard}>
          <Text style={[styles.metricVal, { color: STATUS_COLORS.HOLIDAY }]}>
            {holidayCount}
          </Text>
          <Text style={styles.metricLabel}>{isHindi ? 'अवकाश (PH)' : 'Paid Holidays'}</Text>
        </View>

        <View style={styles.metricCard}>
          <Text style={[styles.metricVal, { color: STATUS_COLORS.LEAVE }]}>
            {leaveCount}
          </Text>
          <Text style={styles.metricLabel}>{isHindi ? 'सवैतनिक छुट्टी' : 'Paid Leaves'}</Text>
        </View>

        <View style={styles.metricCard}>
          <Text style={[styles.metricVal, { color: STATUS_COLORS.WEEKLY_OFF }]}>
            {weeklyOffCount}
          </Text>
          <Text style={styles.metricLabel}>{isHindi ? 'साप्ताहिक ऑफ' : 'Weekly Offs'}</Text>
        </View>
      </View>

      {/* Calendar Card */}
      <View style={styles.calendarCard}>
        {/* Status Legend */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.PRESENT }]} />
            <Text style={styles.legendText}>{isHindi ? 'उपस्थित (P)' : 'Present (P)'}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.HALF_DAY }]} />
            <Text style={styles.legendText}>{isHindi ? 'आधा दिन (HD)' : 'Half Day (HD)'}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.ABSENT }]} />
            <Text style={styles.legendText}>{isHindi ? 'अनुपस्थित (A)' : 'Absent (A)'}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.HOLIDAY }]} />
            <Text style={styles.legendText}>{isHindi ? 'अवकाश (PH)' : 'Paid Holiday (PH)'}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.LEAVE }]} />
            <Text style={styles.legendText}>{isHindi ? 'छुट्टी (PL)' : 'Paid Leave (PL)'}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.WEEKLY_OFF }]} />
            <Text style={styles.legendText}>{isHindi ? 'साप्ताहिक ऑफ (WO)' : 'Weekly Off (WO)'}</Text>
          </View>
        </View>

        {/* Weekday Row (Sun - Sat) */}
        <View style={styles.weekdayRow}>
          {(isHindi ? ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'] : WEEKDAYS).map((w) => (
            <View key={w} style={styles.weekdayCol}>
              <Text style={styles.weekdayText}>{w}</Text>
            </View>
          ))}
        </View>

        {loading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ marginTop: 8, fontSize: 12, color: colors.textSecondary }}>
              Loading records for {monthName}...
            </Text>
          </View>
        ) : (
          <View style={styles.calendarGrid}>
            {/* Blank offset cells for starting day */}
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
              <View key={`empty-${idx}`} style={styles.dayCol} />
            ))}

            {days.map((day: DayAttendance, index: number) => {
              const dayNum = index + 1;
              const isToday =
                selectedYear === TODAY_YEAR &&
                selectedMonth === TODAY_MONTH &&
                dayNum === TODAY_DAY;
              const isSelected = selectedDay?.date === day.date;
              const bg = STATUS_COLORS[day.status] || colors.statusWeeklyOff;
              const statusCode = STATUS_CODES[day.status] || 'P';

              return (
                <View key={day.date} style={styles.dayCol}>
                  <TouchableOpacity
                    onPress={() => handleSelectDay(day)}
                    style={[
                      styles.dayBox,
                      { backgroundColor: bg },
                      isSelected && styles.selectedDayBox,
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.dayNum}>{dayNum}</Text>
                    <Text style={styles.dayStatusBadge}>{statusCode}</Text>
                    {isToday && <View style={styles.todayIndicator} />}
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Selected Day Details Panel */}
      {selectedDay && (
        <View style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <View>
              <Text style={styles.detailDate}>{selectedDay.date}</Text>
              <Text style={styles.detailWeekday}>
                {new Date(selectedDay.date + 'T00:00:00').toLocaleDateString('en-US', {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </Text>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor:
                    selectedDay.totalHours === 'Before Joining'
                      ? '#64748B'
                      : selectedDay.status === 'UPCOMING' && selectedDay.holidayName
                      ? '#0D9488'
                      : STATUS_COLORS[selectedDay.status] || colors.primary,
                },
              ]}
            >
              <Text style={styles.statusBadgeText}>
                {selectedDay.totalHours === 'Before Joining'
                  ? 'BEFORE JOINING'
                  : selectedDay.status === 'HOLIDAY'
                  ? 'PAID HOLIDAY (PH)'
                  : selectedDay.status === 'UPCOMING' && selectedDay.holidayName
                  ? 'UPCOMING HOLIDAY'
                  : selectedDay.status === 'LEAVE'
                  ? 'PAID LEAVE'
                  : selectedDay.status.replace('_', ' ')}
              </Text>
            </View>
          </View>

          {/* 3-Column Timing Breakdown with Large, Bold Values */}
          <View style={styles.detailRow}>
            <View style={styles.detailBox}>
              <Text style={styles.detailBoxLabel}>PUNCH IN</Text>
              <Text
                style={[
                  styles.detailBoxValue,
                  {
                    color:
                      selectedDay.totalHours === 'Before Joining'
                        ? colors.textSecondary
                        : selectedDay.status === 'HOLIDAY'
                        ? STATUS_COLORS.HOLIDAY
                        : STATUS_COLORS.PRESENT,
                  },
                ]}
              >
                {selectedDay.inTime || 'No Punch'}
              </Text>
            </View>

            <View style={styles.detailBox}>
              <Text style={styles.detailBoxLabel}>PUNCH OUT</Text>
              <Text
                style={[
                  styles.detailBoxValue,
                  {
                    color:
                      selectedDay.totalHours === 'Before Joining'
                        ? colors.textSecondary
                        : selectedDay.outTime && selectedDay.outTime !== 'No Punch'
                        ? '#2563EB'
                        : colors.textSecondary,
                  },
                ]}
              >
                {selectedDay.outTime || 'No Punch'}
              </Text>
            </View>

            <View style={styles.detailBox}>
              <Text style={styles.detailBoxLabel}>TOTAL HOURS</Text>
              <Text
                style={[
                  styles.detailBoxValue,
                  { color: selectedDay.totalHours === 'Before Joining' ? colors.textSecondary : colors.textPrimary },
                ]}
              >
                {selectedDay.totalHours || '0.0 hrs'}
              </Text>
            </View>
          </View>

          {/* Clean Status Note */}
          <View style={styles.statusNoteCard}>
            <Text style={styles.statusNoteText}>
              {selectedDay.totalHours === 'Before Joining'
                ? 'ℹ️ Pre-employment Period (Before Date of Joining)'
                : selectedDay.status === 'HOLIDAY'
                ? `🎉 ${selectedDay.holidayName || 'Gazetted Government Holiday'} • 100% Paid Shift Credit`
                : selectedDay.status === 'UPCOMING' && selectedDay.holidayName
                ? `📅 Upcoming Gazetted Holiday: ${selectedDay.holidayName} • Will be credited on that date`
                : selectedDay.status === 'PRESENT'
                ? `✓ Full Day Shift Completed (${selectedDay.totalHours || '8.0h'})`
                : selectedDay.status === 'HALF_DAY'
                ? `⚠ Half Day Shift Logged (${selectedDay.totalHours})`
                : selectedDay.status === 'LEAVE'
                ? '📋 Approved Paid Leave (From Quota)'
                : selectedDay.status === 'WEEKLY_OFF'
                ? '🏖️ Scheduled Weekly Rest Day'
                : selectedDay.status === 'UPCOMING'
                ? '📅 Scheduled Duty Day'
                : '⚠️ No Punch Recorded for this Date'}
            </Text>
          </View>

          {/* Selfie Proof Image preview */}
          {selectedDay.inImageUrl || selectedDay.outImageUrl ? (
            <View style={styles.photoContainer}>
              <Text style={styles.photoLabel}>📷 Selfie Verification Proof</Text>
              <View style={[styles.photoRow, { gap: 14 }]}>
                {selectedDay.inImageUrl ? (
                  <View style={{ alignItems: 'center' }}>
                    <Image
                      source={{ uri: apiConfig.getEndpoint(selectedDay.inImageUrl) }}
                      style={styles.photoThumb}
                      resizeMode="cover"
                    />
                    <Text style={{ fontSize: 11, color: '#059669', marginTop: 4, fontWeight: '700' }}>Punch IN</Text>
                  </View>
                ) : null}
                {selectedDay.outImageUrl ? (
                  <View style={{ alignItems: 'center' }}>
                    <Image
                      source={{ uri: apiConfig.getEndpoint(selectedDay.outImageUrl) }}
                      style={styles.photoThumb}
                      resizeMode="cover"
                    />
                    <Text style={{ fontSize: 11, color: '#2563EB', marginTop: 4, fontWeight: '700' }}>Punch OUT</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      )}

      </>
      ) : (
        /* TAB 2: BREAK TIME RECORDS (ILLUSTRATION BANNER + VERTICAL DIVIDER TIMELINE) */
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: ms(22),
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: '#ECEEF2',
            marginBottom: ms(18),
            elevation: 3,
            shadowColor: '#0F172A',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.06,
            shadowRadius: 14,
          }}
        >
          {/* Top Illustration Banner */}
          <View
            style={{
              backgroundColor: '#FDECEC',
              paddingTop: ms(18),
              paddingBottom: ms(16),
              paddingHorizontal: ms(16),
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
            }}
          >
            <View
              style={{
                position: 'absolute',
                top: ms(12),
                right: ms(12),
                backgroundColor: '#FFFFFF',
                paddingVertical: ms(4),
                paddingHorizontal: ms(10),
                borderRadius: 999,
                elevation: 2,
              }}
            >
              <Text style={{ fontSize: ms(10.5), fontWeight: '700', color: '#C62828' }}>
                {isHindi ? `कुल: ${totalBreakMins}m` : `Total: ${totalBreakMins}m`}
              </Text>
            </View>

            <View
              style={{
                width: ms(86),
                height: ms(86),
                borderRadius: ms(43),
                backgroundColor: 'rgba(255,255,255,0.75)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="cafe-outline" size={ms(42)} color="#C62828" />
            </View>
          </View>

          {/* Break Records Body */}
          <View style={{ padding: ms(18) }}>
            <Text style={{ fontSize: ms(16), fontWeight: '700', color: '#262B36' }}>
              {isHindi ? 'ब्रेक टाइम लॉग्स' : 'Break Time Logs'}
            </Text>
            <Text style={{ fontSize: ms(12), fontWeight: '500', color: '#9CA3AF', marginTop: ms(3), marginBottom: ms(14) }}>
              {isHindi ? 'दैनिक चाय, लंच और विश्राम अंतराल' : 'Daily tea, lunch & rest intervals'} • {TODAY_DATE_STR}
            </Text>

            {breakRecords.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: ms(24) }}>
                <Ionicons name="time-outline" size={ms(32)} color="#9CA3AF" />
                <Text style={{ fontSize: ms(13), fontWeight: '600', color: '#4B5563', marginTop: ms(8) }}>
                  {isHindi ? 'आज कोई ब्रेक रिकॉर्ड नहीं है' : 'No break records for today'}
                </Text>
              </View>
            ) : (
              <View>
                {breakRecords.map((brk, idx) => {
                  const barColor =
                    brk.isActive
                      ? '#C62828'
                      : idx % 3 === 0
                      ? '#E59B25'
                      : idx % 3 === 1
                      ? '#6EA84F'
                      : '#C62828';
                  return (
                    <View
                      key={brk.breakNo}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingVertical: ms(14),
                        borderBottomWidth: idx === breakRecords.length - 1 ? 0 : 1,
                        borderBottomColor: '#F1F3F6',
                      }}
                    >
                      <View style={{ width: ms(92) }}>
                        <Text style={{ fontSize: ms(13), fontWeight: '700', color: '#262B36' }}>
                          {brk.startTime}
                        </Text>
                        <Text style={{ fontSize: ms(11), fontWeight: '500', color: '#9CA3AF', marginTop: ms(3) }}>
                          {isHindi ? 'तक ' : 'to '}
                          {brk.endTime}
                        </Text>
                      </View>

                      <View
                        style={{
                          width: ms(3),
                          height: ms(34),
                          borderRadius: 99,
                          backgroundColor: barColor,
                          marginHorizontal: ms(14),
                        }}
                      />

                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: ms(13.5), fontWeight: '600', color: '#262B36' }}>
                          {isHindi ? `ब्रेक #${brk.breakNo}` : `Break #${brk.breakNo}`}
                        </Text>
                        <Text style={{ fontSize: ms(11), fontWeight: '500', color: '#9CA3AF', marginTop: ms(2) }}>
                          {brk.isActive
                            ? isHindi ? 'ब्रेक अभी जारी है' : 'Break in progress'
                            : isHindi ? `अवधि: ${brk.durationMins} मिनट` : `Duration: ${brk.durationMins} mins • Completed`}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      )}
    </AppScreenContainer>
  );
};
