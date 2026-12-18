import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Image, ActivityIndicator } from 'react-native';
import { styles } from './GroomingChecklistScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  AppButton,
  AppIcon,
  AppTextInput,
  CustomAlertModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useTenantStore } from '../../../store/tenantStore';
import { useAuthStore } from '../../../store/authStore';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { apiClient } from '../../../api/client';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useTranslation } from '../../../i18n';

interface GroomingItem {
  id: number;
  label: string;
  labelHi: string;
  subLabel: string;
  subLabelHi: string;
}

const GROOMING_ITEMS: GroomingItem[] = [
  { id: 1, label: 'Clean & ironed uniform', labelHi: 'साफ़ और इस्त्री की हुई वर्दी', subLabel: 'Proper uniform with company logo', subLabelHi: 'कंपनी लोगो के साथ उचित वर्दी' },
  { id: 2, label: 'Safety shoes / Polished boots', labelHi: 'सेफ्टी शूज़ / पॉलिश किए हुए जूते', subLabel: 'Cleaned and tied laces', subLabelHi: 'साफ़ और बंधे हुए फीते' },
  { id: 3, label: 'Company ID Card worn visibly', labelHi: 'कंपनी आईडी कार्ड स्पष्ट रूप से पहना हुआ', subLabel: 'Lanyard with RFID card', subLabelHi: 'आरएफआईडी कार्ड के साथ लैनयार्ड' },
  { id: 4, label: 'Clean shaven / Groomed beard', labelHi: 'क्लीन शेव / सजी हुई दाढ़ी', subLabel: 'Professional appearance', subLabelHi: 'प्रोफेशनल दिखावट' },
  { id: 5, label: 'Cap / Beret positioned correctly', labelHi: 'कैप / बेरेट सही तरीके से पहनी हुई', subLabel: 'Headwear alignment', subLabelHi: 'हेडवियर का सही संरेखण' },
  { id: 6, label: 'Whistle & Lanyard equipped', labelHi: 'सीटी और डोरी (लैनयार्ड) साथ हो', subLabel: 'Operational signal kit', subLabelHi: 'ऑपरेशनल सिग्नल किट' },
  { id: 7, label: 'Baton / Torch equipped', labelHi: 'बैटॉन / टॉर्च साथ हो', subLabel: 'Security gear inspection', subLabelHi: 'सुरक्षा उपकरण निरीक्षण' },
  { id: 8, label: 'Pocket notebook & pen carried', labelHi: 'पॉकेट नोटबुक और पेन साथ हो', subLabel: 'Duty logbook readiness', subLabelHi: 'ड्यूटी लॉगबुक तैयारी' },
  { id: 9, label: 'Post awareness & greeting posture', labelHi: 'पोस्ट की जानकारी और अभिवादन मुद्रा', subLabel: 'Alert visitor protocol', subLabelHi: 'सतर्क आगंतुक प्रोटोकॉल' },
  { id: 10, label: 'Fit and alert for physical duty', labelHi: 'शारीरिक ड्यूटी के लिए फिट और सतर्क', subLabel: 'Zero intoxication & high vigilance', subLabelHi: 'शून्य नशा और उच्च सतर्कता' },
];

