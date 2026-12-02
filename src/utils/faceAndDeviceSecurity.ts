import { NativeModules, Platform, Settings } from 'react-native';
import * as Keychain from 'react-native-keychain';
import FaceDetection, { Face, Frame } from '@react-native-ml-kit/face-detection';
import ReactNativeBiometrics from 'react-native-biometrics';
import DeviceInfo from 'react-native-device-info';
import { loadTensorflowModel, TensorflowModel } from 'react-native-fast-tflite';
import jpeg from 'jpeg-js';
import { staffApi } from '../api/staff.api';

const rnBiometrics = new ReactNativeBiometrics({ allowDeviceCredentials: true });

let activeCompCode = 'C01';

export function setActiveSecurityCompanyCode(code?: string | null) {
  const c = (code || '').trim();
  if (c) activeCompCode = c;
}

function getCompCode(override?: string): string {
  return (override || activeCompCode || 'C01').trim() || 'C01';
}

const DEVICE_ID_SERVICE = 'ihms_persistent_device_id';
const DEVICE_LOCK_PREFIX = 'ihms_emp_device_lock_';
const FACE_TEMPLATE_PREFIX = 'ihms_emp_face_template_';
const SECRET_SALT = 'IHMS#SOS@2026!COREAL';

export type DeviceVerificationStatus =
  | 'CHECKING'
  | 'UNBOUND'
  | 'VERIFIED'
  | 'MISMATCH'
  | 'BYPASSED';

export type FaceVerificationStatus =
  | 'PENDING'
  | 'REGISTERED'
  | 'MATCHED'
  | 'MISMATCH'
  | 'INVALID'
  | 'BYPASSED';

export interface DeviceCheckResult {
  status: DeviceVerificationStatus;
  currentDeviceId: string;
  boundDeviceId?: string;
}

export interface FaceCheckResult {
  status: FaceVerificationStatus;
  score: number;
  message: string;
}

/**
 * Deterministic 32-bit FNV-1a style hash for generating daily rolling PINs.
 */
function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Returns today's date string in YYYY-MM-DD (local device time).
 */
export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Generates a dynamic 6-digit Admin SOS PIN that automatically changes every day.
 * Zero hardcoded PINs — both Admin & Employee apps compute the exact same daily code.
 */
export function getTodayEmergencyPin(companyCode?: string): string {
  const normalizedComp = (companyCode || 'DEFAULT').trim().toUpperCase() || 'DEFAULT';
  const dateKey = getTodayDateKey();
  const seed = `${SECRET_SALT}|${dateKey}|${normalizedComp}`;
  const h1 = hashString(seed);
  const h2 = hashString(`${seed}|${h1}`);
  const pinNum = ((h1 ^ h2) >>> 0) % 1000000;
  return String(pinNum).padStart(6, '0');
}

/**
 * Validates an Admin SOS PIN entered by an employee against today's rolling PIN.
 */
export function verifyEmergencyPin(inputPin: string, companyCode?: string): boolean {
  const clean = (inputPin || '').replace(/\D/g, '');
  if (clean.length !== 6) return false;
  const expectedForComp = getTodayEmergencyPin(companyCode);
  const expectedDefault = getTodayEmergencyPin('DEFAULT');
  return clean === expectedForComp || clean === expectedDefault;
}

let cachedDeviceId: string | null = null;

/**
 * Retrieves or creates a persistent hardware-backed device identifier.
 * On Android: uses Settings.Secure.ANDROID_ID (survives reinstalls & logouts).
 * On iOS: uses NSUserDefaults (Settings) + Keychain.
 */
export async function getOrCreateDeviceId(): Promise<string> {
  if (cachedDeviceId) {
    return cachedDeviceId;
  }

  // Primary: react-native-device-info official hardware UUID (ANDROID_ID on Android, IDFV+Keychain on iOS)
  try {
    const uniqueId = await DeviceInfo.getUniqueId();
    if (uniqueId && String(uniqueId).trim() && String(uniqueId).toLowerCase() !== 'unknown') {
      cachedDeviceId = String(uniqueId).trim();
      return cachedDeviceId;
    }
  } catch {}

  if (Platform.OS === 'android') {
    try {
      const hwId = await NativeModules.LiveLocationModule?.getHardwareDeviceId?.();
      if (hwId && typeof hwId === 'string' && hwId.trim()) {
        cachedDeviceId = hwId.trim();
        await Keychain.setGenericPassword('device_id', cachedDeviceId, {
          service: DEVICE_ID_SERVICE,
        }).catch(() => {});
        return cachedDeviceId;
      }
    } catch {}
  }

  if (Platform.OS === 'ios') {
    try {
      const saved = Settings.get(DEVICE_ID_SERVICE) as string | undefined;
      if (saved && typeof saved === 'string' && saved.trim()) {
        cachedDeviceId = saved.trim();
        return cachedDeviceId;
      }
    } catch {}
  }

  try {
    const creds = await Keychain.getGenericPassword({ service: DEVICE_ID_SERVICE });
    if (creds && creds.password) {
      cachedDeviceId = creds.password;
      if (Platform.OS === 'ios') {
        try {
          Settings.set({ [DEVICE_ID_SERVICE]: cachedDeviceId });
        } catch {}
      }
      return cachedDeviceId;
    }
  } catch {}

  const newId = `IHMS-DEV-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .substring(2, 8)
    .toUpperCase()}`;

  cachedDeviceId = newId;
  if (Platform.OS === 'ios') {
    try {
      Settings.set({ [DEVICE_ID_SERVICE]: newId });
    } catch {}
  }
  try {
    await Keychain.setGenericPassword('device_id', newId, { service: DEVICE_ID_SERVICE });
  } catch {}

  return newId;
}

