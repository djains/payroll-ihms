import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  RefreshControl,
  Modal,
  StyleSheet,
  Dimensions,
} from 'react-native';
import {
  AppScreenContainer,
  AppHeader,
  AppCard,
  AppIcon,
  AppButton,
} from '../../../components/common';
import { useNavigation } from '../../../navigation';
import { useTenantStore } from '../../../store/tenantStore';
import { useAuthStore } from '../../../store/authStore';
import { showToast } from '../../../store/toastStore';
import { apiClient } from '../../../api/client';
import { apiConfig } from '../../../api/config';
import {
  saveAttendanceExcel,
  saveMonthlyCalendarExcel,
  ExcelAttendanceRow,
  MonthlyPolicy,
  extractDayOfMonth,
  parseWeekOffDays,
} from '../../../utils/excelExport';
import { staffApi } from '../../../api';
import { colors, ms } from '../../../theme';
import { useTranslation } from '../../../i18n';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// In-memory instant cache for today's company attendance records
export const companyAttendanceReviewCache: {
  dateFormatted: string;
  records: AttendancePunchRecord[];
  timestamp: number;
} = {
  dateFormatted: '',
  records: [],
  timestamp: 0,
};

interface AttendancePunchRecord {
  emp_code: string;
  EMP_NAME: string;
  client_name?: string;
  unit_name?: string;
  unit_code?: string;
  state_name?: string;
  address?: string;
  distances?: string;
  Date_Time?: string;
  camera_intime?: string;
  camera_outtime?: string;
  attendances_intime?: string;
  attendances_outtime?: string;
  Camera_intime_images?: string;
  Camera_outtime_images?: string;
  Attendances_intime_images?: string;
  Attendances_outtime_images?: string;
}

const formatPunchTime = (raw?: string): { formatted: string; isPending: boolean } => {
  if (
    !raw ||
    raw.trim() === '' ||
    raw.includes('Not Logged') ||
    raw.includes('Not Punched') ||
    raw.toLowerCase().includes('pending')
  ) {
    return { formatted: 'Pending', isPending: true };
  }
  const s = raw.trim();
  // Check if it has time like "18/11/2026 08:09:39 AM"
  const match12 = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])/);
  if (match12) {
    const hh = match12[1].padStart(2, '0');
    const mm = match12[2];
    const ampm = match12[3].toUpperCase();
    return { formatted: `${hh}:${mm} ${ampm}`, isPending: false };
  }
  // Try 24-hr format "HH:mm:ss" or ISO
  const match24 = s.match(/(?:^|\s|T)(\d{1,2}):(\d{2})(?::\d{2})?(?:$|\s|Z)/);
  if (match24) {
    let h = parseInt(match24[1], 10);
    const m = match24[2];
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return { formatted: `${String(h).padStart(2, '0')}:${m} ${ampm}`, isPending: false };
  }
  return { formatted: s, isPending: false };
};

