import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import { showToast } from '../../../store/toastStore';
import { apiClient } from '../../../api/client';
import { apiConfig } from '../../../api/config';
import { superadminApi, BackendCompany, BackendUnit, staffApi } from '../../../api';
import {
  saveAttendanceExcel,
  saveMonthlyCalendarExcel,
  ExcelAttendanceRow,
  MonthlyPolicy,
  extractDayOfMonth,
  parseWeekOffDays,
} from '../../../utils/excelExport';
import { colors } from '../../../theme';
import { useTranslation } from '../../../i18n';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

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

const normalizePunchRecord = (raw: any): AttendancePunchRecord => {
  const empCode = String(raw.emp_code || raw.EMP_CODE || '').trim();
  const cameraIn =
    raw.camera_intime || raw.Camera_intime || raw.CAMERA_INTIME || raw.in_time || '';
  const cameraOut =
    raw.camera_outtime || raw.Camera_outtime || raw.CAMERA_OUTTIME || raw.out_time || '';
  const attIn =
    raw.attendances_intime || raw.Attendances_intime || raw.ATTENDANCES_INTIME || '';
  const attOut =
    raw.attendances_outtime || raw.Attendances_outtime || raw.ATTENDANCES_OUTTIME || '';
  const dateTime =
    raw.Date_Time || raw.date_time || raw.DATE_TIME || raw.created_at || cameraIn || attIn || '';

  return {
    emp_code: empCode,
    EMP_NAME: String(raw.EMP_NAME || raw.emp_name || 'Staff Member').trim(),
    client_name: raw.client_name || raw.CLIENT_NAME,
    unit_code: raw.unit_code || raw.UNIT_CODE || '',
    unit_name: raw.unit_name || raw.UNIT_NAME || raw.unit_code || raw.UNIT_CODE || '',
    state_name: raw.state_name || raw.STATE_NAME,
    address: raw.address || raw.ADDRESS || raw.location || '',
    distances: raw.distances !== undefined ? String(raw.distances) : undefined,
    Date_Time: dateTime,
    camera_intime: cameraIn,
    camera_outtime: cameraOut,
    attendances_intime: attIn,
    attendances_outtime: attOut,
    Camera_intime_images: raw.Camera_intime_images || raw.camera_intime_images || '',
    Camera_outtime_images: raw.Camera_outtime_images || raw.camera_outtime_images || '',
    Attendances_intime_images:
      raw.Attendances_intime_images || raw.attendances_intime_images || '',
    Attendances_outtime_images:
      raw.Attendances_outtime_images || raw.attendances_outtime_images || '',
  };
};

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
  const match12 = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])/);
  if (match12) {
    const hh = match12[1].padStart(2, '0');
    const mm = match12[2];
    const ampm = match12[3].toUpperCase();
    return { formatted: `${hh}:${mm} ${ampm}`, isPending: false };
  }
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

const matchesSelectedUnit = (
  rec: AttendancePunchRecord,
  unitCode: string,
  unitName?: string
): boolean => {
  if (unitCode === 'ALL') return true;
  const targetCode = unitCode.trim().toLowerCase();
  const recCode = String(rec.unit_code || '').trim().toLowerCase();
  if (recCode && recCode === targetCode) return true;
  if (unitName) {
    const targetName = unitName.trim().toLowerCase();
    const recName = String(rec.unit_name || '').trim().toLowerCase();
    if (recName && recName === targetName) return true;
  }
  return false;
};