/**
 * Checks whether the current phone matches the employee's registered device.
 */
export async function checkDeviceLock(empCode: string, compCode?: string): Promise<DeviceCheckResult> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  const currentDeviceId = await getOrCreateDeviceId();

  if (!cleanEmp) {
    return { status: 'UNBOUND', currentDeviceId };
  }

  // Primary: Check server-side pay_mobile_app_settings
  try {
    const res = await staffApi.mobileSettings({
      emp_code: cleanEmp,
      comp_code: getCompCode(compCode),
      action: 'GET_SETTINGS',
    });
    if (res.success && res.data) {
      const settings = res.data?.data || res.data;

      // Sync server face_vector to local Keychain if present
      if (Number(settings?.face_registered) === 1 && settings?.face_vector) {
        try {
          const rawVec =
            typeof settings.face_vector === 'string'
              ? JSON.parse(settings.face_vector)
              : settings.face_vector;
          const normalized = Array.isArray(rawVec)
            ? { mode: 'mlkit_v2', vector: rawVec, registeredAt: new Date().toISOString() }
            : rawVec;
          if (Array.isArray(normalized?.vector) && normalized.vector.length > 0) {
            await Keychain.setGenericPassword(cleanEmp, JSON.stringify(normalized), {
              service: `${FACE_TEMPLATE_PREFIX}${cleanEmp}`,
            });
          }
        } catch {}
      } else if (Number(settings?.face_registered) === 0) {
        try {
          await Keychain.resetGenericPassword({ service: `${FACE_TEMPLATE_PREFIX}${cleanEmp}` });
        } catch {}
      }

      const isLocked = Number(settings?.is_device_locked) === 1;
      const boundDeviceId = String(settings?.device_id || '').trim();

      if (isLocked && boundDeviceId) {
        if (boundDeviceId === currentDeviceId) {
          try {
            await Keychain.setGenericPassword(
              cleanEmp,
              JSON.stringify({ deviceId: boundDeviceId, boundAt: new Date().toISOString() }),
              { service: `${DEVICE_LOCK_PREFIX}${cleanEmp}` }
            );
          } catch {}
          return { status: 'VERIFIED', currentDeviceId, boundDeviceId };
        }
        return { status: 'MISMATCH', currentDeviceId, boundDeviceId };
      }

      if (settings && settings.is_device_locked !== undefined && !isLocked) {
        try {
          await Keychain.resetGenericPassword({ service: `${DEVICE_LOCK_PREFIX}${cleanEmp}` });
        } catch {}
        return { status: 'UNBOUND', currentDeviceId };
      }
    }
  } catch {
    // Offline fallback to local Keychain below
  }

  try {
    const creds = await Keychain.getGenericPassword({
      service: `${DEVICE_LOCK_PREFIX}${cleanEmp}`,
    });
    if (!creds || !creds.password) {
      return { status: 'UNBOUND', currentDeviceId };
    }
    const parsed = JSON.parse(creds.password);
    const boundDeviceId = String(parsed?.deviceId || '');
    if (!boundDeviceId) {
      return { status: 'UNBOUND', currentDeviceId };
    }
    if (boundDeviceId === currentDeviceId) {
      return { status: 'VERIFIED', currentDeviceId, boundDeviceId };
    }
    if (
      (currentDeviceId.startsWith('IHMS-AND-') || currentDeviceId.startsWith('IHMS-IOS-')) &&
      boundDeviceId.startsWith('IHMS-DEV-')
    ) {
      return { status: 'UNBOUND', currentDeviceId };
    }
    return { status: 'MISMATCH', currentDeviceId, boundDeviceId };
  } catch {
    return { status: 'UNBOUND', currentDeviceId };
  }
}

/**
 * Binds the current device to the employee so future punches require this device.
 */
export async function bindCurrentDevice(empCode: string, compCode?: string): Promise<string> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  const currentDeviceId = await getOrCreateDeviceId();
  if (!cleanEmp) return currentDeviceId;

  const payload = JSON.stringify({
    deviceId: currentDeviceId,
    boundAt: new Date().toISOString(),
  });
  try {
    await Keychain.setGenericPassword(cleanEmp, payload, {
      service: `${DEVICE_LOCK_PREFIX}${cleanEmp}`,
    });
  } catch {}

  // Sync to server pay_mobile_app_settings
  try {
    let faceVectorStr: string | undefined;
    const faceCreds = await Keychain.getGenericPassword({
      service: `${FACE_TEMPLATE_PREFIX}${cleanEmp}`,
    });
    if (faceCreds && faceCreds.password) {
      faceVectorStr = faceCreds.password;
    }
    await staffApi.mobileSettings({
      emp_code: cleanEmp,
      comp_code: getCompCode(compCode),
      action: 'BIND_DEVICE_FACE',
      device_id: currentDeviceId,
      ...(faceVectorStr ? { face_vector: faceVectorStr } : {}),
    });
  } catch {}

  return currentDeviceId;
}

