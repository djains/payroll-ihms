import { useCallback } from 'react';
import { useLanguageStore, AppLanguage } from '../store/languageStore';
import { en, hi, TranslationKey } from './translations';

export type { AppLanguage, TranslationKey };
export { en, hi };

const DICTIONARIES: Record<AppLanguage, Record<TranslationKey, string>> = {
  en,
  hi,
};

export function translate(
  language: AppLanguage,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[language] || en;
  let text = dict[key] ?? en[key] ?? String(key);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`{{\\s*${k}\\s*}}`, 'g'), String(v));
    }
  }
  return text;
}

export function useTranslation() {
  const { language, setLanguage, toggleLanguage, isHydrated } = useLanguageStore();

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(language, key, params),
    [language]
  );

  return {
    t,
    language,
    isHindi: language === 'hi',
    setLanguage,
    toggleLanguage,
    isHydrated,
  };
}
