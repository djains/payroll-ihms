import { create } from './createStore';
import * as Keychain from 'react-native-keychain';

export type AppLanguage = 'en' | 'hi';

interface LanguageState {
  language: AppLanguage;
  isHydrated: boolean;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  hydrateLanguage: () => Promise<void>;
}

const KEYCHAIN_SERVICE = 'ihms_app_language';

export const useLanguageStore = create<LanguageState>((set, get) => ({
  language: 'en',
  isHydrated: false,

  setLanguage: (lang: AppLanguage) => {
    set({ language: lang });
    Keychain.setGenericPassword('lang', lang, { service: KEYCHAIN_SERVICE }).catch(() => {});
  },

  toggleLanguage: () => {
    const next: AppLanguage = get().language === 'en' ? 'hi' : 'en';
    get().setLanguage(next);
  },

  hydrateLanguage: async () => {
    try {
      const creds = await Keychain.getGenericPassword({ service: KEYCHAIN_SERVICE });
      if (creds && (creds.password === 'en' || creds.password === 'hi')) {
        set({ language: creds.password, isHydrated: true });
        return;
      }
    } catch {
      // ignore storage errors and keep default 'en'
    }
    set({ isHydrated: true });
  },
}));