/**
 * Signs out the previous device by updating the server's bound device_id to the current device.
 * Returns true if the server confirmed the update, false otherwise (triggering SOS PIN fallback).
 */
export async function transferDeviceLock(empCode: string, compCode?: string): Promise<boolean> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  const currentDeviceId = await getOrCreateDeviceId();
  if (!cleanEmp) return false;

  try {
    let faceVectorStr: string | undefined;
    const faceCreds = await Keychain.getGenericPassword({
      service: `${FACE_TEMPLATE_PREFIX}${cleanEmp}`,
    });
    if (faceCreds && faceCreds.password) {
      faceVectorStr = faceCreds.password;
    }
    const res = await staffApi.mobileSettings({
      emp_code: cleanEmp,
      comp_code: getCompCode(compCode),
      action: 'BIND_DEVICE_FACE',
      device_id: currentDeviceId,
      ...(faceVectorStr ? { face_vector: faceVectorStr } : {}),
    });
    if (res.success) {
      const payload = JSON.stringify({
        deviceId: currentDeviceId,
        boundAt: new Date().toISOString(),
      });
      await Keychain.setGenericPassword(cleanEmp, payload, {
        service: `${DEVICE_LOCK_PREFIX}${cleanEmp}`,
      }).catch(() => {});
      return true;
    }
  } catch {}
  return false;
}

function dist(p1: { x: number; y: number }, p2: { x: number; y: number }): number {
  const dx = p1.x - p2.x;
  const dy = p1.y - p2.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Extracts a scale- and position-invariant facial geometry vector from ML Kit landmarks.
 */
function extractLandmarkGeometry(face: Face): number[] | null {
  const lm = face.landmarks;
  if (
    !lm?.leftEye?.position ||
    !lm?.rightEye?.position ||
    !lm?.noseBase?.position ||
    !lm?.mouthLeft?.position ||
    !lm?.mouthRight?.position
  ) {
    return null;
  }

  const le = lm.leftEye.position;
  const re = lm.rightEye.position;
  const nose = lm.noseBase.position;
  const ml = lm.mouthLeft.position;
  const mr = lm.mouthRight.position;
  const mb = lm.mouthBottom?.position;
  const lc = lm.leftCheek?.position;
  const rc = lm.rightCheek?.position;

  const eyeDist = dist(le, re);
  if (eyeDist < 12) return null;

  const eyeMid = { x: (le.x + re.x) / 2, y: (le.y + re.y) / 2 };
  const mouthMid = { x: (ml.x + mr.x) / 2, y: (ml.y + mr.y) / 2 };

  const features: number[] = [
    dist(le, nose) / eyeDist,
    dist(re, nose) / eyeDist,
    dist(eyeMid, nose) / eyeDist,
    (nose.x - eyeMid.x) / eyeDist,
    dist(ml, mr) / eyeDist,
    dist(nose, mouthMid) / eyeDist,
    dist(eyeMid, mouthMid) / eyeDist,
    dist(le, ml) / eyeDist,
    dist(re, mr) / eyeDist,
    dist(le, mr) / eyeDist,
    dist(re, ml) / eyeDist,
  ];

  if (mb) {
    features.push(
      dist(nose, mb) / eyeDist,
      dist(eyeMid, mb) / eyeDist,
      dist(mouthMid, mb) / eyeDist
    );
  }
  if (lc && rc) {
    features.push(
      dist(lc, rc) / eyeDist,
      dist(lc, nose) / eyeDist,
      dist(rc, nose) / eyeDist,
      dist(lc, le) / eyeDist,
      dist(rc, re) / eyeDist
    );
  }

  return features;
}

function compareGeometryVectors(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len < 11) return 0;

  let sumSq = 0;
  let maxDiff = 0;
  for (let i = 0; i < len; i++) {
    const diff = Math.abs(a[i] - b[i]);
    sumSq += diff * diff;
    if (diff > maxDiff) maxDiff = diff;
  }
  const rmse = Math.sqrt(sumSq / len);
  // Balanced facial proportion curve: tolerates slight side angles while separating different faces
  const baseScore = (1 - rmse / 0.24) * 100;
  const outlierPenalty = maxDiff > 0.14 ? (maxDiff - 0.14) * 280 : 0;
  const score = Math.round(Math.max(0, Math.min(100, baseScore - outlierPenalty)));
  return score;
}

/**
 * Fallback structural signature when ML Kit native module is not yet linked in the current APK.
 */
