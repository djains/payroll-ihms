import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from '../../i18n';
import { showToast } from '../../store/toastStore';

interface LanguageToggleProps {
  compact?: boolean;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ compact = false }) => {
  const { language, setLanguage } = useTranslation();

  const handleSelect = (lang: 'en' | 'hi') => {
    if (language === lang) return;
    setLanguage(lang);
    showToast({
      type: 'success',
      title: lang === 'hi' ? 'हिन्दी' : 'English',
      message: lang === 'hi' ? 'भाषा हिन्दी में बदल गई है' : 'Language switched to English',
      duration: 1800,
    });
  };

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => handleSelect('en')}
        style={[styles.btn, compact && styles.btnCompact, language === 'en' && styles.btnActive]}
      >
        <Text style={[styles.text, compact && styles.textCompact, language === 'en' && styles.textActive]}>
          EN
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => handleSelect('hi')}
        style={[styles.btn, compact && styles.btnCompact, language === 'hi' && styles.btnActive]}
      >
        <Text style={[styles.text, compact && styles.textCompact, language === 'hi' && styles.textActive]}>
          हिन्दी
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignSelf: 'flex-start',
  },
  containerCompact: {
    padding: 2,
  },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  btnCompact: {
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  btnActive: {
    backgroundColor: '#1D4ED8',
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  textCompact: {
    fontSize: 11,
  },
  textActive: {
    color: '#FFFFFF',
  },
});
