import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import {
  AppScreenContainer,
  AppHeader,
  AppCard,
  AppTextInput,
  AppButton,
} from '../../../components/common';
import { useNavigation } from '../../../navigation';
import { staffApi } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme';
import { styles } from './HKLeaveApplyScreen.styles';
import { useTranslation } from '../../../i18n';
import { toLocalYmd, parseFlexibleDate } from '../../../utils/dateUtils';

const SHIFT_OPTIONS = ['General (09:00 - 18:00)', 'Morning (07:00 - 15:00)', 'Evening (14:00 - 22:00)'];

export const HKLeaveApplyScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { goBack } = useNavigation();
  const brandColor = colors.primary; // app theme (crimson)

  const todayStr = toLocalYmd();
  const [selectedShift, setSelectedShift] = useState(SHIFT_OPTIONS[0]);
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const shiftLabelMap: Record<string, string> = {
    General: isHindi ? 'सामान्य' : 'General',
    Morning: isHindi ? 'सुबह' : 'Morning',
    Evening: isHindi ? 'शाम' : 'Evening',
  };

  const handleSubmit = async () => {
    const parsedFrom = parseFlexibleDate(fromDate);
    const parsedTo = parseFlexibleDate(toDate);
    if (!parsedFrom || !parsedTo) {
      showToast({
        type: 'error',
        title: isHindi ? 'अमान्य तिथि' : 'Invalid Date',
        message: isHindi
          ? 'कृपया YYYY-MM-DD प्रारूप में मान्य प्रारंभ और समाप्ति तिथि दर्ज करें।'
          : 'Please enter valid From and To dates (YYYY-MM-DD).',
      });
      return;
    }
    if (parsedTo.getTime() < parsedFrom.getTime()) {
      showToast({
        type: 'error',
        title: isHindi ? 'तिथि सीमा त्रुटि' : 'Invalid Date Range',
        message: isHindi
          ? 'समाप्ति तिथि प्रारंभ तिथि से पहले नहीं हो सकती।'
          : 'To Date cannot be earlier than From Date.',
      });
      return;
    }

    if (!reason.trim()) {
      showToast({
        type: 'error',
        title: isHindi ? 'कारण आवश्यक है' : 'Reason Required',
        message: isHindi ? 'कृपया अवकाश आवेदन का संक्षिप्त कारण लिखें।' : 'Please mention a brief reason for leave application.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await staffApi.applyLeave({
        leave_type: 'CL',
        from_date: fromDate,
        to_date: toDate,
        leave_reason: `[${selectedShift.split(' ')[0]}] ${reason.trim()}`,
      });

      if (res.success) {
        const shiftKey = selectedShift.split(' ')[0];
        showToast({
          type: 'success',
          title: isHindi ? 'हाउसकीपिंग अवकाश भेजा गया' : 'HK Leave Forwarded',
          message: isHindi
            ? `${shiftLabelMap[shiftKey] || shiftKey} शिफ्ट के लिए अनुरोध सहेजा गया और फैसिलिटी सुपरवाइज़र को भेजा गया।`
            : `Request saved & sent to Facility Supervisor for ${shiftKey}.`,
        });
        goBack();
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'सबमिट विफल' : 'Submission Failed',
          message: res.error || (isHindi ? 'अवकाश अनुरोध सबमिट करने में विफल।' : 'Failed to submit leave request.'),
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message: err?.message || (isHindi ? 'अवकाश सेवा से कनेक्ट नहीं हो सका।' : 'Could not connect to leave service.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppScreenContainer scrollable>
      <AppHeader
        title={isHindi ? 'हाउसकीपिंग अवकाश' : 'Housekeeping Leave'}
        subtitle={isHindi ? 'फैसिलिटी सुपरवाइज़र को भेजें' : 'Route to Facility Supervisor'}
        onBack={goBack}
      />

      <View style={styles.container}>
        <AppCard style={styles.card} variant="elevated">
          <Text style={styles.sectionTitle}>{isHindi ? 'अपनी शिफ्ट चुनें' : 'Select Your Shift'}</Text>
          <View style={styles.shiftRow}>
            {SHIFT_OPTIONS.map((shift) => {
              const active = shift === selectedShift;
              const shiftKey = shift.split(' ')[0];
              return (
                <TouchableOpacity
                  key={shift}
                  style={[
                    styles.shiftChip,
                    active && [styles.shiftChipActive, { backgroundColor: brandColor }],
                  ]}
                  onPress={() => setSelectedShift(shift)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.shiftChipText,
                      active && styles.shiftChipTextActive,
                    ]}
                  >
                    {shiftLabelMap[shiftKey] || shiftKey}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <AppTextInput
            label={isHindi ? 'आरंभ तिथि (YYYY-MM-DD)' : 'From Date (YYYY-MM-DD)'}
            value={fromDate}
            onChangeText={setFromDate}
          />

          <AppTextInput
            label={isHindi ? 'समाप्ति तिथि (YYYY-MM-DD)' : 'To Date (YYYY-MM-DD)'}
            value={toDate}
            onChangeText={setToDate}
          />

          <AppTextInput
            label={isHindi ? 'अनुपस्थिति का कारण' : 'Reason for Absence'}
            placeholder={isHindi ? 'उदा. पैतृक स्थान पर पारिवारिक समारोह' : 'e.g. Family function in native place'}
            value={reason}
            onChangeText={setReason}
            multiline
            numberOfLines={3}
          />
        </AppCard>

        <View style={styles.infoBanner}>
          <Text style={styles.infoText}>
            {isHindi
              ? 'ℹ️ कार्य की निरंतरता सुनिश्चित करने के लिए आपके अवकाश के दिनों में फैसिलिटी सुपरवाइज़र एक ऑन-कॉल रिलीवर गार्ड/हाउसकीपर नियुक्त करेगा।'
              : 'ℹ️ Facility supervisor will assign an on-call reliever guard/housekeeper during your leave days to ensure contract continuity.'}
          </Text>
        </View>

        <View style={styles.actionContainer}>
          <AppButton
            title={isHindi ? 'अवकाश आवेदन सबमिट करें' : 'Submit Leave Application'}
            variant="primary"
            loading={submitting}
            onPress={handleSubmit}
            customColor={brandColor}
          />
        </View>
      </View>
    </AppScreenContainer>
  );
};