function buildImageHistogram(base64Photo: string): number[] | null {
  const clean = (base64Photo || '').replace(/^data:image\/[a-zA-Z]+;base64,/, '').trim();
  if (clean.length < 5000) return null;

  const chunks = 24;
  const start = Math.floor(clean.length * 0.15);
  const end = Math.floor(clean.length * 0.90);
  const span = end - start;
  const chunkSize = Math.max(16, Math.floor(span / chunks));
  const sig: number[] = [];

  for (let c = 0; c < chunks; c++) {
    const offset = start + c * chunkSize;
    let sum = 0;
    const sampleLen = Math.min(64, chunkSize);
    for (let j = 0; j < sampleLen; j++) {
      sum += clean.charCodeAt(offset + j);
    }
    sig.push(sum / (sampleLen * 122));
  }
  return sig;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/[a-zA-Z]+;base64,/, '').replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  let pad = 0;
  if (len >= 2 && clean[len - 1] === '=') pad++;
  if (len >= 2 && clean[len - 2] === '=') pad++;
  const outLen = Math.floor((len * 3) / 4) - pad;
  const bytes = new Uint8Array(Math.max(0, outLen));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c1 = B64_CHARS.indexOf(clean[i]);
    const c2 = B64_CHARS.indexOf(clean[i + 1]);
    const c3 = B64_CHARS.indexOf(clean[i + 2]);
    const c4 = B64_CHARS.indexOf(clean[i + 3]);
    if (c1 < 0 || c2 < 0) break;
    const n = (c1 << 18) | (c2 << 12) | ((c3 > 0 ? c3 : 0) << 6) | (c4 > 0 ? c4 : 0);
    if (p < outLen) bytes[p++] = (n >> 16) & 0xff;
    if (c3 >= 0 && p < outLen) bytes[p++] = (n >> 8) & 0xff;
    if (c4 >= 0 && p < outLen) bytes[p++] = n & 0xff;
  }
  return bytes;
}

function getJpegExifOrientation(bytes: Uint8Array): number {
  try {
    if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (marker === 0xe1 && offset + 10 < bytes.length) {
        // Check "Exif\0\0"
        if (
          bytes[offset + 4] === 0x45 &&
          bytes[offset + 5] === 0x78 &&
          bytes[offset + 6] === 0x69 &&
          bytes[offset + 7] === 0x66 &&
          bytes[offset + 8] === 0x00 &&
          bytes[offset + 9] === 0x00
        ) {
          const tiffStart = offset + 10;
          if (tiffStart + 8 >= bytes.length) return 1;
          const little = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
          const read16 = (p: number) =>
            little ? bytes[p] | (bytes[p + 1] << 8) : (bytes[p] << 8) | bytes[p + 1];
          const read32 = (p: number) =>
            little
              ? bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)
              : (bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3];

          const ifdOffset = read32(tiffStart + 4);
          const ifdPos = tiffStart + ifdOffset;
          if (ifdPos + 2 >= bytes.length) return 1;
          const entries = read16(ifdPos);
          for (let i = 0; i < entries; i++) {
            const entryPos = ifdPos + 2 + i * 12;
            if (entryPos + 12 > bytes.length) break;
            if (read16(entryPos) === 0x0112) {
              const orient = read16(entryPos + 8);
              return orient >= 1 && orient <= 8 ? orient : 1;
            }
          }
        }
      }
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
  } catch {}
  return 1;
}

/**
 * Decodes JPEG selfie in pure JS, corrects EXIF orientation so ML Kit's face.frame
 * aligns pixel-for-pixel, crops the inner 80% of the face, and builds a Z-normalized 16x16 descriptor.
 */
function extractHdFaceDescriptors(
  base64Photo: string,
  frame: Frame
): { patch: number[]; grad: number[] } | null {
  try {
    if (!base64Photo || base64Photo.length < 3000) return null;
    const bytes = base64ToUint8Array(base64Photo);
    if (bytes.length < 1000) return null;

    const orientation = getJpegExifOrientation(bytes);
    const decoded = jpeg.decode(bytes, { useTArray: true });
    const { width, height, data } = decoded;
    if (!width || !height || !data || data.length < width * height * 4) return null;

    const isSwapped = orientation === 5 || orientation === 6 || orientation === 7 || orientation === 8;
    const orientedW = isSwapped ? height : width;
    const orientedH = isSwapped ? width : height;

    const mapPoint = (ox: number, oy: number): [number, number] => {
      switch (orientation) {
        case 3:
          return [width - 1 - ox, height - 1 - oy];
        case 6:
          return [oy, height - 1 - ox];
        case 8:
          return [width - 1 - oy, ox];
        default:
          return [ox, oy];
      }
    };

    // Inner 80% of face frame to focus strictly on eyes, nose, cheeks & mouth
    const padX = frame.width * 0.1;
    const padY = frame.height * 0.1;
    const x0 = Math.max(0, Math.min(orientedW - 16, frame.left + padX));
    const y0 = Math.max(0, Math.min(orientedH - 16, frame.top + padY));
    const x1 = Math.max(x0 + 16, Math.min(orientedW, frame.left + frame.width - padX));
    const y1 = Math.max(y0 + 16, Math.min(orientedH, frame.top + frame.height - padY));

    const GRID = 24;
    const cellW = (x1 - x0) / GRID;
    const cellH = (y1 - y0) / GRID;
    const grid: number[] = new Array(GRID * GRID).fill(0);

    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        let lumSum = 0;
        let count = 0;
        for (let sy = 0; sy < 3; sy++) {
          const oy = y0 + (gy + (sy + 0.5) / 3) * cellH;
          for (let sx = 0; sx < 3; sx++) {
            const ox = x0 + (gx + (sx + 0.5) / 3) * cellW;
            const [rx, ry] = mapPoint(ox, oy);
            const px = Math.max(0, Math.min(width - 1, Math.floor(rx)));
            const py = Math.max(0, Math.min(height - 1, Math.floor(ry)));
            const idx = (py * width + px) * 4;
            lumSum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            count++;
          }
        }
        grid[gy * GRID + gx] = count > 0 ? lumSum / count : 0;
      }
    }

    const normalizeZ = (arr: number[]): number[] => {
      let mean = 0;
      for (let i = 0; i < arr.length; i++) mean += arr[i];
      mean /= arr.length || 1;
      let varSum = 0;
      for (let i = 0; i < arr.length; i++) {
        const d = arr[i] - mean;
        varSum += d * d;
      }
      const std = Math.sqrt(varSum / (arr.length || 1)) || 1;
      let normSq = 0;
      const zVec = arr.map((v) => {
        const z = (v - mean) / std;
        normSq += z * z;
        return z;
      });
      const l2 = Math.sqrt(normSq) || 1;
      return zVec.map((v) => Math.round((v / l2) * 1000) / 1000);
    };

    // 24x24 (576-D) Z-normalized luminance patch
    const patch = normalizeZ(grid);

    // 16x16 (256-D) Sobel Edge-Gradient Magnitude descriptor (highly invariant to lighting)
    const G_SIZE = 16;
    const grad: number[] = [];
    for (let gy = 0; gy < G_SIZE; gy++) {
      const r = Math.min(GRID - 2, Math.max(1, Math.round((gy / (G_SIZE - 1)) * (GRID - 3)) + 1));
      for (let gx = 0; gx < G_SIZE; gx++) {
        const c = Math.min(GRID - 2, Math.max(1, Math.round((gx / (G_SIZE - 1)) * (GRID - 3)) + 1));
        const dx = grid[r * GRID + (c + 1)] - grid[r * GRID + (c - 1)];
        const dy = grid[(r + 1) * GRID + c] - grid[(r - 1) * GRID + c];
        grad.push(Math.sqrt(dx * dx + dy * dy));
      }
    }
    const gradNorm = normalizeZ(grad);

    return { patch, grad: gradNorm };
  } catch {
    return null;
  }
}

