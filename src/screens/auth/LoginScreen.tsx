import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Platform,
  Linking,
  Modal,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { styles } from './LoginScreen.styles';
import {
  AppScreenContainer,
  AppTextInput,
  AppButton,
  AppIcon,
} from '../../components/common';
import { useAuthStore } from '../../store/authStore';
import { showToast } from '../../store/toastStore';
import { useNavigation } from '../../navigation/navigationContext';
import { useResponsive } from '../../theme/responsive';
import { adminLoginSchema } from '../../utils/validation';
import { CompanyOption } from './CompanySelectScreen';
import {
  transferDeviceLock,
  verifyEmergencyPin,
  resetDeviceAndFaceLock,
  bindCurrentDevice,
} from '../../utils/faceAndDeviceSecurity';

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

  const {
    login,
    logout,
    isLoading,
    pendingDeviceSwitch,
    clearPendingDeviceSwitch,
  } = useAuthStore();
  const [switchingDevice, setSwitchingDevice] = useState(false);
  const [showSosInput, setShowSosInput] = useState(false);
  const [sosPin, setSosPin] = useState('');
  const [switchError, setSwitchError] = useState<string | null>(null);
  const { navigate, reset } = useNavigation();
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

    const success = await login('', username, password);
    if (success) {
      const state = useAuthStore.getState();
      if (state.pendingDeviceSwitch) {
        // Stay on LoginScreen so the Device Switch / Sign-Out Other Device modal is shown
        setShowSosInput(false);
        setSosPin('');
        setSwitchError(null);
        return;
      }
      const u = state.currentUser;
      if (u?.role === 'SUPER_ADMIN') {
        reset('SuperAdminDashboard');
      } else {
        reset('UnifiedDashboard');
      }
    }
  };

  const completeLoginNavigation = () => {
    const state = useAuthStore.getState();
    const u = state.currentUser;
    clearPendingDeviceSwitch();
    if (u?.role === 'SUPER_ADMIN') {
      reset('SuperAdminDashboard');
    } else {
      reset('UnifiedDashboard');
    }
  };

  const handleSignOutOtherDevice = async () => {
    if (!pendingDeviceSwitch || switchingDevice) return;
    setSwitchingDevice(true);
    setSwitchError(null);
    try {
      const ok = await transferDeviceLock(
        pendingDeviceSwitch.empCode,
        pendingDeviceSwitch.compCode
      );
      if (ok) {
        showToast({
          type: 'success',
          title: 'Device Switched',
          message: 'Signed out from other device. This phone is now active.',
          duration: 3800,
        });
        completeLoginNavigation();
      } else {
        setSwitchError(
          'Could not sign out other device automatically. Please enter Admin SOS PIN to unlock.'
        );
        setShowSosInput(true);
      }
    } catch {
      setSwitchError('Network error while switching device. Use Admin SOS PIN below.');
      setShowSosInput(true);
    } finally {
      setSwitchingDevice(false);
    }
  };

  const handleSosDeviceUnlock = async () => {
    if (!pendingDeviceSwitch || switchingDevice) return;
    if (!verifyEmergencyPin(sosPin, pendingDeviceSwitch.compCode)) {
      setSwitchError('Invalid or expired Admin SOS PIN. Ask Company Admin for today\'s PIN.');
      return;
    }
    setSwitchingDevice(true);
    setSwitchError(null);
    try {
      await resetDeviceAndFaceLock(pendingDeviceSwitch.empCode, sosPin);
      await bindCurrentDevice(pendingDeviceSwitch.empCode, pendingDeviceSwitch.compCode);
      showToast({
        type: 'success',
        title: 'SOS Unlock Complete',
        message: 'Device lock updated to this phone.',
        duration: 3800,
      });
      completeLoginNavigation();
    } catch {
      setSwitchError('Failed to apply SOS reset. Please try again.');
    } finally {
      setSwitchingDevice(false);
    }
  };

  const handleCancelDeviceSwitch = () => {
    setShowSosInput(false);
    setSosPin('');
    setSwitchError(null);
    logout();
  };

  return (
    <AppScreenContainer
      scrollable
      contentContainerStyle={styles.container}
      backgroundColor="#FAF8F2"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 0}
    >
      <View style={[styles.responsiveWrapper, isTablet && { maxWidth: maxContentWidth }]}>
        
        {/* Centered App Branding */}
        <View style={styles.brandingHeader}>
          <Text style={styles.heroTitle}>{selectedCompany?.name || 'NG GLOBAL'}</Text>
          <Text style={styles.heroSubtitle}>
            {selectedCompany?.subtitle?.toUpperCase() || 'INTEGRATED WORKFORCE PLATFORM'}
          </Text>
          {onChangeCompany ? (
            <TouchableOpacity
              onPress={onChangeCompany}
              activeOpacity={0.7}
              style={{ marginTop: 8, paddingVertical: 4, paddingHorizontal: 10 }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#D97706' }}>
                ← Switch Organization
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Clean Unified Login Card */}
        <View style={styles.loginCard}>
          {/* Identifier Input */}
          <AppTextInput
            label="ID"
            placeholder="Enter your ID"
            value={username}
            onChangeText={(val) => {
              setUsername(val);
              if (fieldErrors.username) {
                setFieldErrors((prev) => ({ ...prev, username: '' }));
              }
            }}
            iconLeft="person"
            autoCapitalize="none"
            error={fieldErrors.username}
            containerStyle={styles.inputItem}
          />

          {/* Password Input */}
          <AppTextInput
            label="Password"
            placeholder="Enter password"
            value={password}
            onChangeText={(val) => {
              setPassword(val);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: '' }));
              }
            }}
            iconLeft="lock"
            isPassword
            error={fieldErrors.password}
            containerStyle={styles.inputItem}
          />

          {/* Forgot Password Link */}
          <TouchableOpacity
            style={styles.forgotLink}
            onPress={() => navigate('ForgotPassword')}
            accessibilityRole="button"
            accessibilityLabel="Forgot Password"
            activeOpacity={0.7}
          >
            <Text style={styles.forgotLinkText}>Forgot Password?</Text>
            <AppIcon name="chevronRight" size={13} color="#6B7280" />
          </TouchableOpacity>

          {/* Primary Action Button */}
          <AppButton
            title="Sign In"
            onPress={handleLogin}
            loading={isLoading}
            style={styles.signInButton}
          />

          {/* Legal Links: Privacy Policy & Terms and Conditions */}
          <View style={styles.legalSection}>
            <View style={styles.legalDividerRow}>
              <View style={styles.legalDividerLine} />
              <Text style={styles.legalDividerLabel}>LEGAL & POLICIES</Text>
              <View style={styles.legalDividerLine} />
            </View>

            <View style={styles.legalCardsContainer}>
              <TouchableOpacity
                style={styles.legalCard}
                onPress={() => handleOpenUrl('https://payroll.coreal.in/login/privacy-policy')}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Privacy Policy"
              >
                <View style={styles.privacyIconBadge}>
                  <AppIcon name="privacy-policy" size={24} color="#1D4ED8" />
                </View>
                <View style={styles.legalCardContent}>
                  <Text style={styles.legalCardTitle}>Privacy Policy</Text>
                  <Text style={styles.legalCardSubtitle}>Data protection & privacy guidelines</Text>
                </View>
                <View style={styles.legalArrowBadge}>
                  <AppIcon name="arrow-right" size={15} color="#475569" />
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.legalCard}
                onPress={() => handleOpenUrl('https://payroll.coreal.in/login/terms-and-conditions')}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Terms and Conditions"
              >
                <View style={styles.termsIconBadge}>
                  <AppIcon name="terms-conditions" size={24} color="#0D9488" />
                </View>
                <View style={styles.legalCardContent}>
                  <Text style={styles.legalCardTitle}>Terms & Conditions</Text>
                  <Text style={styles.legalCardSubtitle}>Service agreement & usage rules</Text>
                </View>
                <View style={styles.legalArrowBadge}>
                  <AppIcon name="arrow-right" size={15} color="#475569" />
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>

      {/* Single-Device Login Conflict Modal */}
      <Modal
        visible={Boolean(pendingDeviceSwitch)}
        transparent
        animationType="fade"
        onRequestClose={handleCancelDeviceSwitch}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 22,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 400,
              backgroundColor: '#FFFFFF',
              borderRadius: 20,
              padding: 22,
              borderWidth: 1,
              borderColor: '#E2E8F0',
            }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                backgroundColor: '#FEF3C7',
                alignItems: 'center',
                justifyContent: 'center',
                alignSelf: 'center',
                marginBottom: 12,
              }}
            >
              <AppIcon name="lock" size={24} color="#D97706" />
            </View>

            <Text
              style={{
                fontSize: 18,
                fontWeight: '800',
                color: '#0F172A',
                textAlign: 'center',
                marginBottom: 6,
              }}
            >
              Account Active on Another Device
            </Text>

            <Text
              style={{
                fontSize: 13,
                color: '#475569',
                textAlign: 'center',
                lineHeight: 19,
                marginBottom: 14,
              }}
            >
              Your ID ({pendingDeviceSwitch?.empCode}) is currently bound to another mobile device.
              Sign out from the other device to continue on this phone.
            </Text>

            {switchError ? (
              <View
                style={{
                  backgroundColor: '#FEF2F2',
                  borderColor: '#FECACA',
                  borderWidth: 1,
                  borderRadius: 10,
                  padding: 10,
                  marginBottom: 12,
                }}
              >
                <Text style={{ fontSize: 12, color: '#B91C1C', textAlign: 'center' }}>
                  {switchError}
                </Text>
              </View>
            ) : null}

            {showSosInput ? (
              <View style={{ marginBottom: 12 }}>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: '#334155',
                    marginBottom: 6,
                  }}
                >
                  Enter Today&apos;s Admin SOS PIN
                </Text>
                <TextInput
                  value={sosPin}
                  onChangeText={setSosPin}
                  placeholder="6-digit SOS PIN"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  maxLength={6}
                  style={{
                    borderWidth: 1,
                    borderColor: '#CBD5E1',
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    height: 46,
                    fontSize: 16,
                    fontWeight: '700',
                    color: '#0F172A',
                    letterSpacing: 4,
                    textAlign: 'center',
                    marginBottom: 10,
                  }}
                />
                <TouchableOpacity
                  onPress={handleSosDeviceUnlock}
                  disabled={switchingDevice}
                  activeOpacity={0.85}
                  style={{
                    backgroundColor: '#DC2626',
                    borderRadius: 12,
                    paddingVertical: 13,
                    alignItems: 'center',
                  }}
                >
                  {switchingDevice ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                      Verify SOS PIN &amp; Switch Device
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                onPress={handleSignOutOtherDevice}
                disabled={switchingDevice}
                activeOpacity={0.85}
                style={{
                  backgroundColor: '#111827',
                  borderRadius: 12,
                  paddingVertical: 13,
                  alignItems: 'center',
                  marginBottom: 10,
                }}
              >
                {switchingDevice ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                    Sign Out From Other Device &amp; Continue
                  </Text>
                )}
              </TouchableOpacity>
            )}

            {!showSosInput ? (
              <TouchableOpacity
                onPress={() => {
                  setShowSosInput(true);
                  setSwitchError(null);
                }}
                disabled={switchingDevice}
                activeOpacity={0.75}
                style={{
                  backgroundColor: '#FFFBEB',
                  borderWidth: 1,
                  borderColor: '#FDE68A',
                  borderRadius: 12,
                  paddingVertical: 11,
                  alignItems: 'center',
                  marginBottom: 10,
                }}
              >
                <Text style={{ color: '#B45309', fontWeight: '700', fontSize: 13 }}>
                  Use Admin SOS PIN Instead
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={handleCancelDeviceSwitch}
              disabled={switchingDevice}
              activeOpacity={0.75}
              style={{
                paddingVertical: 10,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: '#64748B', fontWeight: '600', fontSize: 13 }}>
                Cancel &amp; Sign Out
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </AppScreenContainer>
  );
};
