import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './ForgotPasswordScreen.styles';
import {
  AppScreenContainer,
  AppTextInput,
  AppButton,
  AppIcon,
  DatePickerModal,
} from '../../components/common';
import { showToast } from '../../store/toastStore';
import { authApi } from '../../api';
import { useNavigation } from '../../navigation/navigationContext';
import { useResponsive } from '../../theme/responsive';
import { useTranslation } from '../../i18n';

export const ForgotPasswordScreen: React.FC = () => {
  const [empCode, setEmpCode] = useState('');
  const [dob, setDob] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Verified record state
  const [verifiedRecord, setVerifiedRecord] = useState<{
    name: string;
    empCode: string;
  } | null>(null);

  const insets = useSafeAreaInsets();
  const { navigate, goBack } = useNavigation();
  const { maxContentWidth, isTablet } = useResponsive();
  const { isHindi } = useTranslation();

  const handleVerify = async () => {
    setFieldErrors({});

    const cleanCode = empCode.trim().toUpperCase();
    const cleanDob = dob.trim();
    const cleanAadhaar = aadhaar.trim().replace(/\s+/g, '');

    const errors: Record<string, string> = {};
    if (!cleanCode) {
      errors.empCode = isHindi ? 'कर्मचारी कोड आवश्यक है' : 'Employee Code is required';
    }
    if (!cleanDob) {
      errors.dob = isHindi ? 'जन्म तिथि आवश्यक है' : 'Date of birth is required';
    } else if (!/^\d{2}\/\d{2}\/\d{4}$/.test(cleanDob) && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
      errors.dob = isHindi
        ? 'DD/MM/YYYY प्रारूप का उपयोग करें (उदा. 15/08/1995)'
        : 'Use format DD/MM/YYYY (e.g. 15/08/1995)';
    }
    if (!cleanAadhaar) {
      errors.aadhaar = isHindi ? 'आधार नंबर आवश्यक है' : 'Aadhaar Number is required';
    } else if (cleanAadhaar.length < 12) {
      errors.aadhaar = isHindi
        ? 'आधार कम से कम 12 अंकों का होना चाहिए'
        : 'Aadhaar must be at least 12 digits';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsLoading(true);
    try {
      const res = await authApi.verifyForgetPassword(cleanCode, cleanDob, cleanAadhaar);
      setIsLoading(false);

      if (res.success && res.data && Array.isArray(res.data) && res.data.length > 0) {
        const item = res.data[0];
        setVerifiedRecord({
          name: item.emp_name || (isHindi ? 'स्टाफ सदस्य' : 'Staff Member'),
          empCode: cleanCode,
        });
        showToast({
          type: 'success',
          title: isHindi ? 'पहचान सत्यापित' : 'Identity Verified',
          message: isHindi
            ? `${item.emp_name || cleanCode} के लिए आधिकारिक रिकॉर्ड मिल गया है।`
            : `Official record found for ${item.emp_name || cleanCode}.`,
        });
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'सत्यापन विफल' : 'Verification Failed',
          message: isHindi
            ? 'विवरण एंटरप्राइज रिकॉर्ड से मेल नहीं खा सका। कृपया कर्मचारी कोड, जन्म तिथि और आधार जांचें।'
            : 'Details could not be matched with enterprise records. Please verify Employee Code, DOB, and Aadhaar.',
        });
        setFieldErrors({
          empCode: isHindi
            ? 'विवरण एंटरप्राइज डेटाबेस रिकॉर्ड से मेल नहीं खा सका'
            : 'Details could not be matched with enterprise database records',
        });
      }
    } catch (err: any) {
      setIsLoading(false);
      showToast({
        type: 'error',
        title: isHindi ? 'कनेक्शन त्रुटि' : 'Connection Error',
        message:
          err?.message ||
          (isHindi
            ? 'बैकएंड सत्यापन सेवा से संपर्क नहीं हो सका।'
            : 'Unable to reach backend verification service.'),
      });
    }
  };

  const handleSendWhatsApp = () => {
    if (!verifiedRecord) return;
    const msg = isHindi
      ? `नमस्ते HR एडमिनिस्ट्रेटर / सुपरवाइज़र,\n\n` +
        `NG GLOBAL वर्कफोर्स ऐप पर मेरी पहचान सत्यापित हो चुकी है:\n` +
        `• कर्मचारी आईडी: ${verifiedRecord.empCode}\n` +
        `• नाम: ${verifiedRecord.name}\n\n` +
        `कृपया यूजर मैनेजमेंट में मेरा लॉगिन पासवर्ड रीसेट करें।\n\nधन्यवाद।`
      : `Hello HR Administrator / Supervisor,\n\n` +
        `My identity has been verified on the NG GLOBAL Workforce App:\n` +
        `• Employee ID: ${verifiedRecord.empCode}\n` +
        `• Name: ${verifiedRecord.name}\n\n` +
        `Please reset my login password in User Management.\n\nThank you.`;

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    Linking.openURL(url).catch(() => {
      showToast({
        type: 'warning',
        title: isHindi ? 'व्हाट्सएप नहीं खुल सका' : 'Could Not Open WhatsApp',
        message: isHindi
          ? 'कृपया सीधे HR से संपर्क करें या अपना कर्मचारी आईडी साझा करें।'
          : 'Please contact HR directly or share your Employee ID.',
      });
    });
  };

  const handleCallHelpdesk = () => {
    // Official Helpdesk / Enterprise Support
    Linking.openURL('tel:1800120000').catch(() => {
      showToast({
        type: 'info',
        title: isHindi ? 'हेल्पडेस्क फोन' : 'Helpdesk Phone',
        message: isHindi
          ? 'कृपया अपने सुपरवाइज़र या कंपनी शाखा कार्यालय से संपर्क करें।'
          : 'Please contact your supervisor or company branch office.',
      });
    });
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
      {/* Subtle diagonal geometric stripes */}
      <View style={styles.stripe1} pointerEvents="none" />
      <View style={styles.stripe2} pointerEvents="none" />

      <View style={[styles.responsiveWrapper, isTablet && { maxWidth: maxContentWidth }]}>
        
        {/* Compact Branding Header */}
        <View style={styles.headerWrap}>
          <View style={styles.logoBadge}>
            <AppIcon name="lock" size={22} color="#C62828" />
          </View>
          <Text style={styles.heroTitle}>{isHindi ? 'पासवर्ड भूल गए' : 'Forgot Password'}</Text>
          <Text style={styles.heroSubtitle}>
            {verifiedRecord
              ? (isHindi ? 'पहचान सत्यापित • HR हेल्पडेस्क' : 'IDENTITY VERIFIED • HR HELPDESK')
              : (isHindi ? '3-बिंदु पहचान सत्यापन' : '3-POINT IDENTITY VERIFICATION')}
          </Text>
        </View>

        {/* Card Centered In Identical Style */}
        <View style={styles.card}>
          {verifiedRecord ? (
            /* VERIFIED SUCCESS & HR RESET REQUEST VIEW */
            <View style={{ alignItems: 'center', width: '100%' }}>
              <View style={styles.verifiedBadge}>
                <AppIcon name="checkmark" size={26} color="#16A34A" />
              </View>

              <Text style={styles.verifiedTitle}>
                {isHindi ? 'पहचान की पुष्टि हो गई!' : 'Identity Confirmed!'}
              </Text>
              <Text style={styles.verifiedSub}>
                {isHindi
                  ? 'आपके कर्मचारी विवरण डेटाबेस के आधिकारिक रिकॉर्ड से मेल खाते हैं।'
                  : 'Your employee details matched official records database.'}
              </Text>

              {/* Employee Summary Box */}
              <View style={styles.verifiedDetailsBox}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{isHindi ? 'कर्मचारी आईडी' : 'Employee ID'}</Text>
                  <Text style={styles.detailValue}>{verifiedRecord.empCode}</Text>
                </View>
                <View style={[styles.detailRow, { borderTopWidth: 1, borderTopColor: '#F1F5F9', marginTop: 4, paddingTop: 4 }]}>
                  <Text style={styles.detailLabel}>{isHindi ? 'कर्मचारी का नाम' : 'Employee Name'}</Text>
                  <Text style={styles.detailValue}>{verifiedRecord.name}</Text>
                </View>
                <View style={[styles.detailRow, { borderTopWidth: 1, borderTopColor: '#F1F5F9', marginTop: 4, paddingTop: 4 }]}>
                  <Text style={styles.detailLabel}>{isHindi ? 'सत्यापन स्थिति' : 'Verification Status'}</Text>
                  <Text style={[styles.detailValue, { color: '#16A34A' }]}>
                    {isHindi ? '● सत्यापित' : '● Verified'}
                  </Text>
                </View>
              </View>

              <View style={styles.instructionsBox}>
                <Text style={styles.instructionsText}>
                  {isHindi
                    ? 'एंटरप्राइज डेटा सुरक्षा के अनुसार, पासवर्ड अपडेट HR एडमिनिस्ट्रेटर / सुपरवाइज़र द्वारा किए जाते हैं। अपना पूर्व-सत्यापित रीसेट अनुरोध भेजने के लिए नीचे टैप करें।'
                    : 'As per enterprise data security, password updates are performed via HR Administrator / Supervisor. Tap below to send your pre-verified reset request.'}
                </Text>
              </View>

              {/* Action 1: WhatsApp Direct Request */}
              <TouchableOpacity
                style={styles.whatsappButton}
                onPress={handleSendWhatsApp}
                activeOpacity={0.8}
              >
                <AppIcon name="chatbubble" size={18} color="#FFFFFF" />
                <Text style={styles.whatsappButtonText}>
                  {isHindi ? 'व्हाट्सएप से रीसेट अनुरोध भेजें' : 'Send Reset Request via WhatsApp'}
                </Text>
              </TouchableOpacity>

              {/* Action 2: Call Helpdesk */}
              <TouchableOpacity
                style={styles.callButton}
                onPress={handleCallHelpdesk}
                activeOpacity={0.8}
              >
                <AppIcon name="call" size={16} color="#334155" />
                <Text style={styles.callButtonText}>
                  {isHindi ? 'कंपनी हेल्पडेस्क को कॉल करें' : 'Call Company Helpdesk'}
                </Text>
              </TouchableOpacity>

              {/* Action 3: Back to Login */}
              <AppButton
                title={isHindi ? 'साइन इन पर वापस जाएं' : 'Back to Sign In'}
                onPress={() => navigate('Login')}
                style={styles.submitButton}
              />
            </View>
          ) : (
            /* INITIAL FORM: 3-POINT IDENTITY VERIFICATION */
            <>
              <View style={styles.instructionsBox}>
                <Text style={styles.instructionsText}>
                  {isHindi
                    ? 'बैकएंड रिकॉर्ड से अपनी पहचान सत्यापित करने के लिए अपना कर्मचारी आईडी, जन्म तिथि और 12 अंकों का आधार नंबर दर्ज करें।'
                    : 'Enter your Employee ID, Date of Birth, and 12-digit Aadhaar Number to verify your identity with backend records.'}
                </Text>
              </View>

              <AppTextInput
                label={isHindi ? 'कर्मचारी कोड' : 'Employee Code'}
                placeholder={isHindi ? 'उदा. Y00002, 77777006' : 'e.g. Y00002, 77777006'}
                value={empCode}
                onChangeText={(val) => {
                  setEmpCode(val);
                  if (fieldErrors.empCode) {
                    setFieldErrors((prev) => ({ ...prev, empCode: '' }));
                  }
                }}
                iconLeft="person"
                iconColor="#C62828"
                autoCapitalize="characters"
                error={fieldErrors.empCode}
                containerStyle={styles.inputItem}
              />

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setShowDatePicker(true)}
              >
                <View pointerEvents="none">
                  <AppTextInput
                    label={isHindi ? 'जन्म तिथि' : 'Date of Birth'}
                    placeholder={isHindi ? 'जन्म तिथि चुनें (DD/MM/YYYY)' : 'Select Date of Birth (DD/MM/YYYY)'}
                    value={dob}
                    editable={false}
                    iconLeft="ion:calendar-outline"
                    iconColor="#C62828"
                    error={fieldErrors.dob}
                    containerStyle={styles.inputItem}
                  />
                </View>
              </TouchableOpacity>

              <AppTextInput
                label={isHindi ? 'आधार कार्ड नंबर' : 'Aadhaar Card Number'}
                placeholder={isHindi ? '12 अंकों का आधार नंबर' : '12-digit Aadhaar number'}
                value={aadhaar}
                onChangeText={(val) => {
                  setAadhaar(val);
                  if (fieldErrors.aadhaar) {
                    setFieldErrors((prev) => ({ ...prev, aadhaar: '' }));
                  }
                }}
                iconLeft="ion:card-outline"
                iconColor="#C62828"
                keyboardType="number-pad"
                maxLength={14}
                error={fieldErrors.aadhaar}
                containerStyle={styles.inputItem}
              />

              <AppButton
                title={isHindi ? 'पहचान सत्यापित करें और रीसेट अनुरोध भेजें' : 'Verify Identity & Request Reset'}
                onPress={handleVerify}
                loading={isLoading}
                style={styles.submitButton}
              />

              <TouchableOpacity
                onPress={goBack}
                style={styles.cancelButton}
                activeOpacity={0.7}
              >
                <Text style={styles.cancelButtonText}>
                  {isHindi ? 'साइन इन पर वापस जाएं' : 'Back to Sign In'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Date Picker Modal for Date of Birth Selection */}
        <DatePickerModal
          visible={showDatePicker}
          title={isHindi ? 'जन्म तिथि चुनें' : 'Select Date of Birth'}
          initialDate={dob}
          onClose={() => setShowDatePicker(false)}
          onSelect={(formatted) => {
            setDob(formatted);
            if (fieldErrors.dob) {
              setFieldErrors((prev) => ({ ...prev, dob: '' }));
            }
          }}
        />
      </View>
    </AppScreenContainer>
  );
};