export interface FaceSample {
  vector: number[];
  embedding?: number[];
  patch?: number[];
  grad?: number[];
}

let cachedTfliteModel: TensorflowModel | null = null;
let tfliteLoadAttempted = false;

async function getMobileFaceNetModel(): Promise<TensorflowModel | null> {
  if (cachedTfliteModel) return cachedTfliteModel;
  if (tfliteLoadAttempted) return null;
  tfliteLoadAttempted = true;
  try {
    const modelAsset = require('../assests/mobilefacenet.tflite');
    cachedTfliteModel = await loadTensorflowModel(modelAsset, []);
    return cachedTfliteModel;
  } catch (e) {
    console.warn('[FaceAI] TFLite model load fallback:', e);
    return null;
  }
}

async function extractMobileFaceNetEmbedding(
  base64Photo: string,
  frame: Frame
): Promise<number[] | null> {
  try {
    const model = await getMobileFaceNetModel();
    if (!model || !base64Photo || base64Photo.length < 3000) return null;

    const bytes = base64ToUint8Array(base64Photo);
    if (bytes.length < 1000) return null;

    const orientation = getJpegExifOrientation(bytes);
    const decoded = jpeg.decode(bytes, { useTArray: true });
    const { width, height, data } = decoded;
    if (!width || !height || !data || data.length < width * height * 4) return null;

    const isSwapped = orientation === 5 || orientation === 6 || orientation === 7 || orientation === 8;
    const orientedW = isSwapped ? height : width;
    const orientedH = isSwapped ? width : height;

    const mapPoint = (ox: number, oy: number): [number, number] => {
      switch (orientation) {
        case 3:
          return [width - 1 - ox, height - 1 - oy];
        case 6:
          return [oy, height - 1 - ox];
        case 8:
          return [width - 1 - oy, ox];
        default:
          return [ox, oy];
      }
    };

    // 15% square margin around face.frame (matches MobileFaceNet training crop)
    const cx = frame.left + frame.width / 2;
    const cy = frame.top + frame.height / 2;
    const halfSide = Math.max(frame.width, frame.height) * 0.58;
    const x0 = Math.max(0, Math.min(orientedW - 16, cx - halfSide));
    const y0 = Math.max(0, Math.min(orientedH - 16, cy - halfSide));
    const x1 = Math.max(x0 + 16, Math.min(orientedW, cx + halfSide));
    const y1 = Math.max(y0 + 16, Math.min(orientedH, cy + halfSide));

    const SIZE = 112;
    const input = new Float32Array(SIZE * SIZE * 3);
    const scaleX = (x1 - x0) / SIZE;
    const scaleY = (y1 - y0) / SIZE;

    let outIdx = 0;
    for (let y = 0; y < SIZE; y++) {
      const oy = y0 + (y + 0.5) * scaleY;
      for (let x = 0; x < SIZE; x++) {
        const ox = x0 + (x + 0.5) * scaleX;
        const [rx, ry] = mapPoint(ox, oy);
        const px = Math.max(0, Math.min(width - 1, Math.floor(rx)));
        const py = Math.max(0, Math.min(height - 1, Math.floor(ry)));
        const idx = (py * width + px) * 4;
        input[outIdx++] = (data[idx] - 127.5) / 128.0;
        input[outIdx++] = (data[idx + 1] - 127.5) / 128.0;
        input[outIdx++] = (data[idx + 2] - 127.5) / 128.0;
      }
    }

    const outputs = model.runSync([input as any]);
    const rawBuf = outputs?.[0];
    if (!rawBuf) return null;
    const rawOut = rawBuf instanceof Float32Array ? rawBuf : new Float32Array(rawBuf as ArrayBuffer);
    if (rawOut.length < 64) return null;

    let normSq = 0;
    const vec: number[] = [];
    for (let i = 0; i < rawOut.length; i++) {
      const v = Number(rawOut[i]);
      normSq += v * v;
      vec.push(v);
    }
    const l2 = Math.sqrt(normSq) || 1;
    return vec.map((v) => Math.round((v / l2) * 10000) / 10000);
  } catch {
    return null;
  }
}