export const GroomingChecklistScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentCompany } = useTenantStore();
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();

  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [inspectedStaff, setInspectedStaff] = useState('');
  const [staffEmpCode, setStaffEmpCode] = useState('');
  const [remarks, setRemarks] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<{ uri: string; base64?: string } | null>(null);
  const [isPhotoPickerOpen, setIsPhotoPickerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Live Unit Master Details
  const unitCode =
    currentUser?.branchOrUnit ||
    (currentUser as any)?.scope?.unit_code ||
    (currentUser as any)?.unitCode ||
    '';
  const supervisorName = currentUser?.name || currentUser?.username || (isHindi ? 'सुपरवाइज़र' : 'Supervisor');
  const supervisorEmpCode = currentUser?.empCode || currentUser?.username || '';
  const companyName = currentCompany?.name || (currentUser as any)?.scope?.comp_name || '';

  const [unitCity, setUnitCity] = useState<string>('');
  const [unitName, setUnitName] = useState<string>('');

  useEffect(() => {
    let isMounted = true;
    const fetchUnitFromSQL = async () => {
      try {
        const res = await apiClient.get<any>(`/api/masters/units/?search=${encodeURIComponent(unitCode)}`);
        if (res.success && res.data) {
          const raw = res.data;
          const list = Array.isArray(raw) ? raw : raw.results || [raw];
          const match = list.find((item: any) => String(item.unit_code || '').trim() === unitCode) || list[0];
          if (match && isMounted) {
            if (match.unit_city) setUnitCity(match.unit_city.trim());
            if (match.unit_name) setUnitName(match.unit_name.trim());
          }
        }
      } catch {}
    };
    fetchUnitFromSQL();
    return () => {
      isMounted = false;
    };
  }, [unitCode]);

  const toggleCheck = (id: number) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const openCamera = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchCamera(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6, includeBase64: true, saveToPhotos: false },
        (response) => {
          if (response.assets && response.assets.length > 0) {
            const asset = response.assets[0];
            if (asset.uri) {
              setCapturedPhoto({
                uri: asset.uri,
                base64: asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : undefined,
              });
              showToast({
                type: 'success',
                title: isHindi ? 'फोटो कैप्चर हुई' : 'Photo Captured',
                message: isHindi ? 'गार्ड टर्नाउट साक्ष्य फोटो संलग्न हो गई।' : 'Guard turnout evidence photo attached.',
              });
            }
          }
        }
      );
    }, 250);
  };

  const openGallery = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchImageLibrary(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6, includeBase64: true },
        (response) => {
          if (response.assets && response.assets.length > 0) {
            const asset = response.assets[0];
            if (asset.uri) {
              setCapturedPhoto({
                uri: asset.uri,
                base64: asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : undefined,
              });
              showToast({
                type: 'success',
                title: isHindi ? 'फोटो संलग्न' : 'Photo Attached',
                message: isHindi ? 'गैलरी से छवि चुनी गई।' : 'Image selected from gallery.',
              });
            }
          }
        }
      );
    }, 250);
  };

  const handleSubmitGrooming = async () => {
    if (checkedIds.length < 7) {
      showToast({
        type: 'warning',
        title: isHindi ? 'न्यूनतम अनुपालन आवश्यक' : 'Minimum Compliance Required',
        message: isHindi ? 'गार्ड को 10 में से कम से कम 7 ग्रूमिंग मानकों को पूरा करना होगा।' : 'Guard must meet at least 7 out of 10 grooming checkpoints.',
      });
      return;
    }

    if (!capturedPhoto?.base64) {
      showToast({
        type: 'warning',
        title: isHindi ? 'फोटो आवश्यक है' : 'Photo Required',
        message: isHindi
          ? 'कृपया सबमिट करने से पहले निरीक्षण फोटो कैप्चर करें।'
          : 'Please capture an inspection photo before submitting.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // Backend mobile endpoint: /api/mobile/Employee_woring_image_send_new/
      // Target SQL Table: pay_android_working_image
      const payload: Record<string, any> = {
        EMP_CODE: supervisorEmpCode,
        userName: supervisorEmpCode,
        Category_name: `Grooming (${checkedIds.length}/10) - ${inspectedStaff}`,
        Upload_Image_base64: capturedPhoto.base64,
      };

      const res = await apiClient.post<any>(
        '/api/mobile/Employee_woring_image_send_new/',
        payload
      );

      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'निरीक्षण सबमिट किया गया' : 'Inspection Submitted',
          message: isHindi
            ? `गार्ड ग्रूमिंग अनुपालन (${checkedIds.length}/10) सफलतापूर्वक सहेजा गया।`
            : `Guard grooming compliance (${checkedIds.length}/10) saved successfully.`,
        });
        goBack();
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'सबमिट विफल' : 'Submission Failed',
          message:
            res.error ||
            (isHindi
              ? 'ग्रूमिंग निरीक्षण सहेजा नहीं जा सका। कृपया पुनः प्रयास करें।'
              : 'Could not save grooming inspection. Please try again.'),
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message:
          err?.message ||
          (isHindi
            ? 'सर्वर से संपर्क नहीं हो सका। कृपया इंटरनेट जांचें।'
            : 'Unable to reach server. Please check your connection and try again.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const brandColor = colors.primary; // app theme (crimson)

  return (
    <AppScreenContainer
      scrollable
      contentContainerStyle={styles.container}
      header={<AppHeader title={isHindi ? 'गार्ड ग्रूमिंग निरीक्षण' : 'Guard Grooming Inspection'} onBack={goBack} />}
    >
      {/* ── Enterprise Unit Card (Clean Business Grid) ── */}
      <View style={styles.scopeCard}>
        <View style={styles.scopeHeaderRow}>
          <View style={styles.scopeHeaderLeft}>
            <View style={styles.scopeIconWrap}>
              <AppIcon name="shield" size={18} color="#7C3AED" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.scopeHeaderTitle}>
                {isHindi ? 'टर्नाउट और ग्रूमिंग ऑडिट' : 'Turnout & Grooming Audit'}
              </Text>
              <Text style={styles.scopeHeaderSubtitle} numberOfLines={1}>
                {companyName}{unitName ? ` • ${unitName}` : ''}
              </Text>
            </View>
          </View>
        </View>

        {/* 2x2 Scope Grid */}
        <View style={styles.scopeGrid}>
          <View style={styles.scopeGridRow}>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'यूनिट कोड' : 'Unit Code'}</Text>
              <Text style={styles.scopeGridValue} numberOfLines={1}>{unitCode}</Text>
            </View>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'अनुपालन' : 'Compliance'}</Text>
              <Text
                style={[
                  styles.scopeGridValue,
                  { color: checkedIds.length >= 8 ? '#15803D' : '#B45309' },
                ]}
                numberOfLines={1}
              >
                {checkedIds.length >= 8
                  ? (isHindi ? 'अनुपालित' : 'Compliant')
                  : (isHindi ? 'सुधार आवश्यक' : 'Needs Correction')}
              </Text>
            </View>
          </View>

          <View style={styles.scopeGridRow}>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'सुपरवाइज़र' : 'Supervisor'}</Text>
              <Text style={styles.scopeGridValue} numberOfLines={1}>{supervisorName}</Text>
            </View>
            <View style={styles.scopeGridCell}>
              <Text style={styles.scopeGridLabel}>{isHindi ? 'शहर / स्थान' : 'City / Location'}</Text>
              <Text style={styles.scopeGridValue} numberOfLines={1}>
                {unitCity || unitName || '—'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* ── Section 1: Guard on Duty ── */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionBadge}>
            <Text style={styles.sectionBadgeText}>1</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>{isHindi ? 'कर्मचारी विवरण' : 'Personnel Details'}</Text>
            <Text style={styles.sectionSubtitle}>
              {isHindi ? 'ग्रूमिंग सत्यापन के लिए गार्ड' : 'Guard undergoing grooming verification'}
            </Text>
          </View>
        </View>

        <AppTextInput
          label={isHindi ? 'गार्ड का नाम और आईडी' : 'Guard Name & ID'}
          placeholder={isHindi ? 'जैसे रमेश कुमार (G-102)' : 'e.g. Ramesh Kumar (G-102)'}
          value={inspectedStaff}
          onChangeText={setInspectedStaff}
          iconLeft="person"
        />

        <AppTextInput
          label={isHindi ? 'सुपरवाइज़र ब्रीफिंग टिप्पणी' : 'Supervisor Briefing Remarks'}
          placeholder={
            isHindi
              ? 'जैसे वर्दी साफ है, विज़िटर गेट प्रोटोकॉल की जानकारी दी गई'
              : 'e.g. Uniform neat, briefing on visitor gate protocol given'
          }
          value={remarks}
          onChangeText={setRemarks}
          multiline
          numberOfLines={2}
          containerStyle={{ marginTop: 10 }}
        />
      </View>

      {/* ── Section 2: 10-Point Grooming Checklist ── */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionBadge}>
            <Text style={styles.sectionBadgeText}>2</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>{isHindi ? '10-बिंदु मानक' : '10-Point Standards'}</Text>
            <Text style={styles.sectionSubtitle}>
              {isHindi ? 'अनुपालन जांच बदलने के लिए टैप करें' : 'Tap to toggle compliance check'}
            </Text>
          </View>
        </View>

        {GROOMING_ITEMS.map((item) => {
          const isChecked = checkedIds.includes(item.id);

          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => toggleCheck(item.id)}
              style={[styles.checkRow, isChecked && styles.checkRowActive]}
              activeOpacity={0.7}
            >
              <View style={[styles.checkbox, isChecked && styles.checkboxChecked]}>
                {isChecked && <AppIcon name="check" size={13} color="#FFFFFF" />}
              </View>

              <View style={styles.checkTextWrap}>
                <Text style={[styles.checkLabel, isChecked && styles.checkLabelChecked]}>
                  {item.id}. {isHindi ? item.labelHi : item.label}
                </Text>
                <Text style={styles.checkSubLabel}>{isHindi ? item.subLabelHi : item.subLabel}</Text>
              </View>

              <View style={[styles.statusTag, isChecked ? styles.statusTagPass : styles.statusTagFail]}>
                <Text style={[styles.statusTagText, isChecked ? styles.statusTextPass : styles.statusTextFail]}>
                  {isChecked ? (isHindi ? 'पास' : 'PASS') : (isHindi ? 'फेल' : 'FAIL')}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ── Section 3: Photo Evidence Attachment ── */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionBadge}>
            <Text style={styles.sectionBadgeText}>3</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>{isHindi ? 'फोटो साक्ष्य प्रमाण' : 'Photo Proof Evidence'}</Text>
            <Text style={styles.sectionSubtitle}>
              {isHindi ? 'ड्यूटी पर तैनात गार्ड की टर्नाउट फोटो लें' : 'Capture on-duty guard turnout photo'}
            </Text>
          </View>
        </View>

        {capturedPhoto ? (
          <View style={styles.photoPreviewCard}>
            <Image source={{ uri: capturedPhoto.uri }} style={styles.photoPreviewImg} />
            <View style={styles.photoPreviewOverlay}>
              <View style={styles.photoAttachedBadge}>
                <AppIcon name="check" size={13} color="#FFFFFF" />
                <Text style={styles.photoAttachedText}>{isHindi ? 'फोटो संलग्न' : 'Photo Attached'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsPhotoPickerOpen(true)}
                style={styles.retakeBtn}
                activeOpacity={0.8}
              >
                <AppIcon name="camera" size={14} color="#FFFFFF" />
                <Text style={styles.retakeBtnText}>{isHindi ? 'दोबारा लें' : 'Retake'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            onPress={() => setIsPhotoPickerOpen(true)}
            style={styles.photoBox}
            activeOpacity={0.8}
          >
            <View style={styles.cameraIconCircle}>
              <AppIcon name="camera" size={20} color="#7C3AED" />
            </View>
            <Text style={styles.photoBoxTitle}>
              {isHindi ? 'गार्ड टर्नाउट फोटो लें' : 'Take Guard Turnout Photo'}
            </Text>
            <Text style={styles.photoBoxSub}>
              {isHindi ? 'कैमरा साक्ष्य लेने के लिए टैप करें' : 'Tap to capture camera evidence for storage'}
            </Text>
          </TouchableOpacity>
        )}

        <AppButton
          title={
            isSubmitting
              ? (isHindi ? 'डेटाबेस में सहेजा जा रहा है...' : 'Saving to Database...')
              : isHindi
              ? `शिफ्ट अधिकृत करें (${checkedIds.length}/10)`
              : `Authorize Shift (${checkedIds.length}/10)`
          }
          onPress={() => setShowConfirmModal(true)}
          disabled={isSubmitting}
          iconLeft="shield"
          style={styles.submitBtn}
          customColor={brandColor}
        />
      </View>

      {/* Photo Picker Modal */}
      <CustomAlertModal
        visible={isPhotoPickerOpen}
        title={isHindi ? 'गार्ड साक्ष्य संलग्न करें' : 'Attach Guard Evidence'}
        message={
          isHindi
            ? 'लाइव गार्ड टर्नाउट फोटो लेने के लिए कैमरा चुनें, या गैलरी से चुनें।'
            : 'Select camera to take live guard turnout picture, or choose from gallery.'
        }
        type="choose"
        buttons={[
          {
            text: isHindi ? 'कैमरा' : 'Camera',
            icon: 'camera',
            onPress: openCamera,
          },
          {
            text: isHindi ? 'गैलरी' : 'Gallery',
            icon: 'document',
            onPress: openGallery,
          },
          {
            text: isHindi ? 'रद्द करें' : 'Cancel',
            style: 'cancel',
            onPress: () => setIsPhotoPickerOpen(false),
          },
        ]}
        onClose={() => setIsPhotoPickerOpen(false)}
      />

      {/* Confirm Submission Modal */}
      <CustomAlertModal
        visible={showConfirmModal}
        title={isHindi ? 'ग्रूमिंग निरीक्षण सबमिट करें?' : 'Submit Grooming Inspection?'}
        message={
          isHindi
            ? `${checkedIds.length}/10 मानकों के अनुपालन के साथ गार्ड शिफ्ट अधिकृत करें?`
            : `Authorize guard shift with ${checkedIds.length}/10 standards compliant?`
        }
        type="info"
        buttons={[
          {
            text: isHindi ? 'रद्द करें' : 'Cancel',
            style: 'cancel',
            onPress: () => setShowConfirmModal(false),
          },
          {
            text: isHindi ? 'अभी सबमिट करें' : 'Submit Now',
            icon: 'check',
            onPress: () => {
              setShowConfirmModal(false);
              handleSubmitGrooming();
            },
          },
        ]}
        onClose={() => setShowConfirmModal(false)}
      />
    </AppScreenContainer>
  );
};
