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
  dateStr: string; // DD/MM/YYYY or YYYY-MM-DD
}

function extractDayOfMonth(dateStr: string, targetYear: number, targetMonthZero: number): number | null {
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

/**
 * Exports a calendar-grid Monthly Excel:
 * 1 row per employee, columns = 01 Mon, 02 Tue, ... with 'P' / 'A' and Total P / Total A.
 */
export async function saveMonthlyCalendarExcel(
  fileName: string,
  punches: MonthlyPunchInput[],
  year: number,
  monthZeroBased: number,
  sheetTitle = 'Monthly Attendance'
): Promise<string> {
  const xlsxName = fileName.replace(/\.xlsx?$/i, '') + '.xlsx';
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();

  const dayHeaders: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const wd = new Date(year, monthZeroBased, d).toLocaleDateString('en-US', { weekday: 'short' });
    dayHeaders.push(`${String(d).padStart(2, '0')} ${wd}`);
  }

  const empMap = new Map<
    string,
    { empCode: string; empName: string; unitName: string; presentDays: Set<number> }
  >();

  punches.forEach((p) => {
    const code = String(p.empCode || '').trim();
    if (!code) return;
    if (!empMap.has(code)) {
      empMap.set(code, {
        empCode: code,
        empName: p.empName || 'Staff Member',
        unitName: p.unitName || 'Site',
        presentDays: new Set<number>(),
      });
    }
    const dayNum = extractDayOfMonth(p.dateStr, year, monthZeroBased);
    if (dayNum !== null) {
      empMap.get(code)!.presentDays.add(dayNum);
    }
  });

  const sortedEmps = Array.from(empMap.values()).sort((a, b) =>
    a.empCode.localeCompare(b.empCode)
  );

  const headerRow = ['Emp Code', 'Employee Name', 'Unit / Site', ...dayHeaders, 'Total P', 'Total WO', 'Total A'];
  const aoa: (string | number)[][] = [headerRow];

  sortedEmps.forEach((emp) => {
    let totalP = 0;
    let totalWO = 0;
    let totalA = 0;
    const dayCells: string[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      if (emp.presentDays.has(d)) {
        dayCells.push('P');
        totalP += 1;
      } else if (new Date(year, monthZeroBased, d).getDay() === 0) {
        dayCells.push('WO');
        totalWO += 1;
      } else {
        dayCells.push('A');
        totalA += 1;
      }
    }
    aoa.push([emp.empCode, emp.empName, emp.unitName, ...dayCells, totalP, totalWO, totalA]);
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