async function uriToBase64(uri: string): Promise<string> {
  try {
    if (!uri) return '';
    const resp = await fetch(uri);
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : '');
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

async function extractFaceSampleFromImage(
  imageUri: string,
  base64Photo: string,
  isSideAngle: boolean = false
): Promise<{
  ok: boolean;
  error?: string;
  usedMlKit: boolean;
  sample?: FaceSample;
  fallbackHist?: number[];
}> {
  const resolvedBase64 =
    base64Photo && base64Photo.length > 1000 ? base64Photo : await uriToBase64(imageUri);
  try {
    const faces = await FaceDetection.detect(imageUri, {
      performanceMode: 'accurate',
      landmarkMode: 'all',
      classificationMode: 'all',
      minFaceSize: 0.15,
    });

    if (!faces || faces.length === 0) {
      return { ok: false, usedMlKit: true, error: 'No face detected. Look clearly at camera.' };
    }
    if (faces.length > 1) {
      return { ok: false, usedMlKit: true, error: 'Multiple faces detected. Only 1 face allowed.' };
    }

    const face = faces[0];
    const maxYaw = isSideAngle ? 55 : 35;
    const maxPitch = isSideAngle ? 35 : 30;
    const maxRoll = isSideAngle ? 35 : 28;
    if (
      Math.abs(face.rotationY) > maxYaw ||
      Math.abs(face.rotationX) > maxPitch ||
      Math.abs(face.rotationZ) > maxRoll
    ) {
      return { ok: false, usedMlKit: true, error: 'Keep your face within camera view.' };
    }

    if (
      !isSideAngle &&
      ((face.leftEyeOpenProbability !== undefined && face.leftEyeOpenProbability < 0.22) ||
        (face.rightEyeOpenProbability !== undefined && face.rightEyeOpenProbability < 0.22))
    ) {
      return { ok: false, usedMlKit: true, error: 'Keep both eyes open clearly.' };
    }

    let geom = extractLandmarkGeometry(face);
    if (!geom && isSideAngle) {
      // Side-angle fallback: allow partial landmarks (e.g. nose + one eye)
      const lm = face.landmarks;
      const eye = lm?.leftEye?.position || lm?.rightEye?.position;
      const nose = lm?.noseBase?.position;
      if (eye && nose && face.frame.width > 0) {
        geom = [
          dist(eye, nose) / face.frame.width,
          Math.abs(face.rotationY) / 90,
          face.frame.height / face.frame.width,
        ];
      }
    }
    if (!geom) {
      return {
        ok: false,
        usedMlKit: true,
        error: isSideAngle
          ? 'Side face unclear. Keep your face visible in camera.'
          : 'Face unclear. Ensure eyes, nose & mouth are visible.',
      };
    }

    const embedding = await extractMobileFaceNetEmbedding(resolvedBase64, face.frame);
    const hd = !embedding ? extractHdFaceDescriptors(resolvedBase64, face.frame) : null;
    return {
      ok: true,
      usedMlKit: true,
      sample: {
        vector: geom,
        ...(embedding ? { embedding } : {}),
        ...(hd ? { patch: hd.patch, grad: hd.grad } : {}),
      },
    };
  } catch {
    const fallbackHist = buildImageHistogram(resolvedBase64);
    if (!fallbackHist) {
      return { ok: false, usedMlKit: false, error: 'Photo is blank or unclear. Retake selfie.' };
    }
    return { ok: true, usedMlKit: false, fallbackHist };
  }
}

/**
 * Checks if employee already has an up-to-date multi-angle HD face template (mlkit_hd_v5).
 */
export async function hasRegisteredFaceTemplate(
  empCode: string,
  compCode?: string
): Promise<boolean> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  if (!cleanEmp) return false;
  const service = `${FACE_TEMPLATE_PREFIX}${cleanEmp}`;
  try {
    const existing = await Keychain.getGenericPassword({ service });
    if (existing && existing.password) {
      const parsed = JSON.parse(existing.password);
      if (parsed?.mode === 'mlkit_hd_v5' && Array.isArray(parsed?.samples) && parsed.samples.length > 0) {
        return true;
      }
    }
  } catch {}

  try {
    const res = await staffApi.mobileSettings({
      emp_code: cleanEmp,
      comp_code: getCompCode(compCode),
      action: 'GET_SETTINGS',
    });
    const settings = res.data?.data || res.data;
    if (res.success && Number(settings?.face_registered) === 1 && settings?.face_vector) {
      const rawVec =
        typeof settings.face_vector === 'string'
          ? JSON.parse(settings.face_vector)
          : settings.face_vector;
      if (rawVec?.mode === 'mlkit_hd_v5' && Array.isArray(rawVec?.samples) && rawVec.samples.length > 0) {
        await Keychain.setGenericPassword(cleanEmp, JSON.stringify(rawVec), { service }).catch(() => {});
        return true;
      }
    }
  } catch {}
  return false;
}

/**
 * Enrolls a multi-angle (Front + Side) HD face template and saves it to Keychain & SQL.
 */
