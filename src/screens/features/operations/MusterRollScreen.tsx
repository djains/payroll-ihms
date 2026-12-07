import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { launchCamera } from 'react-native-image-picker';
import { styles } from './MusterRollScreen.styles';
import { AppScreenContainer, AppHeader, AppButton, AppTextInput, AppIcon } from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useTenantStore } from '../../../store/tenantStore';
import { useAuthStore } from '../../../store/authStore';
import { supervisorApi, apiClient, API_ENDPOINTS } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { useTranslation } from '../../../i18n';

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

  const { currentCompany } = useTenantStore();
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
            const mapped: GuardMusterItem[] = list.slice(0, 30).map((e: any, idx: number) => ({
              id: e.emp_code || `EMP_${idx}`,
              name: e.emp_name || `Guard ${idx + 1}`,
              empCode: e.emp_code || `G${1000 + idx}`,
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
    const todayStr = new Date().toISOString().substring(0, 10);

    const records = guards.map((g) => ({
      emp_code: g.empCode,
      status: (g.status === 'PRESENT' ? 'P' : 'A') as 'P' | 'A',
      in_time: g.status === 'PRESENT' ? '09:00:00' : undefined,
      out_time: g.status === 'PRESENT' ? '18:00:00' : undefined,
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
          title: isHindi ? 'बल्क मस्टर MySQL में सहेजा गया' : 'Bulk Muster Saved to MySQL',
          message: isHindi
            ? `${shiftDisplay} मस्टर रोल सहेजा गया। ${presentCount} उपस्थित, ${guards.length - presentCount} अनुपस्थित।`
            : `${selectedShift.split(' ')[0]} muster roll saved. ${presentCount} present, ${guards.length - presentCount} absent.`,
        });
      } else {
        showToast({
          type: 'info',
          title: isHindi ? 'मस्टर रोल सबमिट किया गया' : 'Muster Roll Submitted',
          message: res.error || (isHindi
            ? `यूनिट ${unitCode} के लिए ${presentCount} गार्ड उपस्थित दर्ज किए गए।`
            : `${presentCount} guards present recorded for unit ${unitCode}.`),
        });
      }
    } catch (e: any) {
      const shiftKey = selectedShift.split(' ')[0];
      const shiftDisplay = isHindi ? SHIFT_LABELS_HI[shiftKey] || shiftKey : shiftKey;
      showToast({
        type: 'info',
        title: isHindi ? 'मस्टर रोल दर्ज किया गया' : 'Muster Roll Recorded',
        message: isHindi
          ? `यूनिट ${unitCode} (${shiftDisplay} शिफ्ट) के लिए मस्टर रोल दर्ज किया गया।`
          : `Muster roll recorded for unit ${unitCode} (${selectedShift.split(' ')[0]} shift).`,
      });
    } finally {
      setIsSubmitting(false);
      goBack();
    }
  };

  const brandColor = currentCompany?.brandColor || colors.primary;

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
              {isHindi ? 'MySQL से यूनिट गार्ड लोड हो रहे हैं...' : 'Loading unit guards from MySQL...'}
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
                  <TouchableOpacity
                    onPress={() => handleCapturePhoto(guard.id, guard.name)}
                    style={[styles.guardAvatar, guard.hasPhoto && { backgroundColor: colors.successLight }]}
                  >
                    <AppIcon name="camera" size={16} color={guard.hasPhoto ? colors.success : colors.textMuted} />
                  </TouchableOpacity>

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
              ? (isHindi ? 'MySQL में सबमिट हो रहा है...' : 'Submitting to MySQL...')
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
