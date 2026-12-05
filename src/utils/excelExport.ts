import { NativeModules, Platform, Share } from 'react-native';
import * as XLSX from 'xlsx';

const { LiveLocationModule } = NativeModules;

export interface ExcelAttendanceRow {
  empCode: string;
  empName: string;
  workMode: string;
  unitName: string;
  date: string;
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
    { wch: 14 },
    { wch: 14 },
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
    ['Emp Code', 'Employee Name', 'Work Mode', 'Unit / Site', 'Date', 'Punch In', 'Punch Out', 'Distance (m)', 'Address'].join(','),
    ...rows.map((r) =>
      [r.empCode, r.empName, r.workMode, r.unitName, r.date, r.punchIn, r.punchOut, r.distance, r.address]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    ),
  ].join('\n');
  await Share.share({ title: xlsxName, message: csv });
  return xlsxName;
}