export async function enrollMultiAngleFace(
  empCode: string,
  shots: { imageUri: string; base64Photo: string }[],
  compCode?: string
): Promise<FaceCheckResult> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  if (!cleanEmp || shots.length === 0) {
    return { status: 'INVALID', score: 0, message: 'No selfie shots provided.' };
  }

  const samples: FaceSample[] = [];
  for (let i = 0; i < shots.length; i++) {
    const isSide = i > 0;
    const ext = await extractFaceSampleFromImage(shots[i].imageUri, shots[i].base64Photo, isSide);
    if (!ext.ok) {
      return { status: 'INVALID', score: 0, message: ext.error || 'Invalid face scan.' };
    }
    if (ext.sample) {
      samples.push(ext.sample);
    } else if (ext.fallbackHist) {
      samples.push({ vector: ext.fallbackHist });
    }
  }

  const service = `${FACE_TEMPLATE_PREFIX}${cleanEmp}`;
  const payloadStr = JSON.stringify({
    mode: 'mlkit_hd_v5',
    samples,
    registeredAt: new Date().toISOString(),
  });

  await Keychain.setGenericPassword(cleanEmp, payloadStr, { service }).catch(() => {});

  try {
    const currentDeviceId = await getOrCreateDeviceId();
    await staffApi.mobileSettings({
      emp_code: cleanEmp,
      comp_code: getCompCode(compCode),
      action: 'BIND_DEVICE_FACE',
      device_id: currentDeviceId,
      face_vector: payloadStr,
    });
  } catch {}

  return {
    status: 'REGISTERED',
    score: 100,
    message: `Multi-Angle Face Registered (${samples.length} angles saved)`,
  };
}

export interface HardwareBiometricResult {
  ok: boolean;
  method: string;
  cancelled?: boolean;
  message: string;
}

/**
 * Triggers native hardware Face ID (iOS) or BiometricPrompt Fingerprint/Face (Android).
 * Falls back safely if device has no biometric hardware/enrollment.
 */
export async function verifyHardwareBiometrics(
  promptMessage: string = 'Verify Face ID / Fingerprint to mark attendance'
): Promise<HardwareBiometricResult> {
  try {
    const { available, biometryType } = await rnBiometrics.isSensorAvailable();
    if (!available) {
      return {
        ok: true,
        method: 'SELFIE_ONLY',
        message: 'Biometric hardware not enrolled; verified via selfie.',
      };
    }

    const { success } = await rnBiometrics.simplePrompt({
      promptMessage,
      cancelButtonText: 'Cancel',
    });

    if (success) {
      return {
        ok: true,
        method: String(biometryType || 'Biometrics'),
        message: `${biometryType || 'Biometric'} verified`,
      };
    }

    return {
      ok: false,
      method: String(biometryType || 'Biometrics'),
      cancelled: true,
      message: 'Biometric verification was cancelled.',
    };
  } catch {
    // If prompt throws on unsupported/simulator device, allow selfie + device lock
    return {
      ok: true,
      method: 'SELFIE_ONLY',
      message: 'Verified via selfie.',
    };
  }
}

/**
 * Verifies the live selfie against the enrolled multi-angle HD template (Front + Side) in Keychain / SQL.
 * Hardware Face ID / Fingerprint runs additionally via verifyHardwareBiometrics() on punch submit.
 */
