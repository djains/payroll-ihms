import { apiClient } from './client';
import { ANDROID_API_KEY, API_ENDPOINTS } from './config';

export interface MobileSettingsData {
  emp_code: string;
  comp_code: string;
  device_id: string | null;
  is_device_locked: number;
  punch_in_count: number;
  device_bound_at: string | null;
}

const HEADERS = { 'X-API-Key': ANDROID_API_KEY };

async function postAction<T = any>(payload: Record<string, any>) {
  return apiClient.post<{ status: string; message?: string; data?: T }>(
    API_ENDPOINTS.MOBILE_SETTINGS,
    payload,
    HEADERS
  );
}

export const mobileSettingsApi = {
  getSettings(empCode: string, compCode?: string) {
    return postAction<MobileSettingsData>({
      action: 'GET_SETTINGS',
      emp_code: empCode,
      ...(compCode ? { comp_code: compCode } : {}),
    });
  },

  bindDevice(empCode: string, deviceId: string, compCode?: string) {
    return postAction<{
      device_id: string;
      is_device_locked: number;
      device_bound_at: string | null;
    }>({
      action: 'BIND_DEVICE',
      emp_code: empCode,
      device_id: deviceId,
      ...(compCode ? { comp_code: compCode } : {}),
    });
  },

  checkDeviceLogin(empCode: string, deviceId: string, empName?: string, compCode?: string) {
    return postAction<{
      mismatch: boolean;
      is_device_locked: number;
      device_id: string | null;
      punch_in_count: number;
    }>({
      action: 'CHECK_DEVICE_LOGIN',
      emp_code: empCode,
      device_id: deviceId,
      ...(empName ? { emp_name: empName } : {}),
      ...(compCode ? { comp_code: compCode } : {}),
    });
  },

  unlockDevice(empCode: string, deviceId: string, empName?: string, compCode?: string) {
    return postAction<{
      unlocked: boolean;
      is_device_locked: number;
    }>({
      action: 'UNLOCK_DEVICE',
      emp_code: empCode,
      device_id: deviceId,
      ...(empName ? { emp_name: empName } : {}),
      ...(compCode ? { comp_code: compCode } : {}),
    });
  },

  reportGpsOff(empCode: string, empName?: string, compCode?: string, unitName?: string) {
    return apiClient.post<any>(
      API_ENDPOINTS.MOBILE_GPS_OFF_ALERT,
      {
        emp_code: empCode,
        ...(empName ? { emp_name: empName } : {}),
        ...(compCode ? { comp_code: compCode } : {}),
        ...(unitName ? { unit_name: unitName } : {}),
      },
      HEADERS
    );
  },
};
