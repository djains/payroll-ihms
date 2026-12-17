import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './AddCompanyScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  AppTextInput,
  AppButton,
  AppIcon,
  CustomAlertModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { superadminApi } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { companyStep1Schema } from '../../../utils/validation';
import { useTranslation } from '../../../i18n';
import { ms } from '../../../theme';

export const AddCompanyScreen: React.FC = () => {
  const { goBack } = useNavigation();
  const { isHindi } = useTranslation();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  // Multi-step Wizard: 1 = Entity Details, 2 = Address & Compliance, 3 = Root Admin Credentials
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Form Fields (Exact Django Backend & MySQL pay_company_master schema)
  const [companyName, setCompanyName] = useState('');
  const [empSeriesInit, setEmpSeriesInit] = useState('');
  const [fileNo, setFileNo] = useState('101');
  const [companyPan, setCompanyPan] = useState('');
  const [companyContact, setCompanyContact] = useState('');

  // Step 2: Address & Location
  const [address1, setAddress1] = useState('');
  const [address2, setAddress2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Select');
  const [pin, setPin] = useState('');

  // Step 3: Root Admin Credentials (accounts_user)
  const [adminUserId, setAdminUserId] = useState('');
  const [adminPassword, setAdminPassword] = useState('Admin@123');

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    title: string;
    message: string;
    type: 'success' | 'warning' | 'danger';
    onConfirm?: () => void;
  }>({
    visible: false,
    title: '',
    message: '',
    type: 'warning',
  });

  // Step 1 Validation with Zod
  const validateStep1 = () => {
    const result = companyStep1Schema.safeParse({
      companyName,
      fileNo,
      companyPan,
      companyContact,
    });

    if (!result.success) {
      const errs: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as string;
        if (!errs[field]) {
          errs[field] = issue.message;
        }
      }
      setErrors(errs);
      return false;
    }

    setErrors({});
    return true;
  };

  // Step 2 Validation
  const validateStep2 = () => {
    const errs: Record<string, string> = {};
    if (!address1.trim()) errs.address1 = isHindi ? 'कंपनी का पता 1 आवश्यक है' : 'Company address 1 is required';
    if (!city.trim()) errs.city = isHindi ? 'शहर का नाम आवश्यक है' : 'City name is required';
    if (!state.trim() || state === 'Select') errs.state = isHindi ? 'राज्य आवश्यक है' : 'State is required';
    if (!pin.trim() || pin.trim().length !== 6) errs.pin = isHindi ? 'पिन कोड ठीक 6 अंकों का होना चाहिए' : 'Pin number must be exactly 6 digits';

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return false;
    }
    setErrors({});
    return true;
  };

  // Final Submit Action
  const handleFinalSubmit = async () => {
    const errs: Record<string, string> = {};
    if (!adminUserId.trim()) errs.adminUserId = isHindi ? 'एडमिन यूज़रनेम आवश्यक है' : 'Admin username is required';
    if (!adminPassword.trim()) errs.adminPassword = isHindi ? 'एडमिन पासवर्ड आवश्यक है' : 'Admin password is required';

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const autoSeries = `C${Date.now().toString().slice(-4)}`;
      const res = await superadminApi.createCompany({
        company_name: companyName.trim(),
        emp_series_init: empSeriesInit.trim() || autoSeries,
        address1: address1.trim(),
        address2: address2.trim(),
        city: city.trim(),
        state: state.trim(),
        pin: pin.trim(),
        file_no: fileNo.trim() || '101',
        company_pan_no: companyPan.trim().toUpperCase() || undefined,
        company_contact_no: companyContact.trim() || undefined,
        e_invoice_applicable: 'NO',
        ds_applicable_flag: '2', // 2 = Not Applicable in legacy code
        admin_user_id: adminUserId.trim(),
        admin_password: adminPassword.trim(),
      });

      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'कंपनी बनाई गई' : 'Company Created',
          message: isHindi ? `${companyName} सफलतापूर्वक पंजीकृत हो गई है।` : `${companyName} has been registered successfully.`,
        });
        setAlertConfig({
          visible: true,
          title: isHindi ? 'टेनेंट बनाया गया' : 'Tenant Created',
          message: isHindi
            ? `कंपनी "${companyName}" सफलतापूर्वक बन गई! रूट एडमिन क्रेडेंशियल [${adminUserId}] पूर्ण कंपनी अनुमतियों के साथ सेट हो गए हैं।`
            : `Company "${companyName}" created successfully! Root Admin credentials [${adminUserId}] provisioned with full company permissions.`,
          type: 'success',
          onConfirm: () => {
            setAlertConfig((prev) => ({ ...prev, visible: false }));
            goBack();
          },
        });
      } else {
        const errorDetail = typeof res.error === 'object' ? JSON.stringify(res.error) : res.error;
        setAlertConfig({
          visible: true,
          title: isHindi ? 'निर्माण विफल' : 'Creation Failed',
          message: errorDetail || (isHindi ? 'बैकएंड ने अनुरोध अस्वीकार कर दिया। फ़ील्ड जांचें और पुनः प्रयास करें।' : 'Backend rejected payload. Check fields and try again.'),
          type: 'danger',
          onConfirm: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
        });
      }
    } catch (e: any) {
      setAlertConfig({
        visible: true,
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message: e?.message || (isHindi ? 'बैकएंड सर्वर से कनेक्ट करने में विफल।' : 'Failed to connect to backend server.'),
        type: 'danger',
        onConfirm: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppScreenContainer
      style={styles.container}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'कंपनी जोड़ें' : 'Add Company'}
          subtitle={
            isHindi
              ? `चरण ${currentStep} / 3 • ${
                  currentStep === 1
                    ? 'इकाई जानकारी'
                    : currentStep === 2
                    ? 'पता और स्थान'
                    : 'रूट एडमिन क्रेडेंशियल'
                }`
              : `Step ${currentStep} of 3 • ${
                  currentStep === 1
                    ? 'Entity Information'
                    : currentStep === 2
                    ? 'Address & Location'
                    : 'Root Admin Credentials'
                }`
          }
          onBack={() => {
            if (currentStep > 1) {
              setCurrentStep((prev) => (prev - 1) as any);
            } else {
              goBack();
            }
          }}
        />
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.contentWrap, { paddingBottom: bottomInset + 30 }]}
      >
        {/* Step Indicator Progress Bar */}
        <View style={styles.stepIndicatorRow}>
          {/* Step 1 */}
          <View style={styles.stepItem}>
            <View
              style={[
                styles.stepBadge,
                currentStep === 1 && styles.stepBadgeActive,
                currentStep > 1 && styles.stepBadgeDone,
              ]}
            >
              {currentStep > 1 ? (
                <AppIcon name="tick" size={14} color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    styles.stepBadgeText,
                    currentStep === 1 && styles.stepBadgeTextActive,
                  ]}
                >
                  1
                </Text>
              )}
            </View>
            <Text
              style={[
                styles.stepLabel,
                currentStep === 1 && styles.stepLabelActive,
              ]}
            >
              {isHindi ? 'कंपनी' : 'Company'}
            </Text>
          </View>

          <View style={[styles.stepLine, currentStep > 1 && styles.stepLineActive]} />

          {/* Step 2 */}
          <View style={styles.stepItem}>
            <View
              style={[
                styles.stepBadge,
                currentStep === 2 && styles.stepBadgeActive,
                currentStep > 2 && styles.stepBadgeDone,
              ]}
            >
              {currentStep > 2 ? (
                <AppIcon name="tick" size={14} color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    styles.stepBadgeText,
                    currentStep === 2 && styles.stepBadgeTextActive,
                  ]}
                >
                  2
                </Text>
              )}
            </View>
            <Text
              style={[
                styles.stepLabel,
                currentStep === 2 && styles.stepLabelActive,
              ]}
            >
              {isHindi ? 'स्थान' : 'Location'}
            </Text>
          </View>

          <View style={[styles.stepLine, currentStep > 2 && styles.stepLineActive]} />

          {/* Step 3 */}
          <View style={styles.stepItem}>
            <View
              style={[
                styles.stepBadge,
                currentStep === 3 && styles.stepBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.stepBadgeText,
                  currentStep === 3 && styles.stepBadgeTextActive,
                ]}
              >
                3
              </Text>
            </View>
            <Text
              style={[
                styles.stepLabel,
                currentStep === 3 && styles.stepLabelActive,
              ]}
            >
              {isHindi ? 'रूट एडमिन' : 'Root Admin'}
            </Text>
          </View>
        </View>

        {/* STEP 1: ENTITY INFORMATION */}
        {currentStep === 1 && (
          <View style={styles.formCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconCircle}>
                <Ionicons name="business-outline" size={ms(18)} color="#C62828" />
              </View>
              <View style={styles.cardHeaderTextWrap}>
                <Text style={styles.cardSectionTitle}>{isHindi ? 'इकाई प्रोफ़ाइल' : 'Entity Profile'}</Text>
                <Text style={styles.cardSectionSub}>
                  {isHindi ? 'प्राथमिक एंटरप्राइज़ पंजीकरण जानकारी दर्ज करें' : 'Enter primary enterprise registration information'}
                </Text>
              </View>
            </View>

            <AppTextInput
              label={isHindi ? 'कंपनी का कानूनी नाम *' : 'Company Legal Name *'}
              placeholder={isHindi ? 'जैसे: एपेक्स सिक्योरिटी एंड फैसिलिटी सर्विसेज प्रा. लि.' : 'e.g. Apex Security & Facility Services Pvt Ltd'}
              value={companyName}
              onChangeText={(v) => {
                setCompanyName(v);
                if (errors.companyName) setErrors((prev) => ({ ...prev, companyName: '' }));
              }}
              iconLeft="ion:business-outline"
              error={errors.companyName}
            />

            <AppTextInput
              label={isHindi ? 'फ़ाइल नंबर *' : 'File Number *'}
              placeholder={isHindi ? 'जैसे: 101' : 'e.g. 101'}
              value={fileNo}
              onChangeText={(v) => {
                setFileNo(v);
                if (errors.fileNo) setErrors((prev) => ({ ...prev, fileNo: '' }));
              }}
              keyboardType="number-pad"
              iconLeft="ion:document-text-outline"
              error={errors.fileNo}
            />

            <AppTextInput
              label={isHindi ? 'कंपनी पैन' : 'Company PAN'}
              placeholder={isHindi ? 'जैसे: ABCDE1234F (10 अक्षर)' : 'e.g. ABCDE1234F (10 chars)'}
              value={companyPan}
              onChangeText={(v) => {
                const cleaned = v.toUpperCase().trim().slice(0, 10);
                setCompanyPan(cleaned);
                if (errors.companyPan) setErrors((prev) => ({ ...prev, companyPan: '' }));
              }}
              autoCapitalize="characters"
              maxLength={10}
              iconLeft="ion:card-outline"
              error={errors.companyPan}
            />

            <AppTextInput
              label={isHindi ? 'आधिकारिक संपर्क नंबर' : 'Official Contact Number'}
              placeholder={isHindi ? 'जैसे: 9820012345 (10 अंक)' : 'e.g. 9820012345 (10 digits)'}
              value={companyContact}
              onChangeText={(v) => {
                const digits = v.replace(/\D/g, '').slice(0, 10);
                setCompanyContact(digits);
                if (errors.companyContact) setErrors((prev) => ({ ...prev, companyContact: '' }));
              }}
              keyboardType="phone-pad"
              maxLength={10}
              iconLeft="ion:call-outline"
              error={errors.companyContact}
            />
          </View>
        )}

        {/* STEP 2: ADDRESS & LOCATION */}
        {currentStep === 2 && (
          <View style={styles.formCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconCircle}>
                <Ionicons name="location-outline" size={ms(18)} color="#C62828" />
              </View>
              <View style={styles.cardHeaderTextWrap}>
                <Text style={styles.cardSectionTitle}>{isHindi ? 'पंजीकृत कार्यालय पता' : 'Registered Office Address'}</Text>
                <Text style={styles.cardSectionSub}>
                  {isHindi ? 'भौतिक कार्यालय पता और राज्य क्षेत्राधिकार' : 'Physical office address and state jurisdiction'}
                </Text>
              </View>
            </View>

            <AppTextInput
              label={isHindi ? 'पता पंक्ति 1 *' : 'Address Line 1 *'}
              placeholder={isHindi ? 'भवन / मंज़िल / सड़क' : 'Building / Floor / Street'}
              value={address1}
              onChangeText={(v) => {
                setAddress1(v);
                if (errors.address1) setErrors((prev) => ({ ...prev, address1: '' }));
              }}
              iconLeft="ion:home-outline"
              error={errors.address1}
            />

            <AppTextInput
              label={isHindi ? 'पता पंक्ति 2 (वैकल्पिक)' : 'Address Line 2 (Optional)'}
              placeholder={isHindi ? 'क्षेत्र / लैंडमार्क' : 'Area / Landmark'}
              value={address2}
              onChangeText={setAddress2}
              iconLeft="ion:home-outline"
            />

            <AppTextInput
              label={isHindi ? 'शहर *' : 'City *'}
              placeholder={isHindi ? 'जैसे: मुंबई' : 'e.g. Mumbai'}
              value={city}
              onChangeText={(v) => {
                setCity(v);
                if (errors.city) setErrors((prev) => ({ ...prev, city: '' }));
              }}
              iconLeft="ion:location-outline"
              error={errors.city}
            />

            <AppTextInput
              label={isHindi ? 'राज्य *' : 'State *'}
              placeholder={isHindi ? 'जैसे: महाराष्ट्र' : 'e.g. Maharashtra'}
              value={state}
              onChangeText={(v) => {
                setState(v);
                if (errors.state) setErrors((prev) => ({ ...prev, state: '' }));
              }}
              iconLeft="ion:map-outline"
              error={errors.state}
            />

            <AppTextInput
              label={isHindi ? 'पिन कोड (6 अंक) *' : 'Pin Code (6 Digits) *'}
              placeholder={isHindi ? 'जैसे: 400001' : 'e.g. 400001'}
              value={pin}
              onChangeText={(v) => {
                setPin(v);
                if (errors.pin) setErrors((prev) => ({ ...prev, pin: '' }));
              }}
              keyboardType="number-pad"
              maxLength={6}
              iconLeft="ion:mail-outline"
              error={errors.pin}
            />
          </View>
        )}

        {/* STEP 3: ROOT ADMIN CREDENTIALS */}
        {currentStep === 3 && (
          <View style={styles.formCard}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconCircle}>
                <Ionicons name="shield-outline" size={ms(18)} color="#C62828" />
              </View>
              <View style={styles.cardHeaderTextWrap}>
                <Text style={styles.cardSectionTitle}>{isHindi ? 'रूट एडमिन क्रेडेंशियल' : 'Root Admin Credentials'}</Text>
                <Text style={styles.cardSectionSub}>
                  {isHindi ? 'टेनेंट संचालन प्रमुख के लिए प्रारंभिक लॉगिन क्रेडेंशियल सेट करें' : 'Set up initial login credentials for the Tenant Operations Head'}
                </Text>
              </View>
            </View>

            <AppTextInput
              label={isHindi ? 'रूट एडमिन यूज़रनेम *' : 'Root Admin Username *'}
              placeholder={isHindi ? 'जैसे: admin_apex' : 'e.g. admin_apex'}
              value={adminUserId}
              onChangeText={(v) => {
                setAdminUserId(v);
                if (errors.adminUserId) setErrors((prev) => ({ ...prev, adminUserId: '' }));
              }}
              autoCapitalize="none"
              iconLeft="ion:person-outline"
              error={errors.adminUserId}
            />

            <AppTextInput
              label={isHindi ? 'पासवर्ड *' : 'Password *'}
              placeholder={isHindi ? 'सुरक्षित पासवर्ड दर्ज करें' : 'Enter secure password'}
              value={adminPassword}
              onChangeText={(v) => {
                setAdminPassword(v);
                if (errors.adminPassword) setErrors((prev) => ({ ...prev, adminPassword: '' }));
              }}
              isPassword
              iconLeft="ion:lock-closed-outline"
              error={errors.adminPassword}
            />
          </View>
        )}

        {/* Step Navigation Button Row */}
        <View style={styles.buttonRow}>
          {currentStep > 1 && (
            <TouchableOpacity
              style={styles.prevButton}
              activeOpacity={0.8}
              onPress={() => setCurrentStep((prev) => (prev - 1) as any)}
            >
              <Text style={styles.prevButtonText}>{isHindi ? 'पीछे' : 'Back'}</Text>
            </TouchableOpacity>
          )}

          {currentStep < 3 ? (
            <TouchableOpacity
              style={styles.nextButton}
              activeOpacity={0.8}
              onPress={() => {
                if (currentStep === 1 && validateStep1()) {
                  setCurrentStep(2);
                } else if (currentStep === 2 && validateStep2()) {
                  setCurrentStep(3);
                }
              }}
            >
              <Text style={styles.nextButtonText}>{isHindi ? 'अगला चरण →' : 'Next Step →'}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.nextButton}
              activeOpacity={0.8}
              onPress={handleFinalSubmit}
              disabled={submitting}
            >
              <Text style={styles.nextButtonText}>
                {submitting ? (isHindi ? 'पंजीकरण हो रहा है...' : 'Registering...') : (isHindi ? 'कंपनी बनाएँ' : 'Create Company')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Confirmation Modal */}
      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={[
          {
            text: isHindi ? 'ठीक है' : 'OK',
            style: 'default',
            onPress: () => {
              if (alertConfig.onConfirm) alertConfig.onConfirm();
              else setAlertConfig((prev) => ({ ...prev, visible: false }));
            },
          },
        ]}
        onClose={() => setAlertConfig((prev) => ({ ...prev, visible: false }))}
      />
    </AppScreenContainer>
  );
};