export const UnitPunchRecordsScreen: React.FC = () => {
  const { goBack } = useNavigation();
  const { isHindi } = useTranslation();
  const brandColor = colors.primary;

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<number>(now.getDate());

  const [companies, setCompanies] = useState<BackendCompany[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState<boolean>(true);
  const [selectedCompCode, setSelectedCompCode] = useState<string>('ALL');
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState<boolean>(false);
  const [companySearch, setCompanySearch] = useState<string>('');

  const [units, setUnits] = useState<BackendUnit[]>([]);
  const [unitsLoading, setUnitsLoading] = useState<boolean>(true);
  const [selectedUnitCode, setSelectedUnitCode] = useState<string>('ALL');
  const [unitDropdownOpen, setUnitDropdownOpen] = useState<boolean>(false);
  const [unitSearch, setUnitSearch] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [records, setRecords] = useState<AttendancePunchRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [exportingType, setExportingType] = useState<'daily' | 'monthly' | null>(null);

  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title: string;
    empName: string;
    time: string;
  } | null>(null);

  const selectedCompanyObj = useMemo(
    () =>
      companies.find(
        (c) => String(c.comp_code || '').trim().toUpperCase() === selectedCompCode.toUpperCase()
      ) || null,
    [companies, selectedCompCode]
  );

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) => {
      const name = String(c.company_name || '').toLowerCase();
      const code = String(c.comp_code || '').toLowerCase();
      return name.includes(q) || code.includes(q);
    });
  }, [companies, companySearch]);

  const companyUnits = useMemo(() => {
    if (selectedCompCode === 'ALL') return units;
    const targetComp = selectedCompCode.trim().toUpperCase();
    return units.filter(
      (u) => String(u.comp_code || '').trim().toUpperCase() === targetComp
    );
  }, [units, selectedCompCode]);

  const selectedUnitObj = useMemo(
    () => companyUnits.find((u) => String(u.unit_code) === selectedUnitCode) || null,
    [companyUnits, selectedUnitCode]
  );

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    if (!q) return companyUnits;
    return companyUnits.filter((u) => {
      const name = String(u.unit_name || '').toLowerCase();
      const code = String(u.unit_code || '').toLowerCase();
      const city = String(u.unit_city || '').toLowerCase();
      return name.includes(q) || code.includes(q) || city.includes(q);
    });
  }, [companyUnits, unitSearch]);

  // Fetch all companies and units for Company -> Unit cascade
  const fetchCompaniesAndUnits = useCallback(async () => {
    setCompaniesLoading(true);
    setUnitsLoading(true);
    try {
      const [compRes, unitRes] = await Promise.all([
        superadminApi.getCompanies(undefined, 1, 'all'),
        superadminApi.getUnits(undefined, 1, 500),
      ]);
      if (compRes.success && compRes.data) {
        const cList: BackendCompany[] = Array.isArray(compRes.data)
          ? compRes.data
          : compRes.data.results || [];
        const sortedC = [...cList].sort((a, b) =>
          String(a.company_name || a.comp_code).localeCompare(
            String(b.company_name || b.comp_code)
          )
        );
        setCompanies(sortedC);
      }
      if (unitRes.success && unitRes.data) {
        const uList: BackendUnit[] = Array.isArray(unitRes.data)
          ? unitRes.data
          : unitRes.data.results || [];
        const sortedU = [...uList].sort((a, b) =>
          String(a.unit_name || a.unit_code).localeCompare(
            String(b.unit_name || b.unit_code)
          )
        );
        setUnits(sortedU);
      }
    } catch (e) {
      console.warn('[UnitPunchRecords] Error fetching companies/units:', e);
    } finally {
      setCompaniesLoading(false);
      setUnitsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCompaniesAndUnits();
  }, [fetchCompaniesAndUnits]);

  // Month navigation
  const monthDate = useMemo(
    () => new Date(selectedYear, selectedMonth, 1),
    [selectedYear, selectedMonth]
  );
  const monthName = useMemo(
    () =>
      monthDate.toLocaleString(isHindi ? 'hi-IN' : 'default', {
        month: 'long',
        year: 'numeric',
      }),
    [monthDate, isHindi]
  );
  const daysInMonth = useMemo(
    () => new Date(selectedYear, selectedMonth + 1, 0).getDate(),
    [selectedYear, selectedMonth]
  );
  const firstDayOfWeek = useMemo(
    () => new Date(selectedYear, selectedMonth, 1).getDay(),
    [selectedYear, selectedMonth]
  );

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

  // Clean 1-2 call fetcher: portal logs first (same as CompanyAttendanceReviewScreen), then single android-logs fallback
  const fetchLogsForRange = useCallback(
    async (
      fromDMY: string,
      toDMY: string,
      fromYMD: string,
      _toYMD: string
    ): Promise<{ records: AttendancePunchRecord[]; error: string }> => {
      const unitParam =
        selectedUnitCode === 'ALL' ? 'ALL' : encodeURIComponent(selectedUnitCode);
      const effectiveCompCode =
        selectedCompCode !== 'ALL'
          ? selectedCompCode.trim()
          : selectedUnitObj?.comp_code
          ? String(selectedUnitObj.comp_code).trim()
          : '';
      const compParam = effectiveCompCode
        ? `&comp_code=${encodeURIComponent(effectiveCompCode)}`
        : '';

      const filterByCompanyAndUnit = (r: AttendancePunchRecord) => {
        if (selectedUnitCode !== 'ALL') {
          const rCode = String(r.unit_code || '').trim().toLowerCase();
          const rName = String(r.unit_name || '').trim().toLowerCase();
          const tCode = selectedUnitCode.trim().toLowerCase();
          const tName = String(selectedUnitObj?.unit_name || '').trim().toLowerCase();
          if (rCode) return rCode === tCode;
          if (rName && tName) return rName === tName || rName.includes(tName) || tName.includes(rName);
          return true;
        }
        return true;
      };

      const fetchPortal = async (compCode?: string) => {
        const compQ = compCode ? `&comp_code=${encodeURIComponent(compCode)}` : '';
        const portalUrl = `/api/attendance/android-logs-portal/attendance-logs/?from_date=${fromDMY}&to_date=${toDMY}&state_name=ALL&unit_code=${unitParam}&client_code=ALL${compQ}`;
        const res = await apiClient.get<any>(portalUrl);
        if (!res.success || !res.data) {
          return { list: [] as AttendancePunchRecord[], error: res.error || `HTTP ${res.statusCode || '?'}`, status: res.statusCode };
        }
        const rawList = Array.isArray(res.data) ? res.data : res.data.results || [];
        const normalized = rawList
          .map((r: any) => normalizePunchRecord(r))
          .filter(filterByCompanyAndUnit);
        return { list: normalized, error: '', status: res.statusCode, rawCount: rawList.length };
      };

      const firstTry = await fetchPortal(effectiveCompCode || undefined);
      if (firstTry.list.length > 0) {
        return { records: firstTry.list, error: '' };
      }

      // Single fallback to /api/attendance/android-logs/
      const unitFilter =
        selectedUnitCode === 'ALL' ? '' : `&unit_code=${encodeURIComponent(selectedUnitCode)}`;
      const altUrl = `/api/attendance/android-logs/?date_time__date=${fromYMD}${unitFilter}${compParam}`;
      const altRes = await apiClient.get<any>(altUrl);
      if (altRes.success && altRes.data) {
        const altList = Array.isArray(altRes.data) ? altRes.data : altRes.data.results || [];
        const normalizedAlt = altList
          .map((r: any) => normalizePunchRecord(r))
          .filter(filterByCompanyAndUnit);
        return { records: normalizedAlt, error: '' };
      }

      return {
        records: [],
        error:
          firstTry.error ||
          altRes.error ||
          `Portal returned ${firstTry.rawCount ?? 0} rows (HTTP ${firstTry.status ?? '?'}) for ${fromDMY}${effectiveCompCode ? ` [comp=${effectiveCompCode}]` : ''}.`,
      };
    },
    [selectedCompCode, selectedUnitCode, selectedUnitObj?.unit_name, selectedUnitObj?.comp_code, companies]
  );

  // Fetch attendance for selected date & selected unit
  const fetchDayAttendance = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const dStr = String(selectedDay).padStart(2, '0');
      const mStr = String(selectedMonth + 1).padStart(2, '0');
      const yStr = String(selectedYear);
      const dateDMY = `${dStr}/${mStr}/${yStr}`;
      const dateYMD = `${yStr}-${mStr}-${dStr}`;

      const { records: dayRecords, error } = await fetchLogsForRange(
        dateDMY,
        dateDMY,
        dateYMD,
        dateYMD
      );
      setRecords(dayRecords);
      if (dayRecords.length === 0 && error) {
        setErrorMsg(error);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isHindi ? 'यूनिट उपस्थिति लॉग लोड नहीं हो सके।' : 'Could not load unit attendance logs.')
      );
      setRecords([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedDay, selectedMonth, selectedYear, fetchLogsForRange, isHindi]);

  useEffect(() => {
    fetchDayAttendance();
  }, [fetchDayAttendance]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchCompaniesAndUnits();
    fetchDayAttendance();
  };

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

  const mapRecordsToExcelRows = (
    list: AttendancePunchRecord[],
    fallbackDate: string
  ): ExcelAttendanceRow[] => {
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

  const unitFileSlug = useMemo(() => {
    if (selectedUnitCode === 'ALL') return 'All_Units';
    const raw = selectedUnitObj?.unit_name || selectedUnitCode;
    return String(raw).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || selectedUnitCode;
  }, [selectedUnitCode, selectedUnitObj]);

  const handleExportDaily = async () => {
    if (exportingType) return;
    const list = filteredRecords.length > 0 ? filteredRecords : records;
    if (list.length === 0) {
      showToast({
        type: 'info',
        title: isHindi ? 'कोई डेटा नहीं' : 'No Data',
        message: isHindi
          ? 'इस दिनांक के लिए निर्यात करने हेतु कोई पंच रिकॉर्ड नहीं है।'
          : 'No punch records to export for this date.',
      });
      return;
    }
    setExportingType('daily');
    try {
      const dStr = String(selectedDay).padStart(2, '0');
      const mStr = String(selectedMonth + 1).padStart(2, '0');
      const yStr = String(selectedYear);
      const fileName = `Unit_Daily_${unitFileSlug}_${dStr}-${mStr}-${yStr}.xlsx`;
      const rows = mapRecordsToExcelRows(list, `${dStr}/${mStr}/${yStr}`);
      const savedPath = await saveAttendanceExcel(
        fileName,
        rows,
        `${unitFileSlug} ${dStr}-${mStr}`
      );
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
      const fromYMD = `${yStr}-${mStr}-01`;
      const toYMD = `${yStr}-${mStr}-${lastDay}`;
      const { records: list } = await fetchLogsForRange(fromStr, toStr, fromYMD, toYMD);
      if (list.length === 0) {
        showToast({
          type: 'info',
          title: isHindi ? 'कोई डेटा नहीं' : 'No Data',
          message: isHindi
            ? `${selectedUnitObj?.unit_name || selectedUnitCode} के लिए ${mStr}/${yStr} में कोई पंच रिकॉर्ड नहीं मिला।`
            : `No punch records found for ${selectedUnitObj?.unit_name || selectedUnitCode} in ${mStr}/${yStr}.`,
        });
        return;
      }

      const fileName = `Unit_Monthly_${unitFileSlug}_${mStr}-${yStr}.xlsx`;
      const punches = list.map((item) => ({
        empCode: item.emp_code || '',
        empName: item.EMP_NAME || 'Staff Member',
        unitName: item.unit_name || item.unit_code || 'Site',
        dateStr: String(item.Date_Time || fromStr).split(' ')[0],
        inTime: item.camera_intime || item.attendances_intime || '',
        outTime: item.camera_outtime || item.attendances_outtime || '',
      }));

      // Gazetted holidays of the selected month
      const holidays: Record<number, string> = {};
      try {
        const hRes = await staffApi.getHolidays();
        const hList: any[] =
          hRes.success && hRes.data
            ? Array.isArray(hRes.data.results)
              ? hRes.data.results
              : Array.isArray(hRes.data)
              ? hRes.data
              : []
            : [];
        hList.forEach((h: any) => {
          const day = extractDayOfMonth(
            String(h.holiday_date || ''),
            selectedYear,
            selectedMonth
          );
          if (day !== null) holidays[day] = h.occassion || h.holiday_name || 'Paid Holiday';
        });
      } catch {
        // holidays unavailable -> fall back to WO / A
      }

      // Employee attendance policies (6 requests at a time)
      const policies: Record<string, MonthlyPolicy> = {};
      const empCodes = Array.from(
        new Set(punches.map((p) => String(p.empCode).trim()).filter(Boolean))
      );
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
              // default policy
            }
          })
        );
      }

      const savedPath = await saveMonthlyCalendarExcel(
        fileName,
        punches,
        selectedYear,
        selectedMonth,
        `${unitFileSlug} ${mStr}-${yStr}`,
        { policies, holidays }
      );
      showToast({
        type: 'success',
        title: isHindi ? 'मासिक एक्सेल डाउनलोड हुआ' : 'Monthly Excel Downloaded',
        message: isHindi ? `${savedPath} पर सहेजा गया` : `Saved to ${savedPath}`,
      });
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'निर्यात विफल' : 'Export Failed',
        message: e?.message || (isHindi ? 'मासिक एक्सेल निर्यात नहीं हो सका।' : 'Could not export monthly Excel.'),
      });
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

  const activeCompanyLabel =
    selectedCompCode === 'ALL'
      ? isHindi
        ? 'सभी कंपनियाँ'
        : 'All Companies'
      : selectedCompanyObj?.company_name || selectedCompCode;

  const activeUnitLabel =
    selectedUnitCode === 'ALL'
      ? isHindi
        ? 'सभी यूनिट्स'
        : 'All Units'
      : selectedUnitObj?.unit_name || selectedUnitCode;

  return (
    <AppScreenContainer
      scrollable
      header={
        <View style={uiStyles.headerWrapper}>
          <AppHeader
            title={isHindi ? 'यूनिट पंच रिकॉर्ड' : 'Unit Punch Records'}
            subtitle={`${activeCompanyLabel} • ${activeUnitLabel}`}
            onBack={goBack}
          />
        </View>
      }
      contentContainerStyle={uiStyles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* 0a. Select Company Dropdown */}
      <View style={uiStyles.unitTabsSection}>
        <View style={uiStyles.unitTabsHeaderRow}>
          <Text style={uiStyles.unitTabsTitle}>
            {isHindi ? '1. कंपनी चुनें' : '1. Select Company'}
          </Text>
          <Text style={uiStyles.unitTabsCount}>
            {companiesLoading
              ? '...'
              : `${companies.length} ${isHindi ? 'कंपनियाँ' : 'Companies'}`}
          </Text>
        </View>
        <TouchableOpacity
          style={uiStyles.dropdownTrigger}
          onPress={() => setCompanyDropdownOpen(true)}
          activeOpacity={0.8}
        >
          <View style={uiStyles.dropdownTriggerLeft}>
            <View style={uiStyles.dropdownIconWrap}>
              <AppIcon name="business" size={16} color="#C62828" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={uiStyles.dropdownValueText} numberOfLines={1}>
                {activeCompanyLabel}
              </Text>
              <Text style={uiStyles.dropdownSubText} numberOfLines={1}>
                {selectedCompCode === 'ALL'
                  ? isHindi
                    ? 'सभी कंपनियों की यूनिट्स व पंच'
                    : 'Units & punches across all companies'
                  : `${isHindi ? 'कंपनी कोड' : 'Company Code'}: ${selectedCompCode}`}
              </Text>
            </View>
          </View>
          <Text style={uiStyles.dropdownChevron}>▾</Text>
        </TouchableOpacity>
      </View>

      {/* Company Selection Dropdown Modal */}
      <Modal
        visible={companyDropdownOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCompanyDropdownOpen(false)}
      >
        <TouchableOpacity
          style={uiStyles.dropdownModalOverlay}
          activeOpacity={1}
          onPress={() => setCompanyDropdownOpen(false)}
        >
          <TouchableOpacity
            style={uiStyles.dropdownModalCard}
            activeOpacity={1}
            onPress={() => {}}
          >
            <View style={uiStyles.dropdownModalHeader}>
              <Text style={uiStyles.dropdownModalTitle}>
                {isHindi ? 'कंपनी चुनें' : 'Select Company'}
              </Text>
              <TouchableOpacity
                style={uiStyles.closeBtn}
                onPress={() => setCompanyDropdownOpen(false)}
              >
                <Text style={uiStyles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={uiStyles.dropdownSearchWrap}>
              <AppIcon name="search" size={16} color="#64748B" />
              <TextInput
                style={uiStyles.dropdownSearchInput}
                placeholder={
                  isHindi
                    ? 'कंपनी का नाम या कोड खोजें...'
                    : 'Search company by name or code...'
                }
                placeholderTextColor="#94A3B8"
                value={companySearch}
                onChangeText={setCompanySearch}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {companySearch.trim().length > 0 && (
                <TouchableOpacity onPress={() => setCompanySearch('')}>
                  <Text style={uiStyles.searchClearText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>

            <ScrollView style={uiStyles.dropdownList} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={[
                  uiStyles.dropdownOption,
                  selectedCompCode === 'ALL' && uiStyles.dropdownOptionActive,
                ]}
                onPress={() => {
                  setSelectedCompCode('ALL');
                  setSelectedUnitCode('ALL');
                  setCompanyDropdownOpen(false);
                }}
                activeOpacity={0.75}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      uiStyles.dropdownOptionTitle,
                      selectedCompCode === 'ALL' && uiStyles.dropdownOptionTitleActive,
                    ]}
                  >
                    {isHindi ? 'सभी कंपनियाँ' : 'All Companies'}
                  </Text>
                  <Text style={uiStyles.dropdownOptionSub}>
                    {isHindi
                      ? 'सभी कंपनियों की यूनिट्स देखें'
                      : 'Show units across all companies'}
                  </Text>
                </View>
                {selectedCompCode === 'ALL' && (
                  <Text style={uiStyles.dropdownCheck}>✓</Text>
                )}
              </TouchableOpacity>

              {companiesLoading ? (
                <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={brandColor} />
                </View>
              ) : filteredCompanies.length === 0 ? (
                <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                  <Text style={{ color: '#64748B', fontSize: 13 }}>
                    {isHindi ? 'कोई कंपनी नहीं मिली' : 'No companies found'}
                  </Text>
                </View>
              ) : (
                filteredCompanies.map((c) => {
                  const code = String(c.comp_code || '').trim();
                  const active = selectedCompCode.toUpperCase() === code.toUpperCase();
                  return (
                    <TouchableOpacity
                      key={`comp-opt-${c.id}-${code}`}
                      style={[
                        uiStyles.dropdownOption,
                        active && uiStyles.dropdownOptionActive,
                      ]}
                      onPress={() => {
                        setSelectedCompCode(code);
                        setSelectedUnitCode('ALL');
                        setCompanyDropdownOpen(false);
                      }}
                      activeOpacity={0.75}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            uiStyles.dropdownOptionTitle,
                            active && uiStyles.dropdownOptionTitleActive,
                          ]}
                          numberOfLines={1}
                        >
                          {c.company_name || code}
                        </Text>
                        <Text style={uiStyles.dropdownOptionSub} numberOfLines={1}>
                          {code}
                        </Text>
                      </View>
                      {active && <Text style={uiStyles.dropdownCheck}>✓</Text>}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* 0b. Select Unit Dropdown (filtered by selected Company) */}
      <View style={uiStyles.unitTabsSection}>
        <View style={uiStyles.unitTabsHeaderRow}>
          <Text style={uiStyles.unitTabsTitle}>
            {isHindi ? '2. यूनिट चुनें' : '2. Select Unit'}
          </Text>
          <Text style={uiStyles.unitTabsCount}>
            {unitsLoading
              ? '...'
              : `${companyUnits.length} ${isHindi ? 'यूनिट्स' : 'Units'}`}
          </Text>
        </View>
        <TouchableOpacity
          style={uiStyles.dropdownTrigger}
          onPress={() => setUnitDropdownOpen(true)}
          activeOpacity={0.8}
        >
          <View style={uiStyles.dropdownTriggerLeft}>
            <View style={uiStyles.dropdownIconWrap}>
              <AppIcon name="location" size={16} color="#C62828" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={uiStyles.dropdownValueText} numberOfLines={1}>
                {activeUnitLabel}
              </Text>
              <Text style={uiStyles.dropdownSubText} numberOfLines={1}>
                {selectedUnitCode === 'ALL'
                  ? isHindi
                    ? 'सभी यूनिट्स के पंच रिकॉर्ड'
                    : 'Showing punch records for all units'
                  : `${isHindi ? 'यूनिट कोड' : 'Unit Code'}: ${selectedUnitCode}`}
              </Text>
            </View>
          </View>
          <Text style={uiStyles.dropdownChevron}>▾</Text>
        </TouchableOpacity>
      </View>

      {/* Unit Selection Dropdown Modal */}
      <Modal
        visible={unitDropdownOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setUnitDropdownOpen(false)}
      >
        <TouchableOpacity
          style={uiStyles.dropdownModalOverlay}
          activeOpacity={1}
          onPress={() => setUnitDropdownOpen(false)}
        >
          <TouchableOpacity
            style={uiStyles.dropdownModalCard}
            activeOpacity={1}
            onPress={() => {}}
          >
            <View style={uiStyles.dropdownModalHeader}>
              <Text style={uiStyles.dropdownModalTitle}>
                {isHindi ? 'यूनिट चुनें' : 'Select Unit'}
              </Text>
              <TouchableOpacity
                style={uiStyles.closeBtn}
                onPress={() => setUnitDropdownOpen(false)}
              >
                <Text style={uiStyles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={uiStyles.dropdownSearchWrap}>
              <AppIcon name="search" size={16} color="#64748B" />
              <TextInput
                style={uiStyles.dropdownSearchInput}
                placeholder={
                  isHindi
                    ? 'यूनिट का नाम या कोड खोजें...'
                    : 'Search unit by name or code...'
                }
                placeholderTextColor="#94A3B8"
                value={unitSearch}
                onChangeText={setUnitSearch}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {unitSearch.trim().length > 0 && (
                <TouchableOpacity onPress={() => setUnitSearch('')}>
                  <Text style={uiStyles.searchClearText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>

            <ScrollView style={uiStyles.dropdownList} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={[
                  uiStyles.dropdownOption,
                  selectedUnitCode === 'ALL' && uiStyles.dropdownOptionActive,
                ]}
                onPress={() => {
                  setSelectedUnitCode('ALL');
                  setUnitDropdownOpen(false);
                }}
                activeOpacity={0.75}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      uiStyles.dropdownOptionTitle,
                      selectedUnitCode === 'ALL' && uiStyles.dropdownOptionTitleActive,
                    ]}
                  >
                    {isHindi ? 'सभी यूनिट्स' : 'All Units'}
                  </Text>
                  <Text style={uiStyles.dropdownOptionSub}>
                    {isHindi
                      ? 'सभी साइट्स के संयुक्त पंच रिकॉर्ड'
                      : 'Combined punch records across all units'}
                  </Text>
                </View>
                {selectedUnitCode === 'ALL' && (
                  <Text style={uiStyles.dropdownCheck}>✓</Text>
                )}
              </TouchableOpacity>

              {unitsLoading ? (
                <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={brandColor} />
                </View>
              ) : filteredUnits.length === 0 ? (
                <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                  <Text style={{ color: '#64748B', fontSize: 13 }}>
                    {isHindi ? 'कोई यूनिट नहीं मिली' : 'No units found'}
                  </Text>
                </View>
              ) : (
                filteredUnits.map((u) => {
                  const code = String(u.unit_code || '');
                  const active = selectedUnitCode === code;
                  return (
                    <TouchableOpacity
                      key={`unit-opt-${u.id}-${code}`}
                      style={[
                        uiStyles.dropdownOption,
                        active && uiStyles.dropdownOptionActive,
                      ]}
                      onPress={() => {
                        setSelectedUnitCode(code);
                        setUnitDropdownOpen(false);
                      }}
                      activeOpacity={0.75}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            uiStyles.dropdownOptionTitle,
                            active && uiStyles.dropdownOptionTitleActive,
                          ]}
                          numberOfLines={1}
                        >
                          {u.unit_name || code}
                        </Text>
                        <Text style={uiStyles.dropdownOptionSub} numberOfLines={1}>
                          {code}
                          {u.unit_city ? ` • ${u.unit_city}` : ''}
                        </Text>
                      </View>
                      {active && <Text style={uiStyles.dropdownCheck}>✓</Text>}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* 1. Month Navigation & Calendar Card */}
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
            <Text style={uiStyles.monthSubText}>
              {isHindi
                ? 'पंच देखने के लिए नीचे किसी भी दिनांक पर टैप करें'
                : 'Tap any date below to inspect punches'}
            </Text>
          </View>

          <TouchableOpacity
            style={uiStyles.navArrowBtn}
            onPress={handleNextMonth}
            activeOpacity={0.7}
          >
            <Text style={uiStyles.navArrowText}>›</Text>
          </TouchableOpacity>
        </View>

        {!isTodaySelected && (
          <TouchableOpacity
            style={[uiStyles.todayBtn, { borderColor: brandColor }]}
            onPress={handleJumpToToday}
            activeOpacity={0.8}
          >
            <AppIcon name="calendar" size={13} color={brandColor} />
            <Text style={[uiStyles.todayBtnText, { color: brandColor }]}>
              {isHindi ? 'आज पर जाएँ' : 'Jump to Today'}
            </Text>
          </TouchableOpacity>
        )}

        <View style={uiStyles.weekDaysRow}>
          {(isHindi
            ? ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि']
            : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
          ).map((w, idx) => (
            <View key={idx} style={uiStyles.weekDayCol}>
              <Text style={[uiStyles.weekDayText, idx === 0 && { color: '#EF4444' }]}>
                {w}
              </Text>
            </View>
          ))}
        </View>

        <View style={uiStyles.calendarGrid}>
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
                  {isToday && !isSelected && (
                    <View style={[uiStyles.todayDot, { backgroundColor: brandColor }]} />
                  )}
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      </AppCard>

      {/* 2. Selected Date Summary Banner */}
      <View style={uiStyles.summaryBanner}>
        <View style={uiStyles.summaryBannerLeft}>
          <View style={uiStyles.calendarIconWrap}>
            <AppIcon name="calendar" size={16} color="#C62828" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={uiStyles.summaryDateTitle} numberOfLines={1}>
              {selectedDateLabel}
            </Text>
            <Text style={uiStyles.summarySubText} numberOfLines={1}>
              {loading
                ? isHindi
                  ? 'पंच प्राप्त किए जा रहे हैं...'
                  : 'Fetching punches...'
                : `${activeUnitLabel} • ${records.length} ${
                    isHindi ? 'उपस्थिति लॉग' : 'Logged Attendance'
                  }`}
            </Text>
          </View>
        </View>

        <View
          style={[
            uiStyles.countBadge,
            { backgroundColor: records.length > 0 ? '#DCFCE7' : '#F1F5F9' },
          ]}
        >
          <Text
            style={[
              uiStyles.countBadgeText,
              { color: records.length > 0 ? '#16A34A' : '#64748B' },
            ]}
          >
            {records.length} {isHindi ? 'उपस्थित' : 'Present'}
          </Text>
        </View>
      </View>

      {/* 2a. Daily & Monthly Excel Download Buttons (Unit-wise) */}
      <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 16, marginBottom: 12 }}>
        <TouchableOpacity
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: '#0F172A',
            paddingVertical: 10,
            borderRadius: 10,
          }}
          onPress={handleExportDaily}
          disabled={exportingType !== null}
          activeOpacity={0.85}
        >
          {exportingType === 'daily' ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <AppIcon name="download" size={16} color="#FFFFFF" />
          )}
          <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' }}>
            {isHindi ? 'दैनिक एक्सेल' : 'Daily Excel'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: '#047857',
            paddingVertical: 10,
            borderRadius: 10,
          }}
          onPress={handleExportMonthly}
          disabled={exportingType !== null}
          activeOpacity={0.85}
        >
          {exportingType === 'monthly' ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <AppIcon name="download" size={16} color="#FFFFFF" />
          )}
          <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' }}>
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
              placeholder={
                isHindi
                  ? 'कर्मचारी के नाम, कोड या यूनिट से खोजें...'
                  : 'Search employee by name, code or unit...'
              }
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

      {/* 3. Employee Punch Records List */}
      {loading && !refreshing ? (
        <View style={uiStyles.loadingBox}>
          <ActivityIndicator size="large" color={brandColor} />
          <Text style={uiStyles.loadingText}>
            {isHindi
              ? 'यूनिट के पंच रिकॉर्ड लोड किए जा रहे हैं...'
              : 'Fetching unit punch records from cloud database...'}
          </Text>
        </View>
      ) : records.length === 0 ? (
        <AppCard style={uiStyles.emptyCard}>
          <AppIcon name="camera" size={38} color="#CBD5E1" />
          <Text style={uiStyles.emptyTitle}>
            {isHindi ? 'इस दिनांक को कोई पंच नहीं' : 'No Punches on this Date'}
          </Text>
          <Text style={uiStyles.emptySubtext}>
            {isHindi
              ? `${activeUnitLabel} के लिए ${selectedDateLabel} को कोई पंच रिकॉर्ड नहीं मिला।`
              : `No punch records were found for ${activeUnitLabel} on ${selectedDateLabel}.`}
          </Text>
          {errorMsg ? (
            <Text style={uiStyles.errorHintText}>
              {isHindi ? `नोट: ${errorMsg}` : `Note: ${errorMsg}`}
            </Text>
          ) : null}
        </AppCard>
      ) : filteredRecords.length === 0 ? (
        <AppCard style={uiStyles.emptyCard}>
          <AppIcon name="search" size={36} color="#CBD5E1" />
          <Text style={uiStyles.emptyTitle}>
            {isHindi ? 'कोई मेल खाने वाला कर्मचारी नहीं' : 'No Matching Employee'}
          </Text>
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
            <Text style={uiStyles.clearFilterBtnText}>
              {isHindi ? 'खोज फ़िल्टर साफ़ करें' : 'Clear Search Filter'}
            </Text>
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
              key={`unit-att-${item.emp_code || 'emp'}-${item.Date_Time || ''}-${index}`}
              style={uiStyles.recordCard}
            >
              <View style={uiStyles.recordHeader}>
                <View style={uiStyles.empAvatarCircle}>
                  <Text style={uiStyles.empAvatarText}>
                    {(item.EMP_NAME || 'E').substring(0, 2).toUpperCase()}
                  </Text>
                </View>
                <View style={uiStyles.empDetailsWrap}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={uiStyles.empNameText}>
                      {item.EMP_NAME || (isHindi ? 'स्टाफ सदस्य' : 'Staff Member')}
                    </Text>
                    {String(item.address || '').toUpperCase().startsWith('[WFH]') && (
                      <View
                        style={{
                          backgroundColor: '#EFF6FF',
                          borderColor: '#93C5FD',
                          borderWidth: 1,
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 6,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#1D4ED8' }}>
                          {isHindi ? 'घर से कार्य' : 'WFH'}
                        </Text>
                      </View>
                    )}
                    {String(item.address || '').toUpperCase().startsWith('[OFFSITE]') && (
                      <View
                        style={{
                          backgroundColor: '#FFFBEB',
                          borderColor: '#FCD34D',
                          borderWidth: 1,
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 6,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#B45309' }}>
                          {isHindi ? 'ऑफ़साइट' : 'OFFSITE'}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={uiStyles.empCodeBadge}>
                    {isHindi ? 'कोड' : 'Code'}: {item.emp_code} • {isHindi ? 'यूनिट' : 'Unit'}:{' '}
                    {item.unit_name || item.unit_code || (isHindi ? 'साइट' : 'Site')}
                  </Text>
                  {item.address ? (
                    <Text style={uiStyles.addressText} numberOfLines={1}>
                      {item.address}{' '}
                      {item.distances
                        ? isHindi
                          ? `(${item.distances}मी दूर)`
                          : `(${item.distances}m away)`
                        : ''}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={uiStyles.timingRow}>
                <View style={uiStyles.timingBox}>
                  <View style={uiStyles.timingHeaderRow}>
                    <View style={[uiStyles.dot, { backgroundColor: '#16A34A' }]} />
                    <Text style={uiStyles.timingLabel}>{isHindi ? 'पंच इन' : 'PUNCH IN'}</Text>
                  </View>
                  <Text
                    style={[
                      uiStyles.timingValue,
                      { color: inTimeObj.isPending ? '#94A3B8' : '#0F172A' },
                    ]}
                  >
                    {inTimeObj.formatted}
                  </Text>
                </View>

                <View style={uiStyles.timingDivider} />

                <View style={uiStyles.timingBox}>
                  <View style={uiStyles.timingHeaderRow}>
                    <View
                      style={[
                        uiStyles.dot,
                        { backgroundColor: outTimeObj.isPending ? '#F59E0B' : '#DC2626' },
                      ]}
                    />
                    <Text style={uiStyles.timingLabel}>{isHindi ? 'पंच आउट' : 'PUNCH OUT'}</Text>
                  </View>
                  <Text
                    style={[
                      uiStyles.timingValue,
                      { color: outTimeObj.isPending ? '#D97706' : '#0F172A' },
                    ]}
                  >
                    {outTimeObj.formatted}
                  </Text>
                </View>
              </View>

              <View style={uiStyles.photosRow}>
                <View style={uiStyles.photoCol}>
                  <Text style={uiStyles.photoLabel}>{isHindi ? 'इन फोटो' : 'In Selfie'}</Text>
                  {inPhotoUrl ? (
                    <TouchableOpacity
                      style={uiStyles.photoWrap}
                      activeOpacity={0.85}
                      onPress={() =>
                        setPreviewImage({
                          url: inPhotoUrl,
                          title: isHindi ? 'पंच इन सेल्फी' : 'Punch In Selfie',
                          empName: item.EMP_NAME || item.emp_code,
                          time: inTimeObj.formatted,
                        })
                      }
                    >
                      <Image
                        source={{ uri: inPhotoUrl }}
                        style={uiStyles.photoImg}
                        resizeMode="cover"
                      />
                      <View style={uiStyles.zoomBadge}>
                        <Text style={uiStyles.zoomText}>{isHindi ? 'ज़ूम' : 'Zoom'}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <View style={uiStyles.noPhotoPlaceholder}>
                      <AppIcon name="camera" size={20} color="#CBD5E1" />
                      <Text style={uiStyles.noPhotoText}>
                        {isHindi ? 'कोई फोटो नहीं' : 'No Photo'}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={uiStyles.photoCol}>
                  <Text style={uiStyles.photoLabel}>{isHindi ? 'आउट फोटो' : 'Out Selfie'}</Text>
                  {outPhotoUrl ? (
                    <TouchableOpacity
                      style={uiStyles.photoWrap}
                      activeOpacity={0.85}
                      onPress={() =>
                        setPreviewImage({
                          url: outPhotoUrl,
                          title: isHindi ? 'पंच आउट सेल्फी' : 'Punch Out Selfie',
                          empName: item.EMP_NAME || item.emp_code,
                          time: outTimeObj.formatted,
                        })
                      }
                    >
                      <Image
                        source={{ uri: outPhotoUrl }}
                        style={uiStyles.photoImg}
                        resizeMode="cover"
                      />
                      <View style={uiStyles.zoomBadge}>
                        <Text style={uiStyles.zoomText}>{isHindi ? 'ज़ूम' : 'Zoom'}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <View style={uiStyles.noPhotoPlaceholder}>
                      <AppIcon name="camera" size={20} color="#CBD5E1" />
                      <Text style={uiStyles.noPhotoText}>
                        {isHindi ? 'लंबित' : 'Pending'}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </AppCard>
          );
        })
      )}

      {/* Photo Preview Modal */}
      <Modal
        visible={Boolean(previewImage)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <View style={uiStyles.modalOverlay}>
          <View style={uiStyles.modalContent}>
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
              >
                <Text style={uiStyles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>
            {previewImage?.url ? (
              <Image
                source={{ uri: previewImage.url }}
                style={uiStyles.largePreviewImg}
                resizeMode="contain"
              />
            ) : null}
            <View style={uiStyles.modalFooter}>
              <AppButton
                title={isHindi ? 'बंद करें' : 'Close'}
                onPress={() => setPreviewImage(null)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </AppScreenContainer>
  );
};

const daySize = Math.floor((SCREEN_WIDTH - 64) / 7);

const uiStyles = StyleSheet.create({
  headerWrapper: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  container: {
    paddingBottom: 40,
    backgroundColor: '#F8FAFC',
  },
  unitTabsSection: {
    marginTop: 12,
    marginBottom: 4,
  },
  unitTabsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  unitTabsTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  unitTabsCount: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
  },
  dropdownTrigger: {
    marginHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  dropdownTriggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  dropdownIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownValueText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  dropdownSubText: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  dropdownChevron: {
    fontSize: 16,
    fontWeight: '800',
    color: '#64748B',
  },
  dropdownModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 18,
  },
  dropdownModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    maxHeight: '78%',
    overflow: 'hidden',
  },
  dropdownModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  dropdownModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  dropdownSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 12,
    paddingHorizontal: 12,
    height: 42,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dropdownSearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
    paddingVertical: 0,
  },
  dropdownList: {
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  dropdownOptionActive: {
    backgroundColor: '#FEF2F2',
  },
  dropdownOptionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  dropdownOptionTitleActive: {
    color: '#C62828',
  },
  dropdownOptionSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  dropdownCheck: {
    fontSize: 16,
    fontWeight: '800',
    color: '#C62828',
    marginLeft: 8,
  },
  navCard: {
    margin: 16,
    marginTop: 8,
    padding: 14,
    borderRadius: 16,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  navArrowBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1E293B',
    lineHeight: 24,
  },
  monthTitleContainer: {
    alignItems: 'center',
  },
  monthTitleText: {
    fontSize: 16,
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
    alignSelf: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 12,
  },
  todayBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  weekDaysRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekDayCol: {
    width: daySize,
    alignItems: 'center',
  },
  weekDayText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCol: {
    width: daySize,
    height: daySize,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  dayBox: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayBoxToday: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  dayNumText: {
    fontSize: 13,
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
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  calendarIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryDateTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  summarySubText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    height: 44,
  },
  searchIconWrap: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
    paddingVertical: 0,
  },
  searchClearBtn: {
    padding: 4,
  },
  searchClearText: {
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '700',
  },
  searchCountText: {
    fontSize: 11.5,
    color: '#64748B',
    marginHorizontal: 18,
    marginBottom: 8,
    fontWeight: '600',
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  emptyCard: {
    marginHorizontal: 16,
    padding: 28,
    borderRadius: 16,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#334155',
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  errorHintText: {
    fontSize: 11.5,
    color: '#DC2626',
    marginTop: 8,
    textAlign: 'center',
  },
  clearFilterBtn: {
    marginTop: 14,
    backgroundColor: '#0F172A',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  clearFilterBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  recordCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderRadius: 16,
  },
  recordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 12,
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
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  empCodeBadge: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  addressText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  timingRow: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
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
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  timingValue: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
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
