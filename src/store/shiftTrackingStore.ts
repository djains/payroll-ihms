import { create } from './createStore';
import * as Keychain from 'react-native-keychain';
import { apiClient, staffApi } from '../api';
import { ANDROID_API_KEY, API_ENDPOINTS } from '../api/config';

const WORK_MODE_KEYCHAIN = 'ihms_daily_work_mode';
const getTodayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function getPersistedWorkModeForToday(empCode?: string): Promise<WorkMode | null> {
  try {
    const creds = await Keychain.getGenericPassword({ service: WORK_MODE_KEYCHAIN });
    if (creds && creds.password) {
      const parsed = JSON.parse(creds.password);
      const todayKey = getTodayKey();
      const cleanEmp = String(empCode || '').trim().toUpperCase();
      if (
        parsed?.date === todayKey &&
        (!cleanEmp || !parsed?.empCode || parsed.empCode === cleanEmp) &&
        (parsed?.workMode === 'ONSITE' || parsed?.workMode === 'WFH' || parsed?.workMode === 'OFFSITE')
      ) {
        return parsed.workMode;
      }
    }
  } catch {}
  return null;
}

export type WorkMode = 'ONSITE' | 'WFH' | 'OFFSITE';

export interface Coords {
  lat: number;
  lon: number;
}

interface ShiftTrackingState {
  isShiftActive: boolean;
  workMode: WorkMode;
  punchInCoords: Coords | null;
  setShiftActive: (active: boolean) => void;
  setWorkMode: (mode: WorkMode, empCode?: string) => void;
  setPunchInCoords: (coords: Coords | null) => void;
  syncTodayShiftStatus: (empCode: string) => Promise<void>;
}

export const useShiftTrackingStore = create<ShiftTrackingState>((set) => ({
  isShiftActive: false,
  workMode: 'ONSITE',
  punchInCoords: null,

  setShiftActive: (active: boolean) => {
    set({ isShiftActive: active });
  },

  setWorkMode: (mode: WorkMode, empCode?: string) => {
    set({ workMode: mode });
    Keychain.setGenericPassword(
      'workMode',
      JSON.stringify({
        date: getTodayKey(),
        empCode: String(empCode || '').trim().toUpperCase(),
        workMode: mode,
      }),
      { service: WORK_MODE_KEYCHAIN }
    ).catch(() => {});
  },

  setPunchInCoords: (coords: Coords | null) => {
    set({ punchInCoords: coords });
  },

  syncTodayShiftStatus: async (empCode: string) => {
    if (!empCode) {
      set({ isShiftActive: false });
      return;
    }
    try {
      // Primary: /api/attendance/android-logs/ (has exact date & timestamp so 12h shift reset is enforced)
      const res = await staffApi.getLivePunchLogs(empCode);
      if (res.success && res.data) {
        const logsList = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        if (Array.isArray(logsList)) {
          const now = new Date();
          const yyyy = now.getFullYear();
          const mm = String(now.getMonth() + 1).padStart(2, '0');
          const dd = String(now.getDate()).padStart(2, '0');
          const todayDash = `${yyyy}-${mm}-${dd}`;
          const todaySlash = `${dd}/${mm}/${yyyy}`;

          const todayPunch = logsList.find((log: any) => {
            const raw = String(
              log.date_time || log.Date_Time || log.attendances_intime || log.camera_intime || ''
            ).trim();
            return raw.startsWith(todayDash) || raw.includes(todaySlash);
          });

          // Check for active night shift from yesterday (within last 12 hours only)
          let punchToUse = todayPunch;
          if (!todayPunch) {
            const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
            const yDash = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
            const ySlash = `${String(yesterday.getDate()).padStart(2, '0')}/${String(yesterday.getMonth() + 1).padStart(2, '0')}/${yesterday.getFullYear()}`;

            const yestPunch = logsList.find((log: any) => {
              const raw = String(
                log.date_time || log.Date_Time || log.attendances_intime || log.camera_intime || ''
              ).trim();
              return raw.startsWith(yDash) || raw.includes(ySlash);
            });

            if (yestPunch) {
              const yIn = yestPunch.camera_intime || yestPunch.Camera_intime || yestPunch.attendances_intime;
              const yOut = yestPunch.camera_outtime || yestPunch.Camera_outtime || yestPunch.attendances_outtime;
              if (yIn && (!yOut || yOut === '--:--')) {
                try {
                  const inD = new Date(String(yIn).replace(' ', 'T'));
                  const diffH = (now.getTime() - inD.getTime()) / (1000 * 60 * 60);
                  if (diffH >= 0 && diffH < 12) {
                    punchToUse = yestPunch;
                  }
                } catch {
                  // Do not carry forward if timestamp is unparseable
                }
              }
            }
          }

          if (punchToUse) {
            const rawIn =
              punchToUse.camera_intime ||
              punchToUse.Camera_intime ||
              punchToUse.attendances_intime;
            const rawOut =
              punchToUse.camera_outtime ||
              punchToUse.Camera_outtime ||
              punchToUse.attendances_outtime;
            const rawAddr = String(punchToUse.address || punchToUse.ADDRESS || '').trim().toUpperCase();
            const persistedMode = await getPersistedWorkModeForToday(empCode);
            const inferredMode: WorkMode = rawAddr.startsWith('[WFH]')
              ? 'WFH'
              : rawAddr.startsWith('[OFFSITE]')
              ? 'OFFSITE'
              : persistedMode || 'ONSITE';
            const pLat = parseFloat(punchToUse.emp_latitude || punchToUse.EMP_LATITUDE || '0');
            const pLon = parseFloat(punchToUse.emp_longtitude || punchToUse.EMP_LONGTUTDE || '0');
            const restoredCoords = !isNaN(pLat) && !isNaN(pLon) && pLat !== 0 && pLon !== 0
              ? { lat: pLat, lon: pLon }
              : null;
            set({
              isShiftActive: Boolean(rawIn) && !Boolean(rawOut),
              workMode: inferredMode,
              punchInCoords: restoredCoords,
            });
            return;
          }

          // Confirmed no active shift today or within 12h night-shift window -> reset tracking
          set({ isShiftActive: false });
          return;
        }
      }

      // Fallback (only if /api/attendance/android-logs/ is unavailable / 403): /api/mobile/GETINOUTTIME/
      const inOutRes = await apiClient.get<any>(
        `${API_ENDPOINTS.MOBILE_INOUT_TIME}?EMP_CODE=${encodeURIComponent(empCode)}`,
        { 'X-API-Key': ANDROID_API_KEY }
      );
      if (inOutRes.success && inOutRes.data) {
        const list = Array.isArray(inOutRes.data) ? inOutRes.data : [inOutRes.data];
        if (list.length > 0 && list[0]?.Status !== undefined) {
          const row = list[0];
          const st = String(row.Status || '').trim().toUpperCase();
          if (st !== 'IN') {
            set({ isShiftActive: false });
            return;
          }
          // Verify timestamp/date if provided so stale yesterday IN does not restart GPS tracking
          const rawTs = String(row.InTime || row.IN_TIME || row.date_time || row.Date || '').trim();
          if (rawTs) {
            const parsed = new Date(rawTs.replace(' ', 'T'));
            if (!isNaN(parsed.getTime())) {
              const diffH = (Date.now() - parsed.getTime()) / (1000 * 60 * 60);
              if (diffH < 0 || diffH >= 12) {
                set({ isShiftActive: false });
                return;
              }
            }
          }
          set({ isShiftActive: true });
          return;
        }
      }
      set({ isShiftActive: false });
    } catch {
      // Keep current state on transient network failure
    }
  },
}));