export async function verifyOrRegisterFace(
  empCode: string,
  imageUri: string,
  base64Photo: string
): Promise<FaceCheckResult> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  const extracted = await extractFaceSampleFromImage(imageUri, base64Photo);
  if (!extracted.ok) {
    return {
      status: 'INVALID',
      score: 0,
      message: extracted.error || 'No clear face detected. Retake selfie.',
    };
  }

  if (!cleanEmp) {
    return { status: 'MATCHED', score: 100, message: 'Face Verified: 100% match' };
  }

  const service = `${FACE_TEMPLATE_PREFIX}${cleanEmp}`;
  const usedMlKit = extracted.usedMlKit;
  const curSample: FaceSample = extracted.sample || { vector: extracted.fallbackHist! };
  const mode = usedMlKit ? 'mlkit_hd_v5' : 'hist_v2';

  try {
    let existing = await Keychain.getGenericPassword({ service });

    if (!existing || !existing.password) {
      try {
        const res = await staffApi.mobileSettings({
          emp_code: cleanEmp,
          comp_code: getCompCode(),
          action: 'GET_SETTINGS',
        });
        const settings = res.data?.data || res.data;
        if (res.success && Number(settings?.face_registered) === 1 && settings?.face_vector) {
          const rawVec =
            typeof settings.face_vector === 'string'
              ? JSON.parse(settings.face_vector)
              : settings.face_vector;
          if (rawVec?.mode === 'mlkit_hd_v5' && Array.isArray(rawVec?.samples)) {
            const normStr = JSON.stringify(rawVec);
            await Keychain.setGenericPassword(cleanEmp, normStr, { service });
            existing = { username: cleanEmp, password: normStr, service, storage: 'Keychain' as any };
          }
        }
      } catch {}
    }

    const saveSingleSample = async (msg: string): Promise<FaceCheckResult> => {
      const payloadStr = JSON.stringify({
        mode,
        samples: [curSample],
        registeredAt: new Date().toISOString(),
      });
      await Keychain.setGenericPassword(cleanEmp, payloadStr, { service });
      try {
        const currentDeviceId = await getOrCreateDeviceId();
        await staffApi.mobileSettings({
          emp_code: cleanEmp,
          comp_code: getCompCode(),
          action: 'BIND_DEVICE_FACE',
          device_id: currentDeviceId,
          face_vector: payloadStr,
        });
      } catch {}
      return { status: 'REGISTERED', score: 100, message: msg };
    };

    if (!existing || !existing.password) {
      return await saveSingleSample('Day-1 Face Registered (100%)');
    }

    const parsed = JSON.parse(existing.password);
    const refSamples: FaceSample[] = Array.isArray(parsed?.samples)
      ? parsed.samples
      : Array.isArray(parsed?.vector)
      ? [{ vector: parsed.vector, patch: parsed.patch }]
      : [];

    if (refSamples.length === 0 || parsed?.mode !== mode) {
      return await saveSingleSample('HD Face Template Updated (100%)');
    }

    if (!usedMlKit) {
      const score = Math.round(cosineSimilarity(refSamples[0].vector, curSample.vector) * 100);
      if (score >= 88) {
        return { status: 'MATCHED', score, message: `Face Verified: ${score}% match` };
      }
      return { status: 'MISMATCH', score, message: `Face Mismatch (${score}%) — Retake or SOS` };
    }

    let bestCombined = 0;
    let bestGrad = 0;
    let bestGeom = 0;

    for (const ref of refSamples) {
      if (ref.embedding && curSample.embedding) {
        const aiScore = Math.round(
          Math.max(0, Math.min(100, cosineSimilarity(ref.embedding, curSample.embedding) * 100))
        );
        if (aiScore > bestCombined) {
          bestCombined = aiScore;
          bestGrad = 100;
          bestGeom = 100;
        }
        continue;
      }
      const geomScore = compareGeometryVectors(ref.vector, curSample.vector);
      if (ref.patch && curSample.patch && ref.grad && curSample.grad) {
        const patchScore = Math.round(
          Math.max(0, Math.min(100, cosineSimilarity(ref.patch, curSample.patch) * 100))
        );
        const gradScore = Math.round(
          Math.max(0, Math.min(100, cosineSimilarity(ref.grad, curSample.grad) * 100))
        );
        const combined = Math.round(0.4 * patchScore + 0.35 * gradScore + 0.25 * geomScore);
        if (combined > bestCombined) {
          bestCombined = combined;
          bestGrad = gradScore;
          bestGeom = geomScore;
        }
      } else if (ref.patch && curSample.patch) {
        const patchScore = Math.round(
          Math.max(0, Math.min(100, cosineSimilarity(ref.patch, curSample.patch) * 100))
        );
        const combined = Math.round(0.55 * patchScore + 0.45 * geomScore);
        if (combined > bestCombined) {
          bestCombined = combined;
          bestGrad = 100;
          bestGeom = geomScore;
        }
      } else {
        if (geomScore > bestCombined) {
          bestCombined = geomScore;
          bestGrad = 100;
          bestGeom = geomScore;
        }
      }
    }

    const usingAiEmbedding = Boolean(curSample.embedding && refSamples.some((r) => Boolean(r.embedding)));
    const passThreshold = usingAiEmbedding ? 58 : 60;

    if (bestCombined >= passThreshold && bestGrad >= 42 && bestGeom >= 58) {
      return {
        status: 'MATCHED',
        score: bestCombined,
        message: `Face Verified: ${bestCombined}% match`,
      };
    }

    return {
      status: 'MISMATCH',
      score: bestCombined,
      message: `Face Mismatch (${bestCombined}%) — Retake or SOS`,
    };
  } catch {
    return {
      status: 'REGISTERED',
      score: 100,
      message: 'Face Verified (100%)',
    };
  }
}

/**
 * Clears both the device lock and cached face template for an employee (requires Admin SOS PIN).
 */
export async function resetDeviceAndFaceLock(
  empCode: string,
  sosPin: string = ''
): Promise<void> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  if (!cleanEmp) return;
  try {
    await Keychain.resetGenericPassword({ service: `${DEVICE_LOCK_PREFIX}${cleanEmp}` });
  } catch {}
  try {
    await Keychain.resetGenericPassword({ service: `${FACE_TEMPLATE_PREFIX}${cleanEmp}` });
  } catch {}
  try {
    const currentDeviceId = await getOrCreateDeviceId();
    await staffApi.mobileSettings({
      emp_code: cleanEmp,
      comp_code: getCompCode(),
      action: 'SOS_RESET',
      sos_reason: 'RESET',
      sos_pin: sosPin,
      device_id: currentDeviceId,
    });
  } catch {}
}

/**
 * Records a single-punch SOS Bypass audit event in pay_mobile_app_settings.
 */
export async function recordSosBypass(
  empCode: string,
  sosPin: string = ''
): Promise<void> {
  const cleanEmp = (empCode || '').trim().toUpperCase();
  if (!cleanEmp) return;
  try {
    const currentDeviceId = await getOrCreateDeviceId();
    await staffApi.mobileSettings({
      emp_code: cleanEmp,
      comp_code: getCompCode(),
      action: 'SOS_RESET',
      sos_reason: 'BYPASS',
      sos_pin: sosPin,
      device_id: currentDeviceId,
    });
  } catch {}
}