export const CompanyAttendanceReviewScreen: React.FC = () => {
  const { goBack } = useNavigation();
  const { isHindi } = useTranslation();
  const { currentCompany } = useTenantStore();
  const { currentUser } = useAuthStore();
  const brandColor = colors.primary; // app theme (crimson)

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth()); // 0-indexed
  const [selectedDay, setSelectedDay] = useState<number>(now.getDate());

  const todayFormatted = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  const hasCachedToday =
    companyAttendanceReviewCache.dateFormatted === todayFormatted &&
    companyAttendanceReviewCache.records.length > 0;

  const [loading, setLoading] = useState<boolean>(!hasCachedToday);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [records, setRecords] = useState<AttendancePunchRecord[]>(
    hasCachedToday ? companyAttendanceReviewCache.records : []
  );
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [exportingType, setExportingType] = useState<'daily' | 'monthly' | null>(null);

  // Live client-side employee filter by name, code or branch
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => {
      const name = String(r.EMP_NAME || '').toLowerCase();
      const code = String(r.emp_code || '').toLowerCase();
      const unit = String(r.unit_name || r.unit_code || '').toLowerCase();
      const addr = String(r.address || '').toLowerCase();
      return name.includes(q) || code.includes(q) || unit.includes(q) || addr.includes(q);
    });
  }, [records, searchQuery]);

  // Zoom Modal
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title: string;
    empName: string;
    time: string;
  } | null>(null);

  // Month navigation
  const monthDate = useMemo(() => new Date(selectedYear, selectedMonth, 1), [selectedYear, selectedMonth]);
  const monthName = useMemo(
    () => monthDate.toLocaleString(isHindi ? 'hi-IN' : 'default', { month: 'long', year: 'numeric' }),
    [monthDate, isHindi]
  );
  const daysInMonth = useMemo(() => new Date(selectedYear, selectedMonth + 1, 0).getDate(), [selectedYear, selectedMonth]);
  const firstDayOfWeek = useMemo(() => new Date(selectedYear, selectedMonth, 1).getDay(), [selectedYear, selectedMonth]);

  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
    setSelectedDay(1);
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
    setSelectedDay(1);
  };

  const handleJumpToToday = () => {
    const today = new Date();
    setSelectedYear(today.getFullYear());
    setSelectedMonth(today.getMonth());
    setSelectedDay(today.getDate());
  };

  const fetchSeqRef = useRef(0);

  // Fetch Attendance for the selected date
  const fetchDayAttendance = useCallback(async () => {
    const reqId = ++fetchSeqRef.current;
    setLoading(true);
    setErrorMsg('');
    try {
      const dStr = String(selectedDay).padStart(2, '0');
      const mStr = String(selectedMonth + 1).padStart(2, '0');
      const yStr = String(selectedYear);
      const dateFormatted = `${dStr}/${mStr}/${yStr}`;

      const base = apiConfig.getBaseUrl().replace(/\/+$/, '');
      const url = `/api/attendance/android-logs-portal/attendance-logs/?from_date=${dateFormatted}&to_date=${dateFormatted}&state_name=ALL&unit_code=ALL&client_code=ALL`;

      console.log('[CompanyAttendanceReview] Fetching logs for date:', dateFormatted, url);
      const res = await apiClient.get<any>(url);
      if (reqId !== fetchSeqRef.current) return;

      if (res.success && res.data) {
        const list = Array.isArray(res.data)
          ? res.data
          : res.data.results || [];
        setRecords(list);
        if (dateFormatted === todayFormatted) {
          companyAttendanceReviewCache.dateFormatted = todayFormatted;
          companyAttendanceReviewCache.records = list;
          companyAttendanceReviewCache.timestamp = Date.now();
        }
      } else {
        // Fallback: If portal logs returns empty or 403, try generic android-logs
        const altUrl = `/api/attendance/android-logs/?date_time__date=${yStr}-${mStr}-${dStr}`;
        const altRes = await apiClient.get<any>(altUrl);
        if (reqId !== fetchSeqRef.current) return;
        if (altRes.success && altRes.data) {
          const altList = Array.isArray(altRes.data) ? altRes.data : altRes.data.results || [];
          setRecords(altList);
          if (dateFormatted === todayFormatted) {
            companyAttendanceReviewCache.dateFormatted = todayFormatted;
            companyAttendanceReviewCache.records = altList;
            companyAttendanceReviewCache.timestamp = Date.now();
          }
        } else {
          setRecords([]);
          if (res.error) {
            setErrorMsg(res.error);
          }
        }
      }
    } catch (err: any) {
      if (reqId !== fetchSeqRef.current) return;
      console.warn('[CompanyAttendanceReview] Error fetching attendance:', err);
      setErrorMsg(err?.message || (isHindi ? 'कंपनी उपस्थिति लॉग लोड नहीं हो सके।' : 'Could not load company attendance logs.'));
      setRecords([]);
    } finally {
      if (reqId === fetchSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [selectedDay, selectedMonth, selectedYear, isHindi]);

  useEffect(() => {
    fetchDayAttendance();
  }, [fetchDayAttendance]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchDayAttendance();
  };

  const parseDateToSortKey = (dateStr: string): { sortKey: number; dayName: string } => {
    const clean = String(dateStr || '').trim().split(/[ T]/)[0];
    let dObj: Date | null = null;
    if (clean.includes('/')) {
      const [dd, mm, yyyy] = clean.split('/');
      if (dd && mm && yyyy) dObj = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    } else if (clean.includes('-')) {
      const parts = clean.split('-');
      if (parts[0]?.length === 4) {
        dObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      } else if (parts.length === 3) {
        dObj = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
      }
    }
    if (!dObj || isNaN(dObj.getTime())) {
      return { sortKey: 0, dayName: '' };
    }
    const y = dObj.getFullYear();
    const m = dObj.getMonth() + 1;
    const d = dObj.getDate();
    const dayName = dObj.toLocaleDateString('en-US', { weekday: 'long' });
    return { sortKey: y * 10000 + m * 100 + d, dayName };
  };

  const mapRecordsToExcelRows = (list: AttendancePunchRecord[], fallbackDate: string): ExcelAttendanceRow[] => {
    const mapped = list.map((item) => {
      const addrStr = String(item.address || '');
      const upperAddr = addrStr.toUpperCase();
      const mode = upperAddr.startsWith('[WFH]')
        ? 'WFH'
        : upperAddr.startsWith('[OFFSITE]')
        ? 'OFFSITE'
        : 'ONSITE';
      const inRaw = item.camera_intime || item.attendances_intime || item.Date_Time || '';
      const outRaw = item.camera_outtime || item.attendances_outtime || '';
      const rawDate = String(item.Date_Time || fallbackDate).split(' ')[0];
      const { sortKey, dayName } = parseDateToSortKey(rawDate);
      return {
        sortKey,
        row: {
          empCode: item.emp_code || '',
          empName: item.EMP_NAME || 'Staff Member',
          workMode: mode,
          unitName: item.unit_name || item.unit_code || 'Site',
          date: rawDate,
          day: dayName,
          punchIn: formatPunchTime(inRaw).formatted,
          punchOut: formatPunchTime(outRaw).formatted,
          distance: item.distances ? String(item.distances) : '0',
          address: addrStr,
        } as ExcelAttendanceRow,
      };
    });

    mapped.sort((a, b) => {
      if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
      return a.row.empCode.localeCompare(b.row.empCode);
    });

    return mapped.map((m) => m.row);
  };

  const handleExportDaily = async () => {
    if (exportingType) return;
    const list = filteredRecords.length > 0 ? filteredRecords : records;
    if (list.length === 0) {
      showToast({
        type: 'info',
        title: isHindi ? 'कोई डेटा नहीं' : 'No Data',
        message: isHindi ? 'इस दिनांक के लिए निर्यात करने हेतु कोई पंच रिकॉर्ड नहीं है।' : 'No punch records to export for this date.',
      });
      return;
    }
    setExportingType('daily');
    try {
      const dStr = String(selectedDay).padStart(2, '0');
      const mStr = String(selectedMonth + 1).padStart(2, '0');
      const yStr = String(selectedYear);
      const fileName = `Attendance_Daily_${dStr}-${mStr}-${yStr}.xlsx`;
      const rows = mapRecordsToExcelRows(list, `${dStr}/${mStr}/${yStr}`);
      const savedPath = await saveAttendanceExcel(fileName, rows, `Daily ${dStr}-${mStr}-${yStr}`);
      showToast({
        type: 'success',
        title: isHindi ? 'एक्सेल डाउनलोड हुआ' : 'Excel Downloaded',
        message: isHindi ? `${savedPath} पर सहेजा गया` : `Saved to ${savedPath}`,
      });
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'निर्यात विफल' : 'Export Failed',
        message: e?.message || (isHindi ? 'एक्सेल निर्यात नहीं हो सका।' : 'Could not export Excel.'),
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleExportMonthly = async () => {
    if (exportingType) return;
    setExportingType('monthly');
    try {
      const mStr = String(selectedMonth + 1).padStart(2, '0');
      const yStr = String(selectedYear);
      const lastDay = String(new Date(selectedYear, selectedMonth + 1, 0).getDate()).padStart(2, '0');
      const fromStr = `01/${mStr}/${yStr}`;
      const toStr = `${lastDay}/${mStr}/${yStr}`;
      const url = `/api/attendance/android-logs-portal/attendance-logs/?from_date=${fromStr}&to_date=${toStr}&state_name=ALL&unit_code=ALL&client_code=ALL`;
      const res = await apiClient.get<any>(url);
      let list: AttendancePunchRecord[] = [];
      if (res.success && res.data) {
        list = Array.isArray(res.data) ? res.data : res.data.results || [];
      }
      if (list.length === 0) {
        showToast({ type: 'info', title: 'No Data', message: `No punch records found for ${mStr}/${yStr}.` });
        return;
      }
      const fileName = `Attendance_Monthly_${mStr}-${yStr}.xlsx`;
      const punches = list.map((item) => ({
        empCode: item.emp_code || '',
        empName: item.EMP_NAME || 'Staff Member',
        unitName: item.unit_name || item.unit_code || 'Site',
        dateStr: String(item.Date_Time || fromStr).split(' ')[0],
        inTime: item.camera_intime || item.attendances_intime || '',
        outTime: item.camera_outtime || item.attendances_outtime || '',
      }));

      // Gazetted holidays of the selected month (read-only GET)
      const holidays: Record<number, string> = {};
      try {
        const hRes = await staffApi.getHolidays();
        const hList: any[] = hRes.success && hRes.data
          ? (Array.isArray(hRes.data.results) ? hRes.data.results : Array.isArray(hRes.data) ? hRes.data : [])
          : [];
        hList.forEach((h: any) => {
          const day = extractDayOfMonth(String(h.holiday_date || ''), selectedYear, selectedMonth);
          if (day !== null) holidays[day] = h.occassion || h.holiday_name || 'Paid Holiday';
        });
      } catch {
        // holidays unavailable -> those days fall back to WO / A
      }

      // Each employee's attendance policy (full / half hours, week off), 6 requests at a time
      const policies: Record<string, MonthlyPolicy> = {};
      const empCodes = Array.from(new Set(punches.map((p) => String(p.empCode).trim()).filter(Boolean)));
      for (let i = 0; i < empCodes.length; i += 6) {
        await Promise.all(
          empCodes.slice(i, i + 6).map(async (code) => {
            try {
              const pRes = await staffApi.getPolicyThresholds(code);
              if (pRes.success && pRes.data) {
                const pData = pRes.data as any;
                policies[code] = {
                  workingHours: Number(pData.working_hours) || 8,
                  shortHours: Number(pData.short_hours) || 4,
                  weekOffDays: parseWeekOffDays(pData.weak_off) || [0],
                };
              }
            } catch {
              // fall back to default policy (8h / 4h / Sunday)
            }
          })
        );
      }

      const savedPath = await saveMonthlyCalendarExcel(
        fileName,
        punches,
        selectedYear,
        selectedMonth,
        `Monthly ${mStr}-${yStr}`,
        { policies, holidays }
      );
      showToast({ type: 'success', title: 'Monthly Excel Downloaded', message: `Saved to ${savedPath}` });
    } catch (e: any) {
      showToast({ type: 'error', title: 'Export Failed', message: e?.message || 'Could not export monthly Excel.' });
    } finally {
      setExportingType(null);
    }
  };

  const buildImageUrl = (fileName?: string) => {
    if (!fileName || !fileName.trim()) return '';
    if (fileName.startsWith('http')) return fileName;
    const base = apiConfig.getBaseUrl().replace(/\/+$/, '');
    const clean = fileName.startsWith('/') ? fileName.substring(1) : fileName;
    if (clean.startsWith('media/')) {
      return `${base}/${clean}`;
    }
    return `${base}/media/attendance_images/${clean}`;
  };

  const selectedDateLabel = useMemo(() => {
    const d = new Date(selectedYear, selectedMonth, selectedDay);
    return d.toLocaleDateString(isHindi ? 'hi-IN' : 'en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, [selectedYear, selectedMonth, selectedDay, isHindi]);

  const isTodaySelected =
    now.getFullYear() === selectedYear &&
    now.getMonth() === selectedMonth &&
    now.getDate() === selectedDay;

  return (
    <AppScreenContainer
      scrollable
      header={
        <View style={uiStyles.headerWrapper}>
          <AppHeader
            title={isHindi ? 'कंपनी उपस्थिति समीक्षा' : 'Company Attendance Review'}
            subtitle={`${currentCompany?.name || (isHindi ? 'सभी शाखाएँ' : 'All Branches')} • ${isHindi ? 'पंच इन और आउट फोटो' : 'Punch In & Out Photos'}`}
            onBack={goBack}
          />
        </View>
      }
      contentContainerStyle={uiStyles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* 1. Month Navigation Header Card */}
      <AppCard style={uiStyles.navCard}>
        <View style={uiStyles.navRow}>
          <TouchableOpacity
            style={uiStyles.navArrowBtn}
            onPress={handlePrevMonth}
            activeOpacity={0.7}
          >
            <Text style={uiStyles.navArrowText}>‹</Text>
          </TouchableOpacity>

          <View style={uiStyles.monthTitleContainer}>
            <Text style={uiStyles.monthTitleText}>{monthName}</Text>
            <Text style={uiStyles.monthSubText}>{isHindi ? 'पंच देखने के लिए नीचे किसी भी दिनांक पर टैप करें' : 'Tap any date below to inspect punches'}</Text>
          </View>

          <TouchableOpacity
            style={uiStyles.navArrowBtn}
            onPress={handleNextMonth}
            activeOpacity={0.7}
          >
            <Text style={uiStyles.navArrowText}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Quick Today Jump Button */}
        {!isTodaySelected && (
          <TouchableOpacity
            style={[uiStyles.todayBtn, { borderColor: brandColor }]}
            onPress={handleJumpToToday}
            activeOpacity={0.8}
          >
            <AppIcon name="calendar" size={13} color={brandColor} />
            <Text style={[uiStyles.todayBtnText, { color: brandColor }]}>{isHindi ? 'आज पर जाएँ' : 'Jump to Today'}</Text>
          </TouchableOpacity>
        )}

        {/* Calendar Day of Week Header */}
        <View style={uiStyles.weekDaysRow}>
          {(isHindi ? ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']).map((w, idx) => (
            <View key={idx} style={uiStyles.weekDayCol}>
              <Text style={[uiStyles.weekDayText, idx === 0 && { color: '#EF4444' }]}>{w}</Text>
            </View>
          ))}
        </View>

        {/* Calendar Grid */}
        <View style={uiStyles.calendarGrid}>
          {/* Blank offset cells for starting day */}
          {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
            <View key={`empty-${idx}`} style={uiStyles.dayCol} />
          ))}

          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const dayNum = idx + 1;
            const isSelected = selectedDay === dayNum;
            const isToday =
              now.getFullYear() === selectedYear &&
              now.getMonth() === selectedMonth &&
              now.getDate() === dayNum;

            return (
              <View key={`day-${dayNum}`} style={uiStyles.dayCol}>
                <TouchableOpacity
                  style={[
                    uiStyles.dayBox,
                    isToday && uiStyles.dayBoxToday,
                    isSelected && { backgroundColor: brandColor, borderColor: brandColor },
                  ]}
                  onPress={() => setSelectedDay(dayNum)}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      uiStyles.dayNumText,
                      isSelected && { color: '#FFFFFF', fontWeight: '800' },
                      isToday && !isSelected && { color: brandColor, fontWeight: '700' },
                    ]}
                  >
                    {dayNum}
                  </Text>
                  {isToday && !isSelected && <View style={[uiStyles.todayDot, { backgroundColor: brandColor }]} />}
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      </AppCard>

      {/* 2. Selected Date Punch Summary Banner */}
      <View style={uiStyles.summaryBanner}>
        <View style={uiStyles.summaryBannerLeft}>
          <View style={uiStyles.calendarIconWrap}>
            <AppIcon name="calendar" size={16} color="#C62828" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={uiStyles.summaryDateTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {selectedDateLabel}
            </Text>
            <Text style={uiStyles.summarySubText} numberOfLines={2}>
              {loading
                ? (isHindi ? 'पंच प्राप्त किए जा रहे हैं...' : 'Fetching punches...')
                : (isHindi ? `${records.length} कर्मचारियों ने उपस्थिति दर्ज की` : `${records.length} Employees Logged Attendance`)}
            </Text>
          </View>
        </View>

        <View style={[uiStyles.countBadge, { backgroundColor: records.length > 0 ? '#DCFCE7' : '#F1F5F9' }]}>
          <Text
            style={[
              uiStyles.countBadgeText,
              { color: records.length > 0 ? '#16A34A' : '#64748B' },
            ]}
            numberOfLines={1}
          >
            {records.length} {isHindi ? 'उपस्थित' : 'Present'}
          </Text>
        </View>
      </View>

      {/* 2a. Daily & Weekly Excel Download Buttons */}
      <View style={{ flexDirection: 'row', gap: ms(10), marginBottom: ms(12) }}>
        <TouchableOpacity
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: ms(6),
            backgroundColor: '#0F172A',
            paddingVertical: ms(10),
            paddingHorizontal: ms(8),
            borderRadius: ms(10),
          }}
          onPress={handleExportDaily}
          disabled={exportingType !== null}
          activeOpacity={0.85}
        >
          {exportingType === 'daily' ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <AppIcon name="download" size={15} color="#FFFFFF" />
          )}
          <Text style={{ color: '#FFFFFF', fontSize: ms(12), fontWeight: '700' }} numberOfLines={1}>
            {isHindi ? 'दैनिक एक्सेल' : 'Daily Excel'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: ms(6),
            backgroundColor: '#047857',
            paddingVertical: ms(10),
            paddingHorizontal: ms(8),
            borderRadius: ms(10),
          }}
          onPress={handleExportMonthly}
          disabled={exportingType !== null}
          activeOpacity={0.85}
        >
          {exportingType === 'monthly' ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <AppIcon name="download" size={15} color="#FFFFFF" />
          )}
          <Text style={{ color: '#FFFFFF', fontSize: ms(12), fontWeight: '700' }} numberOfLines={1}>
            {isHindi ? 'मासिक एक्सेल' : 'Monthly Excel'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 2b. Employee Search Bar */}
      {records.length > 0 && (
        <>
          <View style={uiStyles.searchContainer}>
            <View style={uiStyles.searchIconWrap}>
              <AppIcon name="search" size={16} color="#64748B" />
            </View>
            <TextInput
              style={uiStyles.searchInput}
              placeholder={isHindi ? 'कर्मचारी के नाम, कोड (H00001) या यूनिट से खोजें...' : 'Search employee by name, code (H00001) or unit...'}
              placeholderTextColor="#94A3B8"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.trim().length > 0 && (
              <TouchableOpacity
                style={uiStyles.searchClearBtn}
                onPress={() => setSearchQuery('')}
                activeOpacity={0.7}
              >
                <Text style={uiStyles.searchClearText}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          {searchQuery.trim().length > 0 && (
            <Text style={uiStyles.searchCountText}>
              {isHindi
                ? `${records.length} में से ${filteredRecords.length} कर्मचारी दिखाए जा रहे हैं`
                : `Showing ${filteredRecords.length} of ${records.length} staff`}
            </Text>
          )}
        </>
      )}

      {/* 3. Employee Attendance & Real Photos List */}
      {loading && !refreshing ? (
        <View style={uiStyles.loadingBox}>
          <ActivityIndicator size="large" color={brandColor} />
          <Text style={uiStyles.loadingText}>
            {isHindi ? 'क्लाउड डेटाबेस से पंच इन/आउट फोटो प्राप्त किए जा रहे हैं...' : 'Fetching punch in/out photos from cloud database...'}
          </Text>
        </View>
      ) : records.length === 0 ? (
        <AppCard style={uiStyles.emptyCard}>
          <AppIcon name="camera" size={38} color="#CBD5E1" />
          <Text style={uiStyles.emptyTitle}>{isHindi ? 'इस दिनांक को कोई पंच नहीं' : 'No Punches on this Date'}</Text>
          <Text style={uiStyles.emptySubtext}>
            {isHindi
              ? `${selectedDateLabel} के लिए कोई कर्मचारी पंच लॉग या सेल्फी प्रमाण दर्ज नहीं किए गए।`
              : `No employee punch logs or selfie proofs were recorded for ${selectedDateLabel}.`}
          </Text>
          {errorMsg ? <Text style={uiStyles.errorHintText}>{isHindi ? `नोट: ${errorMsg}` : `Note: ${errorMsg}`}</Text> : null}
        </AppCard>
      ) : filteredRecords.length === 0 ? (
        <AppCard style={uiStyles.emptyCard}>
          <AppIcon name="search" size={36} color="#CBD5E1" />
          <Text style={uiStyles.emptyTitle}>{isHindi ? 'कोई मेल खाने वाला कर्मचारी नहीं' : 'No Matching Employee'}</Text>
          <Text style={uiStyles.emptySubtext}>
            {isHindi
              ? `${selectedDateLabel} को "${searchQuery}" से मेल खाने वाला कोई पंच रिकॉर्ड नहीं मिला।`
              : `No punch record found matching "${searchQuery}" on ${selectedDateLabel}.`}
          </Text>
          <TouchableOpacity
            style={uiStyles.clearFilterBtn}
            onPress={() => setSearchQuery('')}
            activeOpacity={0.8}
          >
            <Text style={uiStyles.clearFilterBtnText}>{isHindi ? 'खोज फ़िल्टर साफ़ करें' : 'Clear Search Filter'}</Text>
          </TouchableOpacity>
        </AppCard>
      ) : (
        filteredRecords.map((item, index) => {
          const inPhotoName = item.Camera_intime_images || item.Attendances_intime_images;
          const outPhotoName = item.Camera_outtime_images || item.Attendances_outtime_images;
          const inPhotoUrl = buildImageUrl(inPhotoName);
          const outPhotoUrl = buildImageUrl(outPhotoName);

          const inTimeRaw = item.camera_intime || item.attendances_intime || item.Date_Time || '';
          const outTimeRaw = item.camera_outtime || item.attendances_outtime || '';
          const inTimeObj = formatPunchTime(inTimeRaw);
          const outTimeObj = formatPunchTime(outTimeRaw);

          return (
            <AppCard
              key={`att-card-${item.emp_code || 'emp'}-${item.Date_Time || ''}-${index}`}
              style={uiStyles.recordCard}
            >
              {/* Employee Top Bar */}
              <View style={uiStyles.recordHeader}>
                <View style={uiStyles.empAvatarCircle}>
                  <Text style={uiStyles.empAvatarText}>
                    {(item.EMP_NAME || 'E').substring(0, 2).toUpperCase()}
                  </Text>
                </View>
                <View style={uiStyles.empDetailsWrap}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={uiStyles.empNameText}>{item.EMP_NAME || (isHindi ? 'स्टाफ सदस्य' : 'Staff Member')}</Text>
                    {String(item.address || '').toUpperCase().startsWith('[WFH]') && (
                      <View style={{ backgroundColor: '#EFF6FF', borderColor: '#93C5FD', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#1D4ED8' }}>🏠 {isHindi ? 'घर से कार्य' : 'WFH'}</Text>
                      </View>
                    )}
                    {String(item.address || '').toUpperCase().startsWith('[OFFSITE]') && (
                      <View style={{ backgroundColor: '#FFFBEB', borderColor: '#FCD34D', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#B45309' }}>🚗 {isHindi ? 'ऑफ़साइट' : 'OFFSITE'}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={uiStyles.empCodeBadge}>
                    {isHindi ? 'कोड' : 'Code'}: {item.emp_code} • {isHindi ? 'यूनिट' : 'Unit'}: {item.unit_name || item.unit_code || (isHindi ? 'साइट' : 'Site')}
                  </Text>
                  {item.address ? (
                    <Text style={uiStyles.addressText} numberOfLines={1}>
                      📍 {item.address} {item.distances ? (isHindi ? `(${item.distances}मी दूर)` : `(${item.distances}m away)`) : ''}
                    </Text>
                  ) : null}
                </View>
              </View>

              {/* Timing Grid with Auto-fit */}
              <View style={uiStyles.timingRow}>
                <View style={uiStyles.timingBox}>
                  <View style={uiStyles.timingHeaderRow}>
                    <View style={[uiStyles.dot, { backgroundColor: '#16A34A' }]} />
                    <Text style={uiStyles.timingLabel}>{isHindi ? 'पंच इन' : 'PUNCH IN'}</Text>
                  </View>
                  <Text
                    style={[uiStyles.timingValue, { color: '#16A34A' }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {inTimeObj.isPending ? (isHindi ? 'लंबित' : 'Pending') : inTimeObj.formatted}
                  </Text>
                </View>

                <View style={uiStyles.timingDivider} />

                <View style={uiStyles.timingBox}>
                  <View style={uiStyles.timingHeaderRow}>
                    <View style={[uiStyles.dot, { backgroundColor: outTimeObj.isPending ? '#94A3B8' : '#2563EB' }]} />
                    <Text style={uiStyles.timingLabel}>{isHindi ? 'पंच आउट' : 'PUNCH OUT'}</Text>
                  </View>
                  <Text
                    style={[
                      uiStyles.timingValue,
                      { color: outTimeObj.isPending ? '#94A3B8' : '#2563EB' },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {outTimeObj.isPending ? (isHindi ? 'आउट लंबित' : 'Pending Out') : outTimeObj.formatted}
                  </Text>
                </View>
              </View>

              {/* Side-by-Side Punch In & Punch Out Selfie Photos */}
              <Text style={uiStyles.photosSectionTitle}>{isHindi ? 'सेल्फी सत्यापन प्रमाण' : 'Selfie Verification Proofs'}</Text>
              <View style={uiStyles.photosRow}>
                {/* 1. Punch In Selfie */}
                <View style={uiStyles.photoCol}>
                  <Text style={uiStyles.photoLabel}>📷 {isHindi ? 'पंच इन फोटो' : 'Punch In Photo'}</Text>
                  {inPhotoUrl ? (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() =>
                        setPreviewImage({
                          url: inPhotoUrl,
                          title: isHindi ? 'पंच इन सत्यापन फोटो' : 'Punch In Verification Photo',
                          empName: item.EMP_NAME,
                          time: inTimeObj.isPending ? (isHindi ? 'लंबित' : 'Pending') : inTimeObj.formatted,
                        })
                      }
                      style={uiStyles.photoWrap}
                    >
                      <Image source={apiClient.getImageSource(inPhotoUrl) || { uri: inPhotoUrl }} style={uiStyles.photoImg} />
                      <View style={uiStyles.zoomBadge}>
                        <AppIcon name="search" size={11} color="#FFFFFF" />
                        <Text style={uiStyles.zoomText}>{isHindi ? 'देखें' : 'View'}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <View style={uiStyles.noPhotoPlaceholder}>
                      <AppIcon name="camera" size={20} color="#94A3B8" />
                      <Text style={uiStyles.noPhotoText}>{isHindi ? 'कोई इन फोटो नहीं' : 'No In Photo'}</Text>
                    </View>
                  )}
                </View>

                {/* 2. Punch Out Selfie */}
                <View style={uiStyles.photoCol}>
                  <Text style={uiStyles.photoLabel}>📷 {isHindi ? 'पंच आउट फोटो' : 'Punch Out Photo'}</Text>
                  {outPhotoUrl ? (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() =>
                        setPreviewImage({
                          url: outPhotoUrl,
                          title: isHindi ? 'पंच आउट सत्यापन फोटो' : 'Punch Out Verification Photo',
                          empName: item.EMP_NAME,
                          time: outTimeObj.isPending ? (isHindi ? 'लंबित' : 'Pending') : outTimeObj.formatted,
                        })
                      }
                      style={uiStyles.photoWrap}
                    >
                      <Image source={apiClient.getImageSource(outPhotoUrl) || { uri: outPhotoUrl }} style={uiStyles.photoImg} />
                      <View style={uiStyles.zoomBadge}>
                        <AppIcon name="search" size={11} color="#FFFFFF" />
                        <Text style={uiStyles.zoomText}>{isHindi ? 'देखें' : 'View'}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <View style={uiStyles.noPhotoPlaceholder}>
                      <AppIcon name="camera" size={20} color="#94A3B8" />
                      <Text style={uiStyles.noPhotoText}>
                        {outTimeObj.isPending ? (isHindi ? 'आउट लंबित' : 'Pending Out') : (isHindi ? 'कोई आउट फोटो नहीं' : 'No Out Photo')}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </AppCard>
          );
        })
      )}

      {/* 4. Fullscreen Zoom Modal */}
      <Modal
        visible={!!previewImage}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <View style={uiStyles.modalOverlay}>
          <View style={uiStyles.modalContent}>
            {/* Modal Header */}
            <View style={uiStyles.modalHeader}>
              <View>
                <Text style={uiStyles.modalTitle}>{previewImage?.title}</Text>
                <Text style={uiStyles.modalSubtitle}>
                  {previewImage?.empName} • {previewImage?.time}
                </Text>
              </View>
              <TouchableOpacity
                style={uiStyles.closeBtn}
                onPress={() => setPreviewImage(null)}
                activeOpacity={0.7}
              >
                <Text style={uiStyles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Large Image Preview */}
            {previewImage?.url ? (
              <Image
                source={apiClient.getImageSource(previewImage.url) || { uri: previewImage.url }}
                style={uiStyles.largePreviewImg}
                resizeMode="contain"
              />
            ) : null}

            {/* Modal Footer */}
            <View style={uiStyles.modalFooter}>
              <AppButton
                title={isHindi ? 'फोटो बंद करें' : 'Close Photo'}
                variant="outline"
                onPress={() => setPreviewImage(null)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </AppScreenContainer>
  );
};

const uiStyles = StyleSheet.create({
  headerWrapper: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  container: {
    padding: 16,
    paddingBottom: 40,
  },
  navCard: {
    padding: 16,
    marginBottom: 14,
    borderRadius: 16,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  navArrowBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#334155',
    marginTop: -2,
  },
  monthTitleContainer: {
    alignItems: 'center',
  },
  monthTitleText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  monthSubText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  todayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 12,
    alignSelf: 'center',
    marginBottom: 12,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  weekDaysRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 8,
    marginBottom: 8,
  },
  weekDayCol: {
    flex: 1,
    alignItems: 'center',
  },
  weekDayText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCol: {
    width: '14.28%',
    padding: 3,
    alignItems: 'center',
  },
  dayBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayBoxToday: {
    borderColor: '#C62828',
    backgroundColor: '#FCE8E8',
  },
  dayNumText: {
    fontSize: ms(12.5),
    fontWeight: '600',
    color: '#1E293B',
  },
  todayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
  },
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: ms(14),
    padding: ms(12),
    marginBottom: ms(12),
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: ms(8),
  },
  summaryBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    flex: 1,
    minWidth: 0,
  },
  calendarIconWrap: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(17),
    backgroundColor: '#F2C6C6',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  summaryDateTitle: {
    fontSize: ms(13.5),
    fontWeight: '800',
    color: '#0F172A',
  },
  summarySubText: {
    fontSize: ms(11.5),
    color: '#64748B',
    marginTop: ms(2),
  },
  countBadge: {
    flexShrink: 0,
    paddingHorizontal: ms(10),
    paddingVertical: ms(5),
    borderRadius: ms(12),
  },
  countBadgeText: {
    fontSize: ms(11.5),
    fontWeight: '800',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  searchIconWrap: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 13,
    color: '#0F172A',
    paddingVertical: 0,
  },
  searchClearBtn: {
    padding: 6,
  },
  searchClearText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#94A3B8',
  },
  searchCountText: {
    fontSize: 11,
    color: '#C62828',
    marginBottom: 12,
    marginTop: -2,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  clearFilterBtn: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#FCE8E8',
    borderWidth: 1,
    borderColor: '#F2C6C6',
  },
  clearFilterBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C62828',
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 12,
  },
  emptyCard: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  errorHintText: {
    fontSize: 11,
    color: '#DC2626',
    marginTop: 10,
    textAlign: 'center',
  },
  recordCard: {
    padding: 16,
    borderRadius: 16,
    marginBottom: 14,
  },
  recordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  empAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#C62828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empAvatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  empDetailsWrap: {
    flex: 1,
  },
  empNameText: {
    fontSize: ms(14.5),
    fontWeight: '800',
    color: '#0F172A',
    flexShrink: 1,
  },
  empCodeBadge: {
    fontSize: ms(11.5),
    fontWeight: '600',
    color: '#64748B',
    marginTop: ms(2),
  },
  addressText: {
    fontSize: ms(11),
    color: '#94A3B8',
    marginTop: ms(2),
  },
  timingRow: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  timingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  timingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  timingDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#CBD5E1',
  },
  timingLabel: {
    fontSize: ms(10),
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  timingValue: {
    fontSize: ms(13.5),
    fontWeight: '800',
    textAlign: 'center',
  },
  photosSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
  },
  photosRow: {
    flexDirection: 'row',
    gap: 12,
  },
  photoCol: {
    flex: 1,
  },
  photoLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 6,
  },
  photoWrap: {
    height: 140,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  photoImg: {
    width: '100%',
    height: '100%',
  },
  zoomBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  zoomText: {
    fontSize: 10,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  noPhotoPlaceholder: {
    height: 140,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noPhotoText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 6,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
  },
  largePreviewImg: {
    width: '100%',
    height: 380,
    backgroundColor: '#0F172A',
  },
  modalFooter: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
});
