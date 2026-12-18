import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { launchCamera } from 'react-native-image-picker';
import { styles } from './MusterRollScreen.styles';
import { AppScreenContainer, AppHeader, AppButton, AppTextInput, AppIcon } from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useAuthStore } from '../../../store/authStore';
import { supervisorApi, apiClient, API_ENDPOINTS } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { useTranslation } from '../../../i18n';
import { toLocalYmd } from '../../../utils/dateUtils';

const SHIFTS = ['Morning (06:00 - 14:00)', 'General (09:00 - 18:00)', 'Afternoon (14:00 - 22:00)', 'Night (22:00 - 06:00)'];
const SHIFT_LABELS_HI: Record<string, string> = {
  Morning: 'सुबह',
  General: 'सामान्य',
  Afternoon: 'दोपहर',
  Night: 'रात',
};

interface GuardMusterItem {
  id: string;
  name: string;
  empCode: string;
  post: string;
  status: 'PRESENT' | 'ABSENT';
  hasPhoto: boolean;
}

export const MusterRollScreen: React.FC = () => {
  const [selectedShift, setSelectedShift] = useState(SHIFTS[0]);
  const [guards, setGuards] = useState<GuardMusterItem[]>([]);
  const [loadingGuards, setLoadingGuards] = useState(true);
  const [relieverName, setRelieverName] = useState('');
  const [relieverCode, setRelieverCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();
  const { isHindi } = useTranslation();

  const unitCode = currentUser?.branchOrUnit || (currentUser as any)?.scope?.unit_code || '';
  const clientCode = (currentUser as any)?.scope?.client_code || '';

  useEffect(() => {
    let isMounted = true;
    async function fetchGuards() {
      try {
        setLoadingGuards(true);
        const res = await apiClient.get<any>(
          `${API_ENDPOINTS.EMPLOYEES}?unit_code=${encodeURIComponent(unitCode)}&active=1`
        );
        if (isMounted && res.success && res.data) {
          const list = Array.isArray(res.data) ? res.data : res.data.results || [];
          if (list.length > 0) {
            const mapped: GuardMusterItem[] = list
              .filter((e: any) => Boolean(e.emp_code))
              .slice(0, 30)
              .map((e: any, idx: number) => ({
                id: e.emp_code || `EMP_${idx}`,
                name: e.emp_name || e.emp_code,
                empCode: String(e.emp_code),
                post: e.designation_code || e.grade_code || 'Security Guard',
                status: 'PRESENT',
                hasPhoto: false,
              }));
            setGuards(mapped);
          }
        }
      } catch (err) {
        console.warn('Failed to fetch guards for unit:', err);
      } finally {
        if (isMounted) setLoadingGuards(false);
      }
    }
    fetchGuards();
    return () => {
      isMounted = false;
    };
  }, [unitCode]);

  const toggleStatus = (id: string, newStatus: 'PRESENT' | 'ABSENT') => {
    setGuards((prev) =>
      prev.map((g) => (g.id === id ? { ...g, status: newStatus } : g))
    );
  };

  const handleCapturePhoto = async (guardId: string, name: string) => {
    try {
      const res = await launchCamera({
        mediaType: 'photo',
        cameraType: 'back',
        maxWidth: 1024,
        maxHeight: 1024,
        quality: 0.6,
        saveToPhotos: false,
      });

      if (res.didCancel) return;

      if (res.assets && res.assets.length > 0) {
        setGuards((prev) =>
          prev.map((g) => (g.id === guardId ? { ...g, hasPhoto: true } : g))
        );
        showToast({
          type: 'success',
          title: isHindi ? 'फोटो सत्यापित' : 'Photo Verified',
          message: isHindi
            ? `${name} के लिए लाइव कैमरा सत्यापन फोटो कैप्चर की गई।`
            : `Live camera verification photo captured for ${name}.`,
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'कैमरा त्रुटि' : 'Camera Error',
        message: err?.message || (isHindi ? 'कैमरा हार्डवेयर खोलने में असमर्थ।' : 'Unable to open camera hardware.'),
      });
    }
  };

  const handleSubmitMuster = async () => {
    if (guards.length === 0) {
      showToast({
        type: 'error',
        title: isHindi ? 'कोई गार्ड नहीं' : 'No Guards',
        message: isHindi ? 'इस यूनिट में उपस्थिति दर्ज करने के लिए कोई कर्मचारी उपलब्ध नहीं है।' : 'No personnel available in this unit to submit attendance for.',
      });
      return;
    }

    setIsSubmitting(true);
    const todayStr = toLocalYmd();

    const records = guards.map((g) => ({
      emp_code: g.empCode,
      status: (g.status === 'PRESENT' ? 'P' : 'A') as 'P' | 'A',
      replacement_emp_code: g.status === 'ABSENT' && relieverCode ? relieverCode : null,
    }));

    try {
      const res = await supervisorApi.submitBulkAttendance({
        client_code: clientCode,
        unit_code: unitCode,
        date: todayStr,
        shift: selectedShift.split(' ')[0],
        records,
      });

      const presentCount = guards.filter((g) => g.status === 'PRESENT').length;
      const shiftKey = selectedShift.split(' ')[0];
      const shiftDisplay = isHindi ? SHIFT_LABELS_HI[shiftKey] || shiftKey : shiftKey;
      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'बल्क मस्टर सहेजा गया' : 'Bulk Muster Saved',
          message: isHindi
            ? `${shiftDisplay} मस्टर रोल सहेजा गया। ${presentCount} उपस्थित, ${guards.length - presentCount} अनुपस्थित।`
            : `${selectedShift.split(' ')[0]} muster roll saved. ${presentCount} present, ${guards.length - presentCount} absent.`,
        });
        goBack();
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'सबमिट विफल' : 'Submission Failed',
          message:
            res.error ||
            (isHindi
              ? 'मस्टर रोल सहेजा नहीं जा सका। कृपया पुनः प्रयास करें।'
              : 'Could not save muster roll. Please try again.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message:
          e?.message ||
          (isHindi
            ? 'सर्वर से संपर्क नहीं हो सका। कृपया इंटरनेट जांचें।'
            : 'Unable to reach server. Please check your connection.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const brandColor = colors.primary; // app theme (crimson)

  return (
    <AppScreenContainer scrollable contentContainerStyle={styles.container}>
      <AppHeader
        title={isHindi ? 'यूनिट गार्ड मस्टर रोल' : 'Unit Guard Muster Roll'}
        subtitle={isHindi ? 'शिफ्ट उपस्थिति एवं प्रतिस्थापन (SO)' : 'Shift Attendance & Replacement (SO)'}
        onBack={goBack}
      />

      {/* Shift Selector */}
      <View style={styles.card}>
        <Text style={styles.label}>{isHindi ? 'ऑपरेशनल शिफ्ट चुनें' : 'Select Operational Shift'}</Text>
        <View style={styles.shiftRow}>
          {SHIFTS.map((shift) => {
            const isSelected = selectedShift === shift;
            const shiftKey = shift.split(' ')[0];
            return (
              <TouchableOpacity
                key={shift}
                onPress={() => setSelectedShift(shift)}
                style={[styles.shiftBtn, isSelected && { backgroundColor: brandColor }]}
                activeOpacity={0.7}
              >
                <Text style={[styles.shiftText, isSelected && styles.shiftTextActive]} numberOfLines={1}>
                  {isHindi ? SHIFT_LABELS_HI[shiftKey] || shiftKey : shiftKey}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Deployed Guards List */}
      <View style={styles.card}>
        <Text style={styles.label}>
          {isHindi ? `तैनात गार्ड (${guards.length})` : `Deployed Guards (${guards.length})`}
        </Text>

        {loadingGuards ? (
          <View style={{ paddingVertical: 24, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={brandColor} />
            <Text style={{ marginTop: 8, color: colors.textSecondary, fontSize: 13 }}>
              {isHindi ? 'यूनिट गार्ड लोड हो रहे हैं...' : 'Loading unit guards...'}
            </Text>
          </View>
        ) : guards.length === 0 ? (
          <View style={{ paddingVertical: 20, alignItems: 'center' }}>
            <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
              {isHindi
                ? `यूनिट ${unitCode} को आवंटित कोई सक्रिय कर्मचारी नहीं मिला।`
                : `No active personnel found assigned to unit ${unitCode}.`}
            </Text>
          </View>
        ) : (
          guards.map((guard) => {
            const isPresent = guard.status === 'PRESENT';

            return (
              <View key={guard.id} style={styles.guardItem}>
                <View style={styles.guardLeft}>
                  <View>
                    <Text style={styles.guardName}>{guard.name}</Text>
                    <Text style={styles.guardMeta}>{guard.empCode} • {guard.post}</Text>
                  </View>
                </View>

                <View style={styles.statusButtons}>
                  <TouchableOpacity
                    onPress={() => toggleStatus(guard.id, 'PRESENT')}
                    style={[styles.statusMiniBtn, isPresent && styles.presentActive]}
                  >
                    <Text style={[styles.statusMiniText, isPresent && { color: colors.success }]}>P</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => toggleStatus(guard.id, 'ABSENT')}
                    style={[styles.statusMiniBtn, !isPresent && styles.absentActive]}
                  >
                    <Text style={[styles.statusMiniText, !isPresent && { color: colors.danger }]}>A</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        {/* Replacement Guard Section */}
        <View style={styles.relieverSection}>
          <Text style={styles.label}>
            {isHindi ? 'रिलीविंग / प्रतिस्थापन गार्ड असाइन करें (वैकल्पिक)' : 'Assign Relieving / Replacement Guard (Optional)'}
          </Text>
          <AppTextInput
            label={isHindi ? 'रिलीवर गार्ड का नाम' : 'Reliever Guard Name'}
            placeholder={isHindi ? 'जैसे सुनील पाटिल' : 'e.g. Sunil Patil'}
            value={relieverName}
            onChangeText={setRelieverName}
            iconLeft="person"
          />
          <AppTextInput
            label={isHindi ? 'रिलीवर कर्मचारी कोड' : 'Reliever Employee Code'}
            placeholder={isHindi ? 'जैसे G1205' : 'e.g. G1205'}
            value={relieverCode}
            onChangeText={setRelieverCode}
            autoCapitalize="characters"
            iconLeft="document"
          />
        </View>

        <AppButton
          title={
            isSubmitting
              ? (isHindi ? 'सबमिट हो रहा है...' : 'Submitting to MySQL...')
              : (isHindi ? 'शिफ्ट मस्टर रोल सबमिट करें' : 'Submit Shift Muster Roll')
          }
          onPress={handleSubmitMuster}
          iconLeft="check"
          loading={isSubmitting}
          style={styles.submitBtn}
          customColor={brandColor}
        />
      </View>
    </AppScreenContainer>
  );
};
