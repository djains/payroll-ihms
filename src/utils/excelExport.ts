import { NativeModules, Platform, Share } from 'react-native';
import * as XLSX from 'xlsx';

const { LiveLocationModule } = NativeModules;

export interface ExcelAttendanceRow {
  empCode: string;
  empName: string;
  workMode: string;
  unitName: string;
  date: string;
  day: string;
  punchIn: string;
  punchOut: string;
  distance: string;
  address: string;
}

/**
 * Generates a real binary .xlsx workbook encoded as base64.
 */
export function buildAttendanceXlsxBase64(
  rows: ExcelAttendanceRow[],
  sheetTitle = 'Attendance'
): string {
  const safeSheet = (sheetTitle || 'Attendance').replace(/[\\/*?:[\]]/g, '-').slice(0, 31);
  const sheetRows = rows.map((r) => ({
    'Emp Code': r.empCode,
    'Employee Name': r.empName,
    'Work Mode': r.workMode,
    'Unit / Site': r.unitName,
    Date: r.date,
    Day: r.day,
    'Punch In': r.punchIn,
    'Punch Out': r.punchOut,
    'Distance (m)': r.distance,
    Address: r.address,
  }));

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 24 },
    { wch: 12 },
    { wch: 22 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 42 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
}

export async function saveAttendanceExcel(
  fileName: string,
  rows: ExcelAttendanceRow[],
  sheetTitle: string
): Promise<string> {
  const xlsxName = fileName.replace(/\.xlsx?$/i, '') + '.xlsx';
  const base64 = buildAttendanceXlsxBase64(rows, sheetTitle);

  if (Platform.OS === 'android' && LiveLocationModule?.saveExcelToDownloads) {
    return await LiveLocationModule.saveExcelToDownloads(xlsxName, base64);
  }

  const csv = [
    ['Emp Code', 'Employee Name', 'Work Mode', 'Unit / Site', 'Date', 'Day', 'Punch In', 'Punch Out', 'Distance (m)', 'Address'].join(','),
    ...rows.map((r) =>
      [r.empCode, r.empName, r.workMode, r.unitName, r.date, r.day, r.punchIn, r.punchOut, r.distance, r.address]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    ),
  ].join('\n');
  await Share.share({ title: xlsxName, message: csv });
  return xlsxName;
}

export interface MonthlyPunchInput {
  empCode: string;
  empName: string;
  unitName: string;
  dateStr: string; // DD/MM/YYYY or YYYY-MM-DD (record date)
  inTime?: string; // raw punch-in datetime string
  outTime?: string; // raw punch-out datetime string
}

/** Per-employee attendance policy (same fields as /policy-thresholds/). */
export interface MonthlyPolicy {
  workingHours: number; // Full day if worked >= this
  shortHours: number; // Half day if worked >= this
  weekOffDays: number[]; // 0 = Sunday ... 6 = Saturday
}

export interface MonthlyExcelOptions {
  /** Policy per emp_code; falls back to defaultPolicy. */
  policies?: Record<string, MonthlyPolicy>;
  defaultPolicy?: MonthlyPolicy;
  /** Gazetted holidays of the month: day-of-month -> name. */
  holidays?: Record<number, string>;
}

const FALLBACK_POLICY: MonthlyPolicy = { workingHours: 8, shortHours: 4, weekOffDays: [0] };

const DAY_NAME_TO_INDEX: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};

/** Parses the backend `weak_off` field ("Sunday", "Sat,Sun", "0/6") into weekday indexes. */
export function parseWeekOffDays(raw: unknown): number[] | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const days = s
    .split(/[,/;]+/)
    .map((tok) => tok.trim().toLowerCase())
    .filter(Boolean)
    .map((tok) => {
      if (tok in DAY_NAME_TO_INDEX) return DAY_NAME_TO_INDEX[tok];
      const num = Number(tok);
      return Number.isInteger(num) && num >= 0 && num <= 6 ? num : -1;
    })
    .filter((n) => n >= 0);
  return days.length ? Array.from(new Set(days)) : null;
}

export function extractDayOfMonth(dateStr: string, targetYear: number, targetMonthZero: number): number | null {
  const clean = String(dateStr || '').trim().split(/[ T]/)[0];
  let d = 0;
  let m = 0;
  let y = 0;
  if (clean.includes('/')) {
    const [dd, mm, yyyy] = clean.split('/');
    d = Number(dd);
    m = Number(mm);
    y = Number(yyyy);
  } else if (clean.includes('-')) {
    const parts = clean.split('-');
    if (parts[0]?.length === 4) {
      y = Number(parts[0]);
      m = Number(parts[1]);
      d = Number(parts[2]);
    } else if (parts.length === 3) {
      d = Number(parts[0]);
      m = Number(parts[1]);
      y = Number(parts[2]);
    }
  }
  if (y === targetYear && m === targetMonthZero + 1 && d >= 1 && d <= 31) {
    return d;
  }
  return null;
}

/** Returns true when the raw value is an actual punch (not empty / "Pending" / "Not Punched"). */
function isRealPunch(raw?: string): boolean {
  const s = String(raw ?? '').trim();
  if (!s) return false;
  const low = s.toLowerCase();
  return !(
    low.includes('not logged') ||
    low.includes('not punched') ||
    low.includes('pending') ||
    low === 'null' ||
    low === '-' ||
    low === '—'
  );
}

/** Same parsing rules as the attendance calendar (DD/MM/YYYY hh:mm[:ss] [AM|PM] or ISO). */
function parsePunchDateTime(raw?: string): Date | null {
  if (!isRealPunch(raw)) return null;
  const s = String(raw).trim();
  if (s.includes('/')) {
    const parts = s.split(' ');
    const dateParts = parts[0].split('/');
    if (dateParts.length >= 3) {
      let d = parseInt(dateParts[0], 10);
      const m = parseInt(dateParts[1], 10) - 1;
      let y = parseInt(dateParts[2], 10);
      if (dateParts[0].length === 4) {
        y = parseInt(dateParts[0], 10);
        d = parseInt(dateParts[2], 10);
      }
      let hh = 0;
      let mm = 0;
      let ss = 0;
      const timeMatch = parts.slice(1).join(' ').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (timeMatch) {
        hh = parseInt(timeMatch[1], 10);
        mm = parseInt(timeMatch[2], 10);
        ss = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
        if (/\bPM\b/i.test(s) && hh < 12) hh += 12;
        if (/\bAM\b/i.test(s) && hh === 12) hh = 0;
      }
      const dt = new Date(y, m, d, hh, mm, ss);
      return isNaN(dt.getTime()) ? null : dt;
    }
  }
  const dt = new Date(s.replace(' ', 'T'));
  return isNaN(dt.getTime()) ? null : dt;
}

type DayPunches = { ins: Date[]; outs: Date[] };

/**
 * Exports a calendar-grid Monthly Excel, using the same day rules as the attendance calendar:
 *  - Punch In + Punch Out: worked >= full hours -> P, >= short hours -> HD, else A
 *  - Punch In without Punch Out on a past day -> A (counted in "Missing OUT"); today -> P (in progress)
 *  - No punch: holiday -> PH, policy week off -> WO, future day -> blank, else A
 * Totals: P, HD, WO, PH, A, Missing OUT, Paid Days (P + 0.5*HD + WO + PH).
 */
export async function saveMonthlyCalendarExcel(
  fileName: string,
  punches: MonthlyPunchInput[],
  year: number,
  monthZeroBased: number,
  sheetTitle = 'Monthly Attendance',
  options: MonthlyExcelOptions = {}
): Promise<string> {
  const xlsxName = fileName.replace(/\.xlsx?$/i, '') + '.xlsx';
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();
  const holidays = options.holidays || {};
  const defaultPolicy = options.defaultPolicy || FALLBACK_POLICY;

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const dayHeaders: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const wd = new Date(year, monthZeroBased, d).toLocaleDateString('en-US', { weekday: 'short' });
    dayHeaders.push(`${String(d).padStart(2, '0')} ${wd}`);
  }

  const empMap = new Map<
    string,
    { empCode: string; empName: string; unitName: string; days: Map<number, DayPunches> }
  >();

  punches.forEach((p) => {
    const code = String(p.empCode || '').trim();
    if (!code) return;
    if (!empMap.has(code)) {
      empMap.set(code, {
        empCode: code,
        empName: p.empName || 'Staff Member',
        unitName: p.unitName || 'Site',
        days: new Map<number, DayPunches>(),
      });
    }
    const dtIn = parsePunchDateTime(p.inTime);
    const dtOut = parsePunchDateTime(p.outTime);
    // Day = record date; if it is missing, use the punch-in date (night shifts stay on the IN day)
    let dayNum = extractDayOfMonth(p.dateStr, year, monthZeroBased);
    if (dayNum === null && dtIn && dtIn.getFullYear() === year && dtIn.getMonth() === monthZeroBased) {
      dayNum = dtIn.getDate();
    }
    if (dayNum === null) return;
    const emp = empMap.get(code)!;
    if (!emp.days.has(dayNum)) emp.days.set(dayNum, { ins: [], outs: [] });
    const bucket = emp.days.get(dayNum)!;
    if (dtIn) bucket.ins.push(dtIn);
    if (dtOut) bucket.outs.push(dtOut);
  });

  const sortedEmps = Array.from(empMap.values()).sort((a, b) =>
    a.empCode.localeCompare(b.empCode)
  );

  const headerRow = [
    'Emp Code',
    'Employee Name',
    'Unit / Site',
    ...dayHeaders,
    'Total P',
    'Total HD',
    'Total WO',
    'Total PH',
    'Total A',
    'Missing OUT',
    'Paid Days',
  ];
  const aoa: (string | number)[][] = [headerRow];

  sortedEmps.forEach((emp) => {
    const policy = options.policies?.[emp.empCode] || defaultPolicy;
    let totalP = 0;
    let totalHD = 0;
    let totalWO = 0;
    let totalPH = 0;
    let totalA = 0;
    let missingOut = 0;
    const dayCells: string[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, monthZeroBased, d);
      const dayStart = date.getTime();
      const isFuture = dayStart > todayStart;
      const isToday = dayStart === todayStart;
      const isWeekOff = policy.weekOffDays.includes(date.getDay());
      const isHoliday = Boolean(holidays[d]);
      const bucket = emp.days.get(d);
      const firstIn = bucket?.ins.length
        ? new Date(Math.min(...bucket.ins.map((x) => x.getTime())))
        : null;
      const lastOut = bucket?.outs.length
        ? new Date(Math.max(...bucket.outs.map((x) => x.getTime())))
        : null;

      let cell: string;
      if (firstIn && lastOut && lastOut.getTime() > firstIn.getTime()) {
        const worked = (lastOut.getTime() - firstIn.getTime()) / 3600000;
        if (worked >= policy.workingHours) cell = 'P';
        else if (worked >= policy.shortHours) cell = 'HD';
        else cell = isHoliday ? 'PH' : isWeekOff ? 'WO' : 'A';
      } else if (firstIn && !lastOut) {
        if (isToday) {
          cell = 'P'; // shift in progress
        } else if (isHoliday) {
          cell = 'PH';
        } else if (isWeekOff) {
          cell = 'WO';
        } else {
          cell = 'A'; // punched in but never punched out
          missingOut += 1;
        }
      } else if (isHoliday) {
        cell = 'PH';
      } else if (isWeekOff) {
        cell = 'WO';
      } else if (isFuture || isToday) {
        cell = '';
      } else {
        cell = 'A';
      }

      if (cell === 'P') totalP += 1;
      else if (cell === 'HD') totalHD += 1;
      else if (cell === 'WO') totalWO += 1;
      else if (cell === 'PH') totalPH += 1;
      else if (cell === 'A') totalA += 1;
      dayCells.push(cell);
    }

    const paidDays = totalP + 0.5 * totalHD + totalWO + totalPH;
    aoa.push([
      emp.empCode,
      emp.empName,
      emp.unitName,
      ...dayCells,
      totalP,
      totalHD,
      totalWO,
      totalPH,
      totalA,
      missingOut,
      paidDays,
    ]);
  });

  const safeSheet = (sheetTitle || 'Monthly Attendance').replace(/[\\/*?:[\]]/g, '-').slice(0, 31);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 24 },
    { wch: 20 },
    ...dayHeaders.map(() => ({ wch: 8 })),
    { wch: 9 },
    { wch: 9 },
    { wch: 9 },
    { wch: 9 },
    { wch: 9 },
    { wch: 12 },
    { wch: 10 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  const base64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });

  if (Platform.OS === 'android' && LiveLocationModule?.saveExcelToDownloads) {
    return await LiveLocationModule.saveExcelToDownloads(xlsxName, base64);
  }

  const csv = aoa
    .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  await Share.share({ title: xlsxName, message: csv });
  return xlsxName;
}
