import { NativeModules, Platform } from 'react-native';

const { LiveLocationModule } = NativeModules;

let cachedDeviceId: string | null = null;

/**
 * Returns the persistent Android hardware/app-signing device ID (Settings.Secure.ANDROID_ID)
 * so it remains identical across app uninstall/reinstall on the same phone.
 */
export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  // Android: ANDROID_ID. iOS: identifierForVendor kept in the Keychain (ios/IH/NGNativeModules.m),
  // so every iPhone gets its own id and it survives a reinstall.
  if ((Platform.OS === 'android' || Platform.OS === 'ios') && LiveLocationModule?.getDeviceId) {
    try {
      const id = await LiveLocationModule.getDeviceId();
      if (typeof id === 'string' && id.trim()) {
        cachedDeviceId = id.trim();
        return cachedDeviceId;
      }
    } catch {
      // ignore and fall through
    }
  }
  return `unknown-${Platform.OS}`;
}

export async function isDeviceGpsEnabled(): Promise<boolean> {
  if ((Platform.OS === 'android' || Platform.OS === 'ios') && LiveLocationModule?.isGpsEnabled) {
    try {
      return Boolean(await LiveLocationModule.isGpsEnabled());
    } catch {
      return true;
    }
  }
  return true;
}
