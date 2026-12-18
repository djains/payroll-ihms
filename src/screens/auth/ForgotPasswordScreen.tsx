import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './ForgotPasswordScreen.styles';
import {
  AppScreenContainer,
  AppTextInput,
  AppButton,
  AppIcon,
  PasswordStrengthMeter,
} from '../../components/common';
import { showToast } from '../../store/toastStore';
import { authApi } from '../../api';
import { useNavigation } from '../../navigation/navigationContext';
import { useResponsive } from '../../theme/responsive';
import { useTranslation } from '../../i18n';

export const ForgotPasswordScreen: React.FC = () => {
  const [step, setStep] = useState<'REQUEST' | 'SETUP'>('REQUEST');
  const [loginId, setLoginId] = useState('');
  const [mobile, setMobile] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const insets = useSafeAreaInsets();
  const { goBack } = useNavigation();
  const { maxContentWidth, isTablet } = useResponsive();
  const { isHindi } = useTranslation();

  const handleRequestReset = async () => {
    setFieldErrors({});
    const cleanId = loginId.trim();
    const cleanMobile = mobile.replace(/\D/g, '');

    const errors: Record<string, string> = {};
    if (!cleanId) {
      errors.loginId = isHindi ? 'लॉगिन आईडी / कर्मचारी कोड आवश्यक है' : 'Login ID / Employee Code is required';
    }
    if (!cleanMobile || cleanMobile.length < 10) {
      errors.mobile = isHindi ? 'मान्य 10-अंकीय मोबाइल नंबर दर्ज करें' : 'Enter a valid 10-digit mobile number';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsLoading(true);
    try {
      const res = await authApi.requestForgotPassword(cleanId, cleanMobile);
      if (res.success) {
        setRequestSent(true);
        showToast({
          type: 'success',
          title: isHindi ? 'अनुरोध भेजा गया' : 'Request Sent',
          message:
            res.data?.message ||
            res.data?.detail ||
            (isHindi
              ? 'आपका पासवर्ड रीसेट अनुरोध एडमिन को भेज दिया गया है। एडमिन से वन-टाइम टोकन प्राप्त करें।'
              : 'Your reset request has been sent to Admin. Once approved, enter the one-time token below.'),
        });
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'अनुरोध विफल' : 'Request Failed',
          message:
            res.error ||
            (isHindi
              ? 'पासवर्ड रीसेट अनुरोध नहीं भेजा जा सका।'
              : 'Could not submit forgot password request. Please try again.'),
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message: err?.message || (isHindi ? 'सर्वर से संपर्क नहीं हो सका।' : 'Unable to reach server.'),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSetupPassword = async () => {
    setFieldErrors({});
    const cleanToken = resetToken.trim();
    const errors: Record<string, string> = {};

    if (!cleanToken) {
      errors.resetToken = isHindi ? 'एडमिन से मिला टोकन दर्ज करें' : 'One-time token from Admin is required';
    }
    if (!newPassword || newPassword.length < 9) {
      errors.newPassword = isHindi
        ? 'नया पासवर्ड कम से कम 9 अक्षरों का होना चाहिए'
        : 'New password must be at least 9 characters';
    }
    if (newPassword !== confirmPassword) {
      errors.confirmPassword = isHindi ? 'पासवर्ड मेल नहीं खाते' : 'Passwords do not match';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsLoading(true);
    try {
      const res = await authApi.setupPasswordWithToken(cleanToken, newPassword);
      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'पासवर्ड अपडेट हो गया' : 'Password Updated',
          message:
            res.data?.detail ||
            (isHindi
              ? 'आपका नया पासवर्ड सेट हो गया है। अब आप लॉगिन कर सकते हैं।'
              : 'Your new password has been set. You can now sign in.'),
        });
        goBack();
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'रीसेट विफल' : 'Reset Failed',
          message:
            res.error ||
            (isHindi
              ? 'अमान्य या समाप्त टोकन। कृपया एडमिन से नया टोकन लें।'
              : 'Invalid or expired token. Please request a new token from Admin.'),
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message: err?.message || (isHindi ? 'सर्वर से संपर्क नहीं हो सका।' : 'Unable to reach server.'),
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AppScreenContainer
      scrollable={true}
      contentContainerStyle={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 16),
          paddingBottom: Math.max(insets.bottom, 16) + 16,
        },
      ]}
      backgroundColor="#F7F8FA"
    >
      <View style={styles.stripe1} pointerEvents="none" />
      <View style={styles.stripe2} pointerEvents="none" />

      <View style={[styles.responsiveWrapper, isTablet && { maxWidth: maxContentWidth }]}>
        <View style={styles.headerWrap}>
          <View style={styles.logoBadge}>
            <AppIcon name="lock" size={22} color="#C62828" />
          </View>
          <Text style={styles.heroTitle}>{isHindi ? 'पासवर्ड भूल गए' : 'Forgot Password'}</Text>
          <Text style={styles.heroSubtitle}>
            {step === 'REQUEST'
              ? isHindi
                ? 'एडमिन को रीसेट अनुरोध भेजें'
                : 'REQUEST PASSWORD RESET'
              : isHindi
                ? 'वन-टाइम टोकन से नया पासवर्ड सेट करें'
                : 'SET NEW PASSWORD WITH TOKEN'}
          </Text>
        </View>

        <View style={styles.card}>
          {step === 'REQUEST' ? (
            <>
              <Text style={{ fontSize: 17, fontWeight: '800', color: '#0F172A', marginBottom: 4 }}>
                {isHindi ? 'पहचान विवरण दर्ज करें' : 'Enter Account Details'}
              </Text>
              <Text style={{ fontSize: 12.5, color: '#64748B', lineHeight: 18, marginBottom: 14 }}>
                {isHindi
                  ? 'अपनी लॉगिन आईडी और पंजीकृत मोबाइल नंबर दर्ज करें। एडमिन की स्वीकृति के बाद आपको वन-टाइम टोकन मिलेगा।'
                  : 'Enter your Login ID and registered mobile number. After Admin approval, you will receive a one-time token.'}
              </Text>

              <AppTextInput
                label={isHindi ? 'लॉगिन आईडी / कर्मचारी कोड *' : 'Login ID / Employee Code *'}
                placeholder={isHindi ? 'उदा. Y00001' : 'e.g. Y00001'}
                value={loginId}
                onChangeText={(txt) => {
                  setLoginId(txt);
                  if (fieldErrors.loginId) setFieldErrors((p) => ({ ...p, loginId: '' }));
                }}
                autoCapitalize="characters"
                iconLeft="person"
                error={fieldErrors.loginId}
              />

              <AppTextInput
                label={isHindi ? 'पंजीकृत मोबाइल नंबर *' : 'Registered Mobile Number *'}
                placeholder={isHindi ? '10 अंकों का मोबाइल नंबर' : '10-digit mobile number'}
                value={mobile}
                onChangeText={(txt) => {
                  setMobile(txt.replace(/\D/g, '').slice(0, 10));
                  if (fieldErrors.mobile) setFieldErrors((p) => ({ ...p, mobile: '' }));
                }}
                keyboardType="phone-pad"
                iconLeft="call"
                error={fieldErrors.mobile}
              />

              {requestSent ? (
                <View style={{ backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', borderRadius: 10, padding: 12, marginTop: 10 }}>
                  <Text style={{ fontSize: 12, color: '#166534', lineHeight: 17 }}>
                    {isHindi
                      ? 'अनुरोध सबमिट हो गया है। एडमिन से वन-टाइम टोकन मिलने के बाद नीचे "टोकन से पासवर्ड सेट करें" पर टैप करें।'
                      : 'Request submitted. Once your Admin shares the one-time token, tap "I have a Reset Token" below.'}
                  </Text>
                </View>
              ) : null}

              <AppButton
                title={isHindi ? 'रीसेट अनुरोध भेजें' : 'Send Reset Request'}
                onPress={handleRequestReset}
                loading={isLoading}
                disabled={isLoading}
                style={{ marginTop: 8 }}
              />

              <TouchableOpacity
                style={{ marginTop: 14, alignItems: 'center', paddingVertical: 6 }}
                onPress={() => setStep('SETUP')}
                activeOpacity={0.7}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#C62828' }}>
                  {isHindi ? 'मेरे पास टोकन है → नया पासवर्ड सेट करें' : 'I have a Reset Token → Set New Password'}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={{ fontSize: 17, fontWeight: '800', color: '#0F172A', marginBottom: 4 }}>
                {isHindi ? 'नया पासवर्ड सेट करें' : 'Set New Password'}
              </Text>
              <Text style={{ fontSize: 12.5, color: '#64748B', lineHeight: 18, marginBottom: 14 }}>
                {isHindi
                  ? 'एडमिन से प्राप्त 24-घंटे वैध वन-टाइम टोकन और नया पासवर्ड दर्ज करें।'
                  : 'Enter the one-time token shared by your Admin and choose a new password.'}
              </Text>

              <AppTextInput
                label={isHindi ? 'वन-टाइम टोकन *' : 'One-Time Token *'}
                placeholder={isHindi ? 'एडमिन से मिला टोकन पेस्ट करें' : 'Paste token from Admin'}
                value={resetToken}
                onChangeText={(txt) => {
                  setResetToken(txt);
                  if (fieldErrors.resetToken) setFieldErrors((p) => ({ ...p, resetToken: '' }));
                }}
                autoCapitalize="none"
                iconLeft="key"
                error={fieldErrors.resetToken}
              />

              <AppTextInput
                label={isHindi ? 'नया पासवर्ड *' : 'New Password *'}
                placeholder={isHindi ? 'कम से कम 9 अक्षर' : 'Min 9 characters'}
                value={newPassword}
                onChangeText={(txt) => {
                  setNewPassword(txt);
                  if (fieldErrors.newPassword) setFieldErrors((p) => ({ ...p, newPassword: '' }));
                }}
                isPassword
                iconLeft="lock"
                error={fieldErrors.newPassword}
              />
              <PasswordStrengthMeter password={newPassword} minChars={9} />

              <AppTextInput
                label={isHindi ? 'पासवर्ड की पुष्टि करें *' : 'Confirm Password *'}
                placeholder={isHindi ? 'नया पासवर्ड दोबारा दर्ज करें' : 'Re-enter new password'}
                value={confirmPassword}
                onChangeText={(txt) => {
                  setConfirmPassword(txt);
                  if (fieldErrors.confirmPassword) setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                }}
                isPassword
                iconLeft="lock"
                error={fieldErrors.confirmPassword}
              />

              <AppButton
                title={isHindi ? 'पासवर्ड अपडेट करें' : 'Update Password'}
                onPress={handleSetupPassword}
                loading={isLoading}
                disabled={isLoading}
                style={{ marginTop: 8 }}
              />

              <TouchableOpacity
                style={{ marginTop: 14, alignItems: 'center', paddingVertical: 6 }}
                onPress={() => setStep('REQUEST')}
                activeOpacity={0.7}
              >
                <Text style={{ fontSize: 13, fontWeight: '600', color: '#475569' }}>
                  {isHindi ? '← रीसेट अनुरोध पर वापस जाएं' : '← Back to Reset Request'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity
            style={{ marginTop: 12, alignItems: 'center', paddingVertical: 6 }}
            onPress={goBack}
            activeOpacity={0.7}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#475569' }}>
              {isHindi ? '← लॉगिन पर लौटें' : '← Back to Login'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </AppScreenContainer>
  );
};
