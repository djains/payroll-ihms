import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Image, RefreshControl, ScrollView, Platform } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './MonthlyCalendarScreen.styles';
import { AppScreenContainer, AppHeader } from '../../../components/common';
import { useTranslation } from '../../../i18n';
import { useNavigation, useNavigationState } from '../../../navigation/navigationContext';
import { DayAttendance } from '../../../types/api.types';
import { useAuthStore } from '../../../store/authStore';
import { staffApi, apiConfig, apiClient, API_ENDPOINTS } from '../../../api';
import { ms } from '../../../theme/responsive';
import { colors } from '../../../theme/colors';

const STATUS_COLORS: Record<string, string> = {
  PRESENT: '#6EA84F',    // Green
  HALF_DAY: '#E59B25',   // Amber
  ABSENT: '#EB5757',     // Red
  LEAVE: '#8B6CC9',      // Purple for Paid Leave
  WEEKLY_OFF: '#5B8DEF', // Blue
  HOLIDAY: '#2A9D8F',    // Teal for Paid Government Holiday (PH)
  UPCOMING: '#94A3B8',   // Slate Gray for Scheduled Future Days
};

const LOGS_COLLAPSED_COUNT = 3;

// Helper to get fresh local "today" components at render/call time
function getTodayParts() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, dateStr };
}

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

  const {
    year: TODAY_YEAR,
    month: TODAY_MONTH,
    day: TODAY_DAY,
    dateStr: TODAY_DATE_STR,
  } = getTodayParts();

  // Navigation state for month & year
  const [selectedYear, setSelectedYear] = useState<number>(TODAY_YEAR);
  const [selectedMonth, setSelectedMonth] = useState<number>(TODAY_MONTH);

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

  const [_policyInfo, setPolicyInfo] = useState<{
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
  const unitCode = (currentUser as any)?.scope?.unit_code || (currentUser as any)?.unitCode || (currentUser as any)?.unit_code || currentUser?.branchOrUnit || '';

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
          `/api/mobile/GetUserDetails/?userName=${encodeURIComponent(empCode)}`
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
    const dayStatusMap: Record<string, any> = {};
    try {
      const selMonth = String(selectedMonth + 1).padStart(2, '0');
      const selYear = selectedYear;
      const lastDay = String(new Date(selYear, selectedMonth + 1, 0).getDate()).padStart(2, '0');
      const dayStatusUrl = `/api/attendance/day-status/?date=${selYear}-${selMonth}-01&to=${selYear}-${selMonth}-${lastDay}&emp_code=${encodeURIComponent(empCode)}`;
      const portalUrl = `/api/attendance/android-logs-portal/attendance-logs/?from_date=01/${selMonth}/${selYear}&to_date=${lastDay}/${selMonth}/${selYear}&state_name=ALL&unit_code=ALL&client_code=ALL`;
      const [portalRes, dayStatusRes] = await Promise.all([
        apiClient.get<any>(portalUrl),
        apiClient.get<any>(dayStatusUrl).catch(() => null),
      ]);
      if (dayStatusRes?.success && dayStatusRes.data) {
        const dsRows = Array.isArray(dayStatusRes.data)
          ? dayStatusRes.data
          : dayStatusRes.data.results || [];
        dsRows.forEach((row: any) => {
          const key = String(row.att_date || row.date || '').slice(0, 10);
          if (key) dayStatusMap[key] = row;
        });
      }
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
        if (gazettedName) {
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

      const serverDay = !isBeforeJoining ? dayStatusMap[dateStr] : null;
      if (serverDay?.status) {
        const code = String(serverDay.status).trim().toUpperCase();
        if (code === 'P') status = 'PRESENT';
        else if (code === 'HD') status = 'HALF_DAY';
        else if (code === 'A') status = 'ABSENT';
        else if (code === 'WO') status = 'WEEKLY_OFF';
        else if (code === 'H') status = 'HOLIDAY';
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
          : serverDay?.shift_name
          ? serverDay.shift_name
          : holidayName
          ? `${holidayName} (Holiday)`
          : 'General Shift',
        ...(serverDay?.reason ? { reason: String(serverDay.reason) } : {}),
        ...(serverDay?.warning ? { warning: String(serverDay.warning) } : {}),
        ...(serverDay?.late_no_in_week != null ? { lateNoInWeek: Number(serverDay.late_no_in_week) } : {}),
      } as any);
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

  // Punch records list: collapsed to a few rows, "Show all" expands
  const [showAllLogs, setShowAllLogs] = useState<boolean>(false);
  useEffect(() => {
    setShowAllLogs(false);
  }, [selectedMonth, selectedYear]);

  /** Circle colour of a day on the calendar (null = no status circle). */
  const dayStatusColor = (d: DayAttendance): string | null => {
    if (d.totalHours === 'Before Joining') return null;
    if (d.status === 'UPCOMING') return d.holidayName ? STATUS_COLORS.HOLIDAY : null;
    return STATUS_COLORS[d.status] || null;
  };

  const statusLabel = (status: string): string => {
    const labels: Record<string, [string, string]> = {
      PRESENT: ['Present', 'उपस्थित'],
      HALF_DAY: ['Half Day', 'आधा दिन'],
      ABSENT: ['Absent', 'अनुपस्थित'],
      LEAVE: ['Leave', 'छुट्टी'],
      WEEKLY_OFF: ['Week Off', 'साप्ताहिक ऑफ'],
      HOLIDAY: ['Holiday', 'अवकाश'],
      UPCOMING: ['Upcoming', 'आगामी'],
    };
    const l = labels[status];
    return l ? (isHindi ? l[1] : l[0]) : status;
  };

  const weekdayShort = (dateStr: string): string => {
    const dt = new Date(`${dateStr}T00:00:00`);
    if (isNaN(dt.getTime())) return '';
    return isHindi
      ? ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'][dt.getDay()]
      : ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][dt.getDay()];
  };

  const formatLongDate = (dateStr: string): string => {
    const dt = new Date(`${dateStr}T00:00:00`);
    if (isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString(isHindi ? 'hi-IN' : 'en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  /** Snack icon / label of a break from its start time (12-3 PM = lunch, otherwise tea). */
  const breakKind = (startTime: string): { icon: string; label: string; color: string } => {
    const m = String(startTime || '').match(/(\d{1,2}):(\d{2})\s*([AaPp][Mm])?/);
    let hour = m ? parseInt(m[1], 10) : -1;
    if (m && m[3]) {
      const pm = m[3].toUpperCase() === 'PM';
      if (pm && hour < 12) hour += 12;
      if (!pm && hour === 12) hour = 0;
    }
    if (hour >= 12 && hour < 15) {
      return { icon: 'fast-food', label: isHindi ? 'लंच ब्रेक' : 'Lunch Break', color: '#E59B25' };
    }
    return { icon: 'cafe', label: isHindi ? 'चाय ब्रेक' : 'Tea Break', color: '#C62828' };
  };

  /** Total-hours cell: numeric hours as "8h 30m", descriptive values as-is.
   *  Handles "12.9 hrs", "8.0 hrs (Duty on Holiday...)", "0.0 hrs (Salary Cut)", "8.0h Shift"
   *  Converts decimal to hr+min, preserves any trailing suffix. */
  const fmtHours = (h?: string): string => {
    if (!h || h === 'Before Joining') return '—';
    // Match leading decimal number, optional h/hrs, optional trailing text
    const match = h.match(/^([\d.]+)\s*h(?:rs?)?\s*(.*)/i);
    if (!match) return h; // descriptive string — return as-is
    const n = parseFloat(match[1]);
    if (isNaN(n)) return h;
    const totalMins = Math.round(n * 60);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    let hm = '';
    if (hrs === 0 && mins === 0) hm = '0h';
    else if (hrs === 0) hm = `${mins}m`;
    else if (mins === 0) hm = `${hrs}h`;
    else hm = `${hrs}h ${mins}m`;
    const suffix = match[2].replace(/^\(|\)$/g, '').trim();
    return suffix ? `${hm} (${suffix})` : hm;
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
  const compliancePercent = effectiveDaysInMonth > 0
    ? Math.min(100, Math.round((totalPayablePresent / effectiveDaysInMonth) * 100))
    : 0;


  return (
    <AppScreenContainer
      scrollable
      backgroundColor={colors.background}
      contentContainerStyle={[styles.container, { backgroundColor: colors.background, paddingTop: ms(8) }]}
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
            <Text style={{ fontSize: ms(18), fontWeight: '800', fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }), color: '#111827', lineHeight: ms(22) }}>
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
      {/* ===== 1. MONTHLY SUMMARY CARD (with dashboard-style illustration) ===== */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryHeroRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.summaryLabel} numberOfLines={1}>
              {isHindi ? 'मासिक उपस्थिति' : 'Monthly Attendance'}
            </Text>
            <View style={styles.summaryScoreRow}>
              <Text style={styles.summaryScoreMain}>{isPriorMonth ? 0 : totalPayablePresent}</Text>
              <Text style={styles.summaryScoreTotal}>/ {daysInMonth}</Text>
            </View>
            <Text style={styles.summaryScoreUnit}>{isHindi ? 'कुल भुगतान दिवस' : 'Total Paid Days'}</Text>
            <View style={styles.compliancePill}>
              <Ionicons name="trending-up" size={ms(12)} color="#C62828" />
              <Text style={styles.compliancePillText} numberOfLines={1}>
                {compliancePercent}% {isHindi ? 'उपस्थिति दर' : 'Compliance'}
              </Text>
            </View>
          </View>

          {/* Calendar illustration (same drawn style as the dashboard scene) */}
          <View pointerEvents="none" style={styles.illustration}>
            <View style={styles.illoHalo}>
              <View style={styles.illoOrb} />
            </View>
            <View style={styles.illoShadow} />
            <View style={styles.illoPage}>
              <View style={styles.illoPageTop}>
                <View style={styles.illoRing} />
                <View style={styles.illoRing} />
              </View>
              <View style={styles.illoGrid}>
                {['#6EA84F', '#6EA84F', '#E59B25', '#E2E5EA', '#6EA84F', '#EB5757', '#6EA84F', '#5B8DEF', '#E2E5EA'].map(
                  (c, i) => (
                    <View key={`illo-${i}`} style={[styles.illoCell, { backgroundColor: c }]} />
                  )
                )}
              </View>
            </View>
            <View style={styles.illoCheck}>
              <Ionicons name="checkmark" size={ms(13)} color="#FFFFFF" />
            </View>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${compliancePercent}%` }]} />
        </View>

        <View style={styles.statsGrid}>
          {[
            { key: 'PRESENT', count: fullPresentCount, label: isHindi ? 'पूर्ण दिन' : 'Full Days' },
            { key: 'HALF_DAY', count: halfDayCount, label: isHindi ? 'आधे दिन' : 'Half Days' },
            { key: 'ABSENT', count: absentCount, label: isHindi ? 'अनुपस्थित' : 'Absent' },
            { key: 'LEAVE', count: leaveCount, label: isHindi ? 'छुट्टी' : 'Paid Leave' },
            { key: 'WEEKLY_OFF', count: weeklyOffCount, label: isHindi ? 'साप्ताहिक ऑफ' : 'Weekly Off' },
            { key: 'HOLIDAY', count: holidayCount, label: isHindi ? 'अवकाश' : 'Holiday' },
          ].map((s) => (
            <View key={s.key} style={styles.statItem}>
              <View style={[styles.statCircle, { backgroundColor: `${STATUS_COLORS[s.key]}1F`, borderColor: STATUS_COLORS[s.key] }]}>
                <Text style={[styles.statCount, { color: STATUS_COLORS[s.key] }]}>{s.count}</Text>
              </View>
              <Text style={styles.statLabel} numberOfLines={1}>{s.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* ===== 2. MAIN HISTORY CARD: MONTH NAV + CALENDAR + LOGS ===== */}
      <View style={styles.historyCard}>
        <View style={styles.monthHeader}>
          <Text style={styles.monthLabel}>{monthName}</Text>
          <View style={styles.monthNavBtns}>
            <TouchableOpacity
              style={styles.navCircleBtn}
              onPress={handlePrevMonth}
              activeOpacity={0.7}
              accessibilityLabel="Previous Month"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
            >
              <Ionicons name="chevron-back" size={ms(15)} color="#C62828" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.navCircleBtn}
              onPress={handleNextMonth}
              activeOpacity={0.7}
              accessibilityLabel="Next Month"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
            >
              <Ionicons name="chevron-forward" size={ms(15)} color="#C62828" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Quick month chips: live month + approved salary months */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.monthChipsRow}
        >
          {(() => {
            const isLiveActive = selectedMonth === TODAY_MONTH && selectedYear === TODAY_YEAR;
            return (
              <TouchableOpacity
                style={[styles.monthChip, isLiveActive && styles.monthChipActive]}
                onPress={() => handleSelectMonthPill(TODAY_MONTH + 1, TODAY_YEAR)}
                activeOpacity={0.75}
              >
                <Text style={[styles.monthChipText, isLiveActive && styles.monthChipTextActive]}>
                  {new Date(TODAY_YEAR, TODAY_MONTH, 1).toLocaleString('default', { month: 'short' })} {TODAY_YEAR}
                  {isHindi ? ' (लाइव)' : ' (Live)'}
                </Text>
              </TouchableOpacity>
            );
          })()}
          {approvedRecords.map((r) => {
            if (r.month - 1 === TODAY_MONTH && r.year === TODAY_YEAR) return null;
            const isChipActive = selectedMonth === r.month - 1 && selectedYear === r.year;
            const mShort = new Date(r.year, r.month - 1, 1).toLocaleString('default', { month: 'short' });
            return (
              <TouchableOpacity
                key={`${r.year}-${r.month}`}
                style={[styles.monthChip, isChipActive && styles.monthChipActive]}
                onPress={() => handleSelectMonthPill(r.month, r.year)}
                activeOpacity={0.75}
              >
                <Text style={[styles.monthChipText, isChipActive && styles.monthChipTextActive]}>
                  {mShort} {r.year} ({r.tot_days_present}/{r.month_days})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Weekday initials */}
        <View style={styles.weekdayRow}>
          {(isHindi ? ['र', 'सो', 'मं', 'बु', 'गु', 'शु', 'श'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S']).map((w, i) => (
            <View key={`wd-${i}`} style={styles.weekdayCol}>
              <Text style={styles.weekdayText}>{w}</Text>
            </View>
          ))}
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#C62828" />
            <Text style={styles.loadingText}>
              {isHindi ? `${monthName} के रिकॉर्ड लोड हो रहे हैं...` : `Loading records for ${monthName}...`}
            </Text>
          </View>
        ) : (
          <View style={styles.calendarGrid}>
            {/* Previous month trailing days (muted) */}
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => {
              const prevMonthDays = new Date(selectedYear, selectedMonth, 0).getDate();
              const num = prevMonthDays - firstDayOfWeek + idx + 1;
              return (
                <View key={`prev-${idx}`} style={styles.dayCell}>
                  <View style={styles.dayCircle}>
                    <Text style={styles.dayNumMuted}>{num}</Text>
                  </View>
                </View>
              );
            })}

            {days.map((day: DayAttendance, index: number) => {
              const dayNum = index + 1;
              const isToday =
                selectedYear === TODAY_YEAR && selectedMonth === TODAY_MONTH && dayNum === TODAY_DAY;
              const isSelected = selectedDay?.date === day.date;
              const statusColor = dayStatusColor(day);

              return (
                <TouchableOpacity
                  key={day.date}
                  style={styles.dayCell}
                  onPress={() => handleSelectDay(day)}
                  activeOpacity={0.7}
                  accessibilityLabel={`${day.date} ${day.status}`}
                >
                  <View
                    style={[
                      styles.dayCircle,
                      statusColor
                        ? { backgroundColor: `${statusColor}24`, borderColor: `${statusColor}66` }
                        : null,
                      isToday && !isSelected && styles.dayCircleToday,
                      isSelected && {
                        backgroundColor: statusColor || '#C62828',
                        borderColor: statusColor || '#C62828',
                      },
                      isSelected && styles.dayCircleSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayNumText,
                        statusColor ? { color: statusColor } : day.status === 'UPCOMING' ? styles.dayNumFuture : null,
                        isSelected && styles.dayNumTextSelected,
                      ]}
                    >
                      {dayNum}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            {/* Next month leading days (muted) to complete the last week */}
            {Array.from({ length: (7 - ((firstDayOfWeek + days.length) % 7)) % 7 }).map((_, idx) => (
              <View key={`next-${idx}`} style={styles.dayCell}>
                <View style={styles.dayCircle}>
                  <Text style={styles.dayNumMuted}>{idx + 1}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Status legend (colored circles) */}
        <View style={styles.legendRow}>
          {['PRESENT', 'HALF_DAY', 'ABSENT', 'LEAVE', 'WEEKLY_OFF', 'HOLIDAY'].map((k) => (
            <View key={k} style={styles.legendItem}>
              <View style={[styles.legendCircle, { backgroundColor: `${STATUS_COLORS[k]}24`, borderColor: STATUS_COLORS[k] }]} />
              <Text style={styles.legendText}>{statusLabel(k)}</Text>
            </View>
          ))}
        </View>

        {/* ===== Selected day panel ===== */}
        {selectedDay ? (
          <View style={styles.selPanel}>
            <View style={styles.selHeader}>
              <View
                style={[
                  styles.selDateBadge,
                  { backgroundColor: dayStatusColor(selectedDay) || '#94A3B8' },
                ]}
              >
                <Text style={styles.badgeNum}>{selectedDay.date.split('-')[2]}</Text>
                <Text style={styles.badgeDay}>{weekdayShort(selectedDay.date)}</Text>
              </View>
              <View style={styles.selHeaderText}>
                <Text style={styles.selDateTitle} numberOfLines={1}>{formatLongDate(selectedDay.date)}</Text>
                <View
                  style={[
                    styles.selStatusChip,
                    { backgroundColor: `${dayStatusColor(selectedDay) || '#94A3B8'}1F` },
                  ]}
                >
                  <View style={[styles.selStatusDot, { backgroundColor: dayStatusColor(selectedDay) || '#94A3B8' }]} />
                  <Text
                    style={[styles.selStatusText, { color: dayStatusColor(selectedDay) || '#64748B' }]}
                    numberOfLines={1}
                  >
                    {selectedDay.totalHours === 'Before Joining'
                      ? isHindi ? 'जॉइनिंग से पहले' : 'Before Joining'
                      : statusLabel(selectedDay.status)}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.selCloseBtn}
                onPress={() => setSelectedDay(null)}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Close selected day"
              >
                <Ionicons name="close" size={ms(16)} color="#6B7280" />
              </TouchableOpacity>
            </View>

            <View style={styles.selMetrics}>
              <View style={styles.selMetricCol}>
                <Ionicons name="log-in-outline" size={ms(16)} color="#6EA84F" />
                <Text style={styles.selMetricVal} numberOfLines={1}>{selectedDay.inTime || '—'}</Text>
                <Text style={styles.metricLbl}>{isHindi ? 'पंच इन' : 'Punch In'}</Text>
              </View>
              <View style={styles.selMetricDivider} />
              <View style={styles.selMetricCol}>
                <Ionicons name="log-out-outline" size={ms(16)} color="#EB5757" />
                <Text style={styles.selMetricVal} numberOfLines={1}>
                  {selectedDay.outTime && selectedDay.outTime !== 'No Punch' ? selectedDay.outTime : '—'}
                </Text>
                <Text style={styles.metricLbl}>{isHindi ? 'पंच आउट' : 'Punch Out'}</Text>
              </View>
              <View style={styles.selMetricDivider} />
              <View style={styles.selMetricCol}>
                <Ionicons name="time-outline" size={ms(16)} color="#C62828" />
                <Text style={styles.selMetricVal} numberOfLines={1}>{fmtHours(selectedDay.totalHours)}</Text>
                <Text style={styles.metricLbl}>{isHindi ? 'कुल घंटे' : 'Total Hours'}</Text>
              </View>
            </View>

            {selectedDay.holidayName ? (
              <View style={styles.dayNote}>
                <Ionicons name="gift-outline" size={ms(14)} color="#C62828" />
                <Text style={styles.dayNoteText} numberOfLines={2}>{selectedDay.holidayName}</Text>
              </View>
            ) : null}

            {((selectedDay as any).reason ||
              ((selectedDay.status === 'ABSENT' || selectedDay.status === 'HALF_DAY') &&
                selectedDay.totalHours !== 'Before Joining')) ? (
              <View
                style={[
                  styles.dayNote,
                  {
                    backgroundColor: selectedDay.status === 'ABSENT' ? '#FEF2F2' : '#FFFBEB',
                    borderColor: selectedDay.status === 'ABSENT' ? '#FECACA' : '#FDE68A',
                  },
                ]}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={ms(14)}
                  color={selectedDay.status === 'ABSENT' ? '#DC2626' : '#D97706'}
                />
                <Text
                  style={[
                    styles.dayNoteText,
                    { color: selectedDay.status === 'ABSENT' ? '#B91C1C' : '#B45309' },
                  ]}
                  numberOfLines={2}
                >
                  {(selectedDay as any).reason
                    ? `${isHindi ? 'कारण' : 'Reason'}: ${(selectedDay as any).reason}`
                    : selectedDay.status === 'ABSENT'
                    ? !selectedDay.inTime
                      ? isHindi
                        ? 'कारण: पंच-इन रिकॉर्ड नहीं मिला'
                        : 'Reason: No punch-in recorded'
                      : !selectedDay.outTime || selectedDay.outTime === 'No Punch'
                      ? isHindi
                        ? 'कारण: पंच-आउट नहीं हुआ (0 कार्य घंटे)'
                        : 'Reason: No punch-out (0 working hours)'
                      : isHindi
                      ? 'कारण: 5 घंटे से कम कार्य समय'
                      : 'Reason: Worked less than 5 hours'
                    : isHindi
                    ? 'कारण: शिफ्ट के पूरे घंटे पूरे नहीं हुए या साप्ताहिक लेट नियम'
                    : 'Reason: Worked less than full shift hours or weekly late rule'}
                </Text>
              </View>
            ) : null}

            {(selectedDay as any).warning ? (
              <View
                style={[
                  styles.dayNote,
                  { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
                ]}
              >
                <Ionicons name="warning-outline" size={ms(14)} color="#D97706" />
                <Text style={[styles.dayNoteText, { color: '#B45309' }]} numberOfLines={2}>
                  {(selectedDay as any).warning}
                  {(selectedDay as any).lateNoInWeek
                    ? ` (${isHindi ? 'सप्ताह में लेट' : 'Late #'}${(selectedDay as any).lateNoInWeek})`
                    : ''}
                </Text>
              </View>
            ) : null}

            {selectedDay.inImageUrl || selectedDay.outImageUrl ? (
              <View style={styles.photoRow}>
                {selectedDay.inImageUrl ? (
                  <View style={styles.photoItem}>
                    <Image
                      source={apiClient.getImageSource(selectedDay.inImageUrl) || { uri: apiConfig.getEndpoint(selectedDay.inImageUrl) }}
                      style={styles.photoThumb}
                      resizeMode="cover"
                    />
                    <Text style={styles.photoCaption}>{isHindi ? 'पंच इन' : 'Punch In'}</Text>
                  </View>
                ) : null}
                {selectedDay.outImageUrl ? (
                  <View style={styles.photoItem}>
                    <Image
                      source={apiClient.getImageSource(selectedDay.outImageUrl) || { uri: apiConfig.getEndpoint(selectedDay.outImageUrl) }}
                      style={styles.photoThumb}
                      resizeMode="cover"
                    />
                    <Text style={styles.photoCaption}>{isHindi ? 'पंच आउट' : 'Punch Out'}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* ===== Punch records list with Show all / Show less ===== */}
        {(() => {
          // Only real punches of days that have already come: inTime must be an actual clock time
          // ("Weekly Off", "Paid Holiday", "Scheduled", "Approved Muster"... are not punches)
          const allRows: DayAttendance[] = days
            .filter((d) => d.date <= TODAY_DATE_STR && /\d{1,2}:\d{2}/.test(d.inTime || ''))
            .slice()
            .reverse();
          const rows = showAllLogs ? allRows : allRows.slice(0, LOGS_COLLAPSED_COUNT);
          const canToggle = allRows.length > LOGS_COLLAPSED_COUNT;

          return (
            <>
              <View style={styles.logsHeader}>
                <Text style={styles.logsTitle}>
                  {isHindi ? 'पंच रिकॉर्ड' : 'Punch Records'}
                  <Text style={styles.logsCount}>{`  ${allRows.length}`}</Text>
                </Text>
              </View>

              {!loading && allRows.length === 0 ? (
                <View style={styles.logsEmpty}>
                  <Ionicons name="finger-print-outline" size={ms(28)} color="#9CA3AF" />
                  <Text style={styles.logsEmptyText}>
                    {isHindi ? 'इस महीने कोई पंच रिकॉर्ड नहीं' : 'No punch records this month'}
                  </Text>
                </View>
              ) : (
                <View>
                  {rows.map((d) => {
                    const isActiveRow = selectedDay?.date === d.date;
                    return (
                      <TouchableOpacity
                        key={`log-${d.date}`}
                        style={[styles.logRow, isActiveRow && styles.logRowActive]}
                        activeOpacity={0.8}
                        onPress={() => handleSelectDay(d)}
                      >
                        <View style={[styles.dateBadge, { backgroundColor: dayStatusColor(d) || '#94A3B8' }]}>
                          <Text style={styles.badgeNum}>{d.date.split('-')[2]}</Text>
                          <Text style={styles.badgeDay}>{weekdayShort(d.date)}</Text>
                        </View>
                        <View style={styles.logMetrics}>
                          <View style={styles.metricCol}>
                            <Text style={styles.metricVal} numberOfLines={1}>{d.inTime || '—'}</Text>
                            <Text style={styles.metricLbl}>{isHindi ? 'पंच इन' : 'Punch In'}</Text>
                          </View>
                          <View style={styles.metricCol}>
                            <Text style={styles.metricVal} numberOfLines={1}>
                              {d.outTime && d.outTime !== 'No Punch' ? d.outTime : '—'}
                            </Text>
                            <Text style={styles.metricLbl}>{isHindi ? 'पंच आउट' : 'Punch Out'}</Text>
                          </View>
                          <View style={styles.metricCol}>
                            <Text style={styles.metricVal} numberOfLines={1}>{fmtHours(d.totalHours)}</Text>
                            <Text style={styles.metricLbl}>{isHindi ? 'कुल घंटे' : 'Total Hours'}</Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}

                  {canToggle ? (
                    <TouchableOpacity
                      style={styles.showMoreBtn}
                      onPress={() => setShowAllLogs((v) => !v)}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.showMoreText}>
                        {showAllLogs
                          ? isHindi ? 'कम देखें' : 'Show less'
                          : isHindi
                          ? `सभी देखें (${allRows.length})`
                          : `Show all (${allRows.length})`}
                      </Text>
                      <Ionicons
                        name={showAllLogs ? 'chevron-up' : 'chevron-down'}
                        size={ms(15)}
                        color="#C62828"
                      />
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}
            </>
          );
        })()}
      </View>
      </>
      ) : (
        /* TAB 2: BREAK TIME RECORDS (left illustration + snack icons, times on the right) */
        <View style={styles.breakCard}>
          {/* Banner: illustration left, totals right */}
          <View style={styles.breakBanner}>
            <View pointerEvents="none" style={styles.breakIllo}>
              <View style={styles.breakIlloHalo}>
                <View style={styles.breakIlloCup}>
                  <Ionicons name="cafe" size={ms(34)} color="#C62828" />
                </View>
              </View>
              <View style={[styles.breakIlloBadge, { left: 0, bottom: ms(4) }]}>
                <Ionicons name="fast-food" size={ms(15)} color="#E59B25" />
              </View>
              <View style={[styles.breakIlloBadge, { right: ms(2), top: ms(2) }]}>
                <Ionicons name="pizza" size={ms(14)} color="#EB5757" />
              </View>
              <View style={[styles.breakIlloBadge, { right: 0, bottom: ms(10) }]}>
                <Ionicons name="ice-cream" size={ms(13)} color="#8B6CC9" />
              </View>
              <View style={styles.breakIlloShadow} />
            </View>

            <View style={styles.breakBannerText}>
              <Text style={styles.breakBannerLabel}>{isHindi ? 'आज का ब्रेक' : "Today's Break"}</Text>
              <View style={styles.breakTotalRow}>
                <Text style={styles.breakTotalValue}>{totalBreakMins}</Text>
                <Text style={styles.breakTotalUnit}>{isHindi ? 'मिनट' : 'mins'}</Text>
              </View>
              <View style={styles.breakCountPill}>
                <Ionicons name="restaurant-outline" size={ms(12)} color="#C62828" />
                <Text style={styles.breakCountText}>
                  {breakRecords.length} {isHindi ? 'ब्रेक' : breakRecords.length === 1 ? 'break' : 'breaks'}
                </Text>
              </View>
            </View>
          </View>

          {/* Break rows */}
          <View style={styles.breakBody}>
            <Text style={styles.breakTitle}>{isHindi ? 'ब्रेक टाइम लॉग्स' : 'Break Time Logs'}</Text>
            <Text style={styles.breakSubtitle}>
              {isHindi ? 'चाय, लंच और विश्राम अंतराल' : 'Tea, lunch & rest intervals'} • {TODAY_DATE_STR}
            </Text>

            {breakRecords.length === 0 ? (
              <View style={styles.logsEmpty}>
                <Ionicons name="cafe-outline" size={ms(30)} color="#9CA3AF" />
                <Text style={styles.logsEmptyText}>
                  {isHindi ? 'आज कोई ब्रेक रिकॉर्ड नहीं है' : 'No break records for today'}
                </Text>
              </View>
            ) : (
              breakRecords.map((brk) => {
                const kind = breakKind(brk.startTime);
                return (
                  <View key={brk.breakNo} style={styles.breakRow}>
                    <View style={[styles.breakIconBox, { backgroundColor: `${kind.color}1F` }]}>
                      <Ionicons name={kind.icon} size={ms(20)} color={kind.color} />
                    </View>

                    <View style={styles.breakRowMid}>
                      <Text style={styles.breakRowTitle} numberOfLines={1}>
                        {kind.label} #{brk.breakNo}
                      </Text>
                      <View
                        style={[
                          styles.breakStatusPill,
                          { backgroundColor: brk.isActive ? '#FCE8E8' : '#EEF6EA' },
                        ]}
                      >
                        <View
                          style={[
                            styles.breakStatusDot,
                            { backgroundColor: brk.isActive ? '#C62828' : '#6EA84F' },
                          ]}
                        />
                        <Text
                          style={[
                            styles.breakStatusText,
                            { color: brk.isActive ? '#C62828' : '#4E8A33' },
                          ]}
                        >
                          {brk.isActive
                            ? isHindi ? 'जारी है' : 'In progress'
                            : isHindi ? `${brk.durationMins} मिनट` : `${brk.durationMins} mins`}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.breakTimes}>
                      <Text style={styles.breakTimeStart}>{brk.startTime}</Text>
                      <Text style={styles.breakTimeEnd}>
                        {isHindi ? 'से ' : 'to '}
                        {brk.endTime}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        </View>
      )}
    </AppScreenContainer>
  );
};
