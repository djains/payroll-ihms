import React, { useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './LoginScreen.styles';
import {
  AppScreenContainer,
  AppTextInput,
  AppIcon,
  LanguageToggle,
} from '../../components/common';
import { useTranslation } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { useNavigation } from '../../navigation/navigationContext';
import { useResponsive } from '../../theme/responsive';
import { adminLoginSchema } from '../../utils/validation';
import { CompanyOption } from './CompanySelectScreen';

const ngGlobalLogo = require('../../assests/ng_global_logo.webp');

interface LoginScreenProps {
  selectedCompany?: CompanyOption | null;
  onChangeCompany?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  selectedCompany,
  onChangeCompany,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const { login, isLoading } = useAuthStore();
  const { navigate, reset } = useNavigation();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { maxContentWidth, isTablet } = useResponsive();

  const handleOpenUrl = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (err) {
      console.warn('[LoginScreen] Error opening legal link:', url, err);
    }
  };

  const handleLogin = async () => {
    setFieldErrors({});

    const validation = adminLoginSchema.safeParse({
      username,
      password,
    });

    if (!validation.success) {
      const errors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const field = issue.path[0] as string;
        if (!errors[field]) {
          errors[field] = issue.message;
        }
      }
      setFieldErrors(errors);
      return;
    }

    const success = await login(selectedCompany?.id || '', username, password);
    if (success) {
      const state = useAuthStore.getState();
      const u = state.currentUser;
      if (u?.role === 'SUPER_ADMIN') {
        reset('SuperAdminDashboard');
      } else {
        reset('UnifiedDashboard');
      }
    }
  };

  return (
    <AppScreenContainer
      scrollable
      contentContainerStyle={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 12),
          paddingBottom: Math.max(insets.bottom, 16) + 20,
        },
      ]}
      backgroundColor="#F7F8FA"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 0}
    >
      {/* Subtle diagonal geometric stripes */}
      <View style={styles.stripe1} pointerEvents="none" />
      <View style={styles.stripe2} pointerEvents="none" />

      <View style={[styles.responsiveWrapper, isTablet && { maxWidth: maxContentWidth }]}>
        <View>
          {/* Top Bar: Switch Org + Language Toggle */}
          <View style={styles.topBar}>
            {onChangeCompany ? (
              <TouchableOpacity
                onPress={onChangeCompany}
                activeOpacity={0.7}
                style={styles.switchOrgBtn}
              >
                <AppIcon name="arrow-back" size={14} color="#C62828" />
                <Text style={styles.switchOrgText}>Switch Org</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <LanguageToggle compact />
          </View>

          {/* Brand Header */}
          <View style={styles.brandHeader}>
            <View style={styles.logoWrap}>
              <Image
                source={selectedCompany?.logo || ngGlobalLogo}
                style={[
                  styles.brandLogo,
                  selectedCompany?.id === 'coreal' && { transform: [{ scale: 2.2 }] },
                  (selectedCompany?.id === 'turag' || selectedCompany?.id === 'iss') && {
                    transform: [{ scale: 1.25 }],
                  },
                ]}
                resizeMode="contain"
              />
            </View>
          </View>

          {/* Envelope-Style Login Card */}
          <View style={styles.loginCard}>
            {/* Welcome Heading */}
            <View style={styles.welcomeBlock}>
              <Text style={styles.welcomeTitle}>Welcome back</Text>
              <Text style={styles.welcomeSubtitle}>
                Sign in to access your CRM workspace
              </Text>
            </View>

            {/* Login Form */}
            <View style={styles.formSection}>
              <AppTextInput
                label={t('emp_code_or_user')}
                placeholder="Enter Emp Code or Username"
                value={username}
                onChangeText={(val) => {
                  setUsername(val);
                  if (fieldErrors.username) {
                    setFieldErrors((prev) => ({ ...prev, username: '' }));
                  }
                }}
                iconLeft="person"
              iconColor="#C62828"
                autoCapitalize="none"
                error={fieldErrors.username}
                containerStyle={styles.inputItem}
              />

              <AppTextInput
                label={t('password')}
                placeholder="Enter Password"
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: '' }));
                  }
                }}
                iconLeft="lock"
              iconColor="#C62828"
                isPassword
                error={fieldErrors.password}
                containerStyle={styles.inputItem}
              />

              <View style={styles.forgotRow}>
                <TouchableOpacity
                  onPress={() => navigate('ForgotPassword')}
                  accessibilityRole="button"
                  accessibilityLabel="Forgot Password"
                  activeOpacity={0.7}
                >
                  <Text style={styles.forgotLinkText}>{t('forgot_password')}</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.loginButton}
                activeOpacity={0.85}
                onPress={handleLogin}
                disabled={isLoading}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.loginButtonText}>LOGIN</Text>
                    <AppIcon name="arrow-forward" size={18} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Bottom Legal Links */}
        <View>
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>LEGAL & POLICIES</Text>
            <View style={styles.dividerLine} />
          </View>
          <View style={styles.legalRow}>
            <TouchableOpacity
              onPress={() => handleOpenUrl('https://payroll.coreal.in/login/privacy-policy')}
              activeOpacity={0.7}
            >
              <Text style={styles.legalLinkText}>Privacy Policy</Text>
            </TouchableOpacity>
            <Text style={styles.legalDot}>•</Text>
            <TouchableOpacity
              onPress={() => handleOpenUrl('https://payroll.coreal.in/login/terms-and-conditions')}
              activeOpacity={0.7}
            >
              <Text style={styles.legalLinkText}>Terms & Conditions</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </AppScreenContainer>
  );
};
