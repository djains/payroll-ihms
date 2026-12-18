import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from '../../i18n';
import { showToast } from '../../store/toastStore';
import { ms } from '../../theme/responsive';

interface LanguageToggleProps {
  compact?: boolean;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ compact = false }) => {
  const { language, setLanguage } = useTranslation();

  const handleToggle = () => {
    const nextLang: 'en' | 'hi' = language === 'en' ? 'hi' : 'en';
    setLanguage(nextLang);
    showToast({
      type: 'success',
      title: nextLang === 'hi' ? 'हिन्दी' : 'English',
      message: nextLang === 'hi' ? 'भाषा हिन्दी में बदल गई है' : 'Language switched to English',
      duration: 1800,
    });
  };

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={handleToggle}
      style={styles.outerTouch}
      accessibilityRole="button"
      accessibilityLabel="Toggle Language"
    >
      <View style={[styles.container, compact && styles.containerCompact]}>
        <View style={[styles.btn, language === 'en' && styles.btnActive]}>
          <Text style={[styles.text, language === 'en' && styles.textActive]}>
            EN
          </Text>
        </View>
        <View style={[styles.btn, language === 'hi' && styles.btnActive]}>
          <Text style={[styles.text, language === 'hi' && styles.textActive]}>
            हिन्दी
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  outerTouch: {
    flexShrink: 0,
    alignSelf: 'center',
  },
  container: {
    flexDirection: 'row',
    alignItems: 'stretch',
    width: ms(114),
    height: ms(30),
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#C62828',
    overflow: 'hidden',
  },
  containerCompact: {
    width: ms(114),
    height: ms(30),
  },
  btn: {
    width: '50%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCompact: {
    width: '50%',
    height: '100%',
  },
  btnActive: {
    backgroundColor: '#C62828',
  },
  text: {
    fontSize: ms(11),
    fontWeight: '700',
    color: '#C62828',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  textCompact: {
    fontSize: ms(11),
  },
  textActive: {
    color: '#FFFFFF',
  },
});
