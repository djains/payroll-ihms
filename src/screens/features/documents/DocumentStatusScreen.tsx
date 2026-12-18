import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  RefreshControl,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { styles } from './DocumentStatusScreen.styles';
import {
  AppIcon,
  AppTextInput,
  AppButton,
  CustomAlertModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation';
import { useAuthStore } from '../../../store/authStore';
import { showToast } from '../../../store/toastStore';
import { staffApi } from '../../../api';
import { apiClient } from '../../../api/client';
import { apiConfig } from '../../../api/config';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useTranslation } from '../../../i18n';
import Ionicons from 'react-native-vector-icons/Ionicons';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { ms } from '../../../theme/responsive';
import { brand } from '../../../theme/brand';

const CRIMSON = brand.crimson;

// Clear, recognisable icon per document type
const DOC_ICONS: Record<string, string> = {
  adhar_card_upload: 'card-account-details-outline',
  Pan_card_upload: 'card-text-outline',
  police_verification_form: 'shield-account-outline',
  bank_passbook: 'bank-outline',
  passprt_size_photo: 'account-box-outline',
  original_address_proof: 'home-map-marker',
  joining_form: 'file-sign',
};
const docIcon = (key: string) => DOC_ICONS[key] || 'file-document-outline';

// 3 document cards visible at a time
const CHIP_GAP = 10;
const CHIP_SIDE_PADDING = 16;

interface DocumentCategory {
  key: string;
  title: string;
  titleHi: string;
  shortTitle: string;
  shortTitleHi: string;
  icon: string;
  color: string;
  bgColor: string;
  inputPlaceholder?: string;
  inputPlaceholderHi?: string;
  inputLabel?: string;
  inputLabelHi?: string;
  inputMaxLength?: number;
  description: string;
  descriptionHi: string;
}

const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  {
    key: 'adhar_card_upload',
    title: 'Aadhaar Card',
    titleHi: 'आधार कार्ड',
    shortTitle: 'Aadhaar Card',
    shortTitleHi: 'आधार कार्ड',
    icon: 'id-card',
    color: '#0284C7',
    bgColor: '#E0F2FE',
    inputLabel: '12-Digit Aadhaar Number',
    inputLabelHi: '12-अंकों का आधार नंबर',
    inputPlaceholder: 'XXXX XXXX XXXX',
    inputPlaceholderHi: 'XXXX XXXX XXXX',
    inputMaxLength: 14,
    description: 'Upload front & back clear photo with QR code.',
    descriptionHi: 'QR कोड के साथ आगे और पीछे की स्पष्ट फोटो अपलोड करें।',
  },
  {
    key: 'Pan_card_upload',
    title: 'PAN Card',
    titleHi: 'पैन कार्ड',
    shortTitle: 'PAN Card',
    shortTitleHi: 'पैन कार्ड',
    icon: 'pan-card',
    color: '#D97706',
    bgColor: '#FEF3C7',
    inputLabel: '10-Digit Alphanumeric PAN',
    inputLabelHi: '10-अंकीय अल्फ़ान्यूमेरिक पैन',
    inputPlaceholder: 'e.g. ABCDE1234F',
    inputPlaceholderHi: 'जैसे ABCDE1234F',
    inputMaxLength: 10,
    description: 'Income Tax PAN card photo with visible name & number.',
    descriptionHi: 'नाम और नंबर के साथ आयकर पैन कार्ड की स्पष्ट फोटो।',
  },
  {
    key: 'police_verification_form',
    title: 'Police Clearance Certificate',
    titleHi: 'पुलिस क्लीयरेंस प्रमाणपत्र',
    shortTitle: 'Police Clearance',
    shortTitleHi: 'पुलिस क्लीयरेंस',
    icon: 'police-shield',
    color: '#7C3AED',
    bgColor: '#EDE9FE',
    inputLabel: 'Police Certificate / Token Number',
    inputLabelHi: 'पुलिस प्रमाणपत्र / टोकन नंबर',
    inputPlaceholder: 'e.g. POL-MH-2026-9812',
    inputPlaceholderHi: 'जैसे POL-MH-2026-9812',
    inputMaxLength: 30,
    description: 'Local police verification clearance document.',
    descriptionHi: 'स्थानीय पुलिस सत्यापन क्लीयरेंस दस्तावेज़।',
  },
  {
    key: 'bank_passbook',
    title: 'Bank Passbook / Cheque',
    titleHi: 'बैंक पासबुक / चेक',
    shortTitle: 'Bank Passbook',
    shortTitleHi: 'बैंक पासबुक',
    icon: 'bank-passbook',
    color: '#16A34A',
    bgColor: '#DCFCE7',
    inputLabel: 'Bank Account Number / IFSC',
    inputLabelHi: 'बैंक खाता संख्या / IFSC',
    inputPlaceholder: 'e.g. Account Number & IFSC',
    inputPlaceholderHi: 'जैसे खाता संख्या और IFSC',
    inputMaxLength: 35,
    description: 'Bank passbook first page or cancelled cheque.',
    descriptionHi: 'बैंक पासबुक का पहला पृष्ठ या कैंसिल चेक।',
  },
  {
    key: 'passprt_size_photo',
    title: 'Passport Size Photo',
    titleHi: 'पासपोर्ट साइज़ फोटो',
    shortTitle: 'Passport Photo',
    shortTitleHi: 'पासपोर्ट फोटो',
    icon: 'passport-photo',
    color: '#4F46E5',
    bgColor: '#EEF2FF',
    description: 'Recent colored photo with clear front-facing pose.',
    descriptionHi: 'स्पष्ट सामने की ओर देखती हुई हाल की रंगीन फोटो।',
  },
  {
    key: 'original_address_proof',
    title: 'Present Address Proof',
    titleHi: 'वर्तमान पता प्रमाण',
    shortTitle: 'Address Proof',
    shortTitleHi: 'पता प्रमाण',
    icon: 'home',
    color: '#0EA5E9',
    bgColor: '#E0F2FE',
    inputLabel: 'Document Proof Name',
    inputLabelHi: 'दस्तावेज़ प्रमाण का नाम',
    inputPlaceholder: 'e.g. Electricity Bill, Rent Agreement',
    inputPlaceholderHi: 'जैसे बिजली बिल, किराया समझौता',
    inputMaxLength: 50,
    description: 'Proof of present residence or permanent address.',
    descriptionHi: 'वर्तमान निवास या स्थायी पते का प्रमाण।',
  },
  {
    key: 'joining_form',
    title: 'Employee Joining Kit',
    titleHi: 'कर्मचारी जॉइनिंग किट',
    shortTitle: 'Joining Kit',
    shortTitleHi: 'जॉइनिंग किट',
    icon: 'joining-form',
    color: '#0D9488',
    bgColor: '#CCFBF1',
    description: 'Signed enterprise employee onboarding agreement.',
    descriptionHi: 'हस्ताक्षरित कर्मचारी ऑनबोर्डिंग अनुबंध।',
  },
];

export const DocumentStatusScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const [activeTab, setActiveTab] = useState<'upload' | 'status'>('upload');
  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory>(DOCUMENT_CATEGORIES[0]);
  const [identifierInput, setIdentifierInput] = useState('');
  const [pickedPhoto, setPickedPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);

  // States
  const [docRecords, setDocRecords] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPhotoPickerOpen, setIsPhotoPickerOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

  const { goBack } = useNavigation();
  const { width: winWidth } = useWindowDimensions();
  const chipWidth = Math.floor((winWidth - ms(CHIP_SIDE_PADDING) * 2 - ms(CHIP_GAP) * 2) / 3);
  const { currentUser } = useAuthStore();

  const empCode = currentUser?.empCode || currentUser?.username || '';
  const empName = currentUser?.name || 'Staff User';

  // Active record from SQL
  const activeRecord = docRecords[selectedCategory.key];
  const hasExistingRecord = !!activeRecord;
  const existingDocPath = activeRecord?.file_url || activeRecord?.image_path || null;
  const existingImageSource = existingDocPath ? apiClient.getImageSource(existingDocPath) : null;

  const fetchStatus = useCallback(async () => {
    try {
      const res = await staffApi.getDocumentsStatus(empCode);
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        const kyc = (res.data as any).kyc;
        const mapping: Record<string, any> = {};

        for (const item of list) {
          if (!mapping[item.image_name] || item.id > mapping[item.image_name].id) {
            mapping[item.image_name] = item;
          }
        }

        // Attach masked KYC details from hr_employee_kyc
        if (kyc) {
          if (kyc.aadhaar_masked) {
            const existing = mapping['adhar_card_upload'];
            mapping['adhar_card_upload'] = {
              ...(existing || { id: 101, image_name: 'adhar_card_upload', android_flag: 1, reject: 2 }),
              field1: existing?.field1 || `Aadhaar: ${kyc.aadhaar_masked}`,
              kyc_status: kyc.bank_status || 'Verified',
            };
          }
          if (kyc.pan_masked) {
            const existing = mapping['Pan_card_upload'];
            mapping['Pan_card_upload'] = {
              ...(existing || { id: 102, image_name: 'Pan_card_upload', android_flag: 1, reject: 2 }),
              field1: existing?.field1 || `PAN: ${kyc.pan_masked}`,
              kyc_status: kyc.bank_status || 'Verified',
            };
          }
          if (kyc.bank_account_masked) {
            const existing = mapping['bank_passbook'];
            mapping['bank_passbook'] = {
              ...(existing || { id: 103, image_name: 'bank_passbook', android_flag: 1, reject: 2 }),
              field1: existing?.field1 || `${kyc.bank_name || 'Bank'}: ${kyc.bank_account_masked} (IFSC: ${kyc.ifsc || 'N/A'})`,
              kyc_status: kyc.bank_status || 'Verified',
            };
          }
        }

        setDocRecords(mapping);
      }
    } catch (e) {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [empCode]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const approvedCount = useMemo(() => {
    return DOCUMENT_CATEGORIES.filter((cat) => {
      const r = docRecords[cat.key];
      return r && (r.reject === 2 || r.android_flag === 1 || r.source === 'hr_employee_document');
    }).length;
  }, [docRecords]);

  const totalCount = DOCUMENT_CATEGORIES.length;
  const percent = Math.round((approvedCount / totalCount) * 100);

  // When active record is loaded or category switched, start with an empty field.
  // The saved value is shown separately ("Saved: ..."); it is often masked (e.g. "XXXX XXXX 1234"),
  // so it must never be pre-filled and sent back to the server as the real number.
  useEffect(() => {
    setIdentifierInput('');
    setPickedPhoto(null);
  }, [selectedCategory.key, activeRecord?.id, activeRecord?.field1]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchStatus();
  };

  // Switch category
  const handleSelectCategory = (cat: DocumentCategory) => {
    setSelectedCategory(cat);
    setPickedPhoto(null);
  };

  // Camera Picker
  const openCameraPicker = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchCamera(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6, saveToPhotos: false },
        (response) => {
          if (response.assets && response.assets.length > 0) {
            const asset = response.assets[0];
            setPickedPhoto({
              uri: asset.uri || '',
              name: asset.fileName || `${selectedCategory.key}_${Date.now()}.jpg`,
              type: asset.type || 'image/jpeg',
            });
            showToast({
              type: 'success',
              title: isHindi ? 'फोटो संलग्न' : 'Photo Attached',
              message: isHindi
                ? `${selectedCategory.shortTitleHi} के लिए नई फोटो चुनी गई।`
                : `New photo chosen for ${selectedCategory.shortTitle}.`,
            });
          }
        }
      );
    }, 250);
  };

  // Gallery Picker
  const openGalleryPicker = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchImageLibrary(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6 },
        (response) => {
          if (response.assets && response.assets.length > 0) {
          const asset = response.assets[0];
          setPickedPhoto({
            uri: asset.uri || '',
            name: asset.fileName || `${selectedCategory.key}_${Date.now()}.jpg`,
            type: asset.type || 'image/jpeg',
          });
          showToast({
            type: 'success',
            title: isHindi ? 'फोटो चुनी गई' : 'Photo Selected',
            message: isHindi
              ? `${selectedCategory.shortTitleHi} के लिए नई फोटो चुनी गई।`
              : `New photo chosen for ${selectedCategory.shortTitle}.`,
          });
        }
      });
    }, 250);
  };

  // Submit / Update Document
  const handleSubmit = async () => {
    if (!pickedPhoto && !existingImageSource) {
      showToast({
        type: 'warning',
        title: isHindi ? 'फोटो आवश्यक' : 'Photo Required',
        message: isHindi ? 'कृपया दस्तावेज़ की फोटो लें या संलग्न करें।' : 'Please take or attach a photo of the document.',
      });
      return;
    }

    if (selectedCategory.inputLabel && !identifierInput.trim()) {
      showToast({
        type: 'warning',
        title: isHindi ? 'विवरण अधूरा है' : 'Missing Details',
        message: isHindi
          ? `कृपया ${selectedCategory.inputLabelHi || selectedCategory.inputLabel} दर्ज करें।`
          : `Please enter the ${selectedCategory.inputLabel}.`,
      });
      return;
    }

    // Aadhaar / PAN must be the full, real number (never a masked value)
    const rawId = identifierInput.trim();
    if (selectedCategory.key === 'adhar_card_upload' && rawId && !/^\d{12}$/.test(rawId.replace(/\s+/g, ''))) {
      showToast({
        type: 'warning',
        title: isHindi ? 'आधार नंबर गलत है' : 'Invalid Aadhaar Number',
        message: isHindi ? 'कृपया पूरा 12 अंकों का आधार नंबर दर्ज करें।' : 'Please enter the full 12-digit Aadhaar number.',
      });
      return;
    }
    if (selectedCategory.key === 'Pan_card_upload' && rawId && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(rawId.toUpperCase())) {
      showToast({
        type: 'warning',
        title: isHindi ? 'PAN नंबर गलत है' : 'Invalid PAN Number',
        message: isHindi ? 'कृपया सही PAN दर्ज करें (जैसे ABCDE1234F)।' : 'Please enter a valid PAN (e.g. ABCDE1234F).',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('emp_code', empCode);
      formData.append('emp_name', empName);
      formData.append('image_name', selectedCategory.key);
      if (identifierInput.trim()) {
        formData.append('field1', identifierInput.trim());
      }
      if (pickedPhoto) {
        formData.append('file', {
          uri: pickedPhoto.uri,
          name: pickedPhoto.name,
          type: pickedPhoto.type,
        } as any);
      }

      const res = await staffApi.uploadDocument(formData);

      // Sync KYC only after the document itself was saved, and only with a real typed number
      if (res.success && rawId) {
        if (selectedCategory.key === 'adhar_card_upload') {
          await staffApi.submitKyc({ emp_code: empCode, aadhaar: rawId.replace(/\s+/g, '') });
        } else if (selectedCategory.key === 'Pan_card_upload') {
          await staffApi.submitKyc({ emp_code: empCode, pan: rawId.toUpperCase() });
        }
      }

      if (res.success) {
        showToast({
          type: 'success',
          title: hasExistingRecord
            ? (isHindi ? 'दस्तावेज़ अपडेट हुआ' : 'Document Updated')
            : (isHindi ? 'दस्तावेज़ सबमिट हुआ' : 'Document Submitted'),
          message: isHindi
            ? `${selectedCategory.titleHi} सफलतापूर्वक ${hasExistingRecord ? 'अपडेट' : 'सबमिट'} हो गया।`
            : `${selectedCategory.title} ${hasExistingRecord ? 'updated' : 'submitted'} successfully.`,
        });
        setPickedPhoto(null);
        await fetchStatus();
        setActiveTab('status');
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'अपलोड विफल' : 'Upload Failed',
          message: res.error || (isHindi ? 'दस्तावेज़ सबमिट करने में विफल। कृपया पुनः प्रयास करें।' : 'Failed to submit document. Please try again.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'अपलोड त्रुटि' : 'Upload Error',
        message: e?.message || (isHindi ? 'दस्तावेज़ सबमिट करते समय नेटवर्क त्रुटि।' : 'Network error while submitting document.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Same status rules as the My Records list (used for the summary circles and the list)
  const getDocState = (rec: any) => {
    const isUploaded = !!rec && (!!rec.file_url || !!rec.image_path || !!rec.field1);
    const isRejected = rec?.reject === 1;
    const isPending =
      isUploaded &&
      !isRejected &&
      (rec?.reject === 0 || rec?.reject === null || rec?.reject === undefined);
    const isApproved =
      isUploaded &&
      !isRejected &&
      !isPending &&
      (rec?.reject === 2 || rec?.source === 'hr_employee_document');
    return { isUploaded, isRejected, isPending, isApproved };
  };

  const stateCounts = DOCUMENT_CATEGORIES.reduce(
    (acc, cat) => {
      const st = getDocState(docRecords[cat.key]);
      if (st.isApproved) acc.approved += 1;
      else if (st.isRejected) acc.rejected += 1;
      else if (st.isUploaded) acc.pending += 1;
      else acc.missing += 1;
      return acc;
    },
    { approved: 0, pending: 0, rejected: 0, missing: 0 }
  );

  const isComplete = percent === 100;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* ── Clean top header (same as Attendance screens) ── */}
      <View style={styles.headerBar}>
        <TouchableOpacity style={styles.circularBackBtn} onPress={goBack} activeOpacity={0.75} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={ms(20)} color={CRIMSON} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {isHindi ? 'दस्तावेज़ और KYC' : 'Documents & KYC'}
          </Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {isHindi ? 'दस्तावेज़ अपलोड करें और स्थिति देखें' : 'Upload documents & track verification'}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[CRIMSON]} tintColor={CRIMSON} />}
        showsVerticalScrollIndicator={false}
      >
        {/* ── KYC summary card ── */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryLabel}>{isHindi ? 'KYC पूर्णता' : 'KYC Completion'}</Text>
              <View style={styles.summaryScoreRow}>
                <Text style={[styles.summaryScore, isComplete && { color: '#16A34A' }]}>{percent}%</Text>
                <View style={[styles.summaryPill, isComplete && styles.summaryPillOk]}>
                  <Ionicons
                    name={isComplete ? 'shield-checkmark' : 'shield-half-outline'}
                    size={ms(11)}
                    color={isComplete ? '#15803D' : CRIMSON}
                  />
                  <Text style={[styles.summaryPillText, isComplete && { color: '#15803D' }]}>
                    {isComplete ? (isHindi ? 'अनुपालित' : 'Compliant') : (isHindi ? 'प्रगति में' : 'In Progress')}
                  </Text>
                </View>
              </View>
              <Text style={styles.summarySub} numberOfLines={2}>
                {isHindi
                  ? `${totalCount} में से ${approvedCount} दस्तावेज़ स्वीकृत`
                  : `${approvedCount} of ${totalCount} documents approved`}
              </Text>
            </View>

            {/* Drawn illustration: ID card + shield */}
            <View style={styles.illoWrap} pointerEvents="none">
              <View style={styles.illoHalo} />
              <View style={styles.illoBubbleA} />
              <View style={styles.illoBubbleB} />
              <View style={styles.illoCard}>
                <View style={styles.illoCardHead}>
                  <View style={styles.illoAvatar}>
                    <Ionicons name="person" size={ms(14)} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1, gap: ms(4) }}>
                    <View style={[styles.illoLine, { width: '90%' }]} />
                    <View style={[styles.illoLine, { width: '60%', opacity: 0.6 }]} />
                  </View>
                </View>
                <View style={[styles.illoLine, { width: '100%', marginTop: ms(8), opacity: 0.45 }]} />
                <View style={[styles.illoLine, { width: '75%', marginTop: ms(4), opacity: 0.45 }]} />
              </View>
              <View style={[styles.illoShield, isComplete && { backgroundColor: '#16A34A' }]}>
                <Ionicons name={isComplete ? 'checkmark' : 'shield-checkmark'} size={ms(15)} color="#FFFFFF" />
              </View>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${percent}%`, backgroundColor: isComplete ? '#16A34A' : CRIMSON },
              ]}
            />
          </View>

          <View style={styles.statRow}>
            {[
              { key: 'approved', value: stateCounts.approved, color: '#16A34A', label: isHindi ? 'स्वीकृत' : 'Approved' },
              { key: 'pending', value: stateCounts.pending, color: '#E59B25', label: isHindi ? 'लंबित' : 'Pending' },
              { key: 'rejected', value: stateCounts.rejected, color: '#EB5757', label: isHindi ? 'अस्वीकृत' : 'Rejected' },
              { key: 'missing', value: stateCounts.missing, color: '#94A3B8', label: isHindi ? 'बाकी' : 'Missing' },
            ].map((st) => (
              <View key={st.key} style={styles.statItem}>
                <View style={[styles.statCircle, { backgroundColor: `${st.color}1F`, borderColor: `${st.color}55` }]}>
                  <Text style={[styles.statValue, { color: st.color }]}>{st.value}</Text>
                </View>
                <Text style={styles.statLabel} numberOfLines={1}>{st.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* ── Segmented tabs ── */}
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'upload' && styles.tabItemActive]}
            onPress={() => setActiveTab('upload')}
            activeOpacity={0.8}
          >
            <Ionicons name="cloud-upload-outline" size={ms(14)} color={activeTab === 'upload' ? '#FFFFFF' : '#4B5563'} />
            <Text style={[styles.tabText, activeTab === 'upload' && styles.tabTextActive]} numberOfLines={1}>
              {hasExistingRecord
                ? (isHindi ? 'दस्तावेज़ अपडेट करें' : 'Update Document')
                : (isHindi ? 'दस्तावेज़ अपलोड करें' : 'Upload Document')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'status' && styles.tabItemActive]}
            onPress={() => setActiveTab('status')}
            activeOpacity={0.8}
          >
            <Ionicons name="documents-outline" size={ms(14)} color={activeTab === 'status' ? '#FFFFFF' : '#4B5563'} />
            <Text style={[styles.tabText, activeTab === 'status' && styles.tabTextActive]} numberOfLines={1}>
              {isHindi ? `मेरे रिकॉर्ड (${approvedCount}/${totalCount})` : `My Records (${approvedCount}/${totalCount})`}
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'upload' ? (
          /* ══════════ TAB 1: UPLOAD / UPDATE DOCUMENT ══════════ */
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>{isHindi ? 'दस्तावेज़ चुनें' : 'Select Document'}</Text>
              <View style={styles.sectionHintRow}>
                <Text style={styles.sectionHint}>{isHindi ? 'स्वाइप करें' : 'Swipe'}</Text>
                <Ionicons name="arrow-forward" size={ms(11)} color="#9CA3AF" />
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.docTypeScroll}>
              {DOCUMENT_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory.key === cat.key;
                const rec = docRecords[cat.key];
                const isApproved = rec?.reject === 2;
                const isPending = rec && rec.reject === 0;

                return (
                  <TouchableOpacity
                    key={cat.key}
                    style={[styles.docTypeCard, { width: chipWidth }, isSelected && styles.docTypeCardActive]}
                    onPress={() => handleSelectCategory(cat)}
                    activeOpacity={0.8}
                  >
                    {isSelected && (
                      <View style={styles.activeCheckBadge}>
                        <Ionicons name="checkmark" size={ms(10)} color="#FFFFFF" />
                      </View>
                    )}
                    {!isSelected && isPending && <View style={[styles.statusDotBadge, { backgroundColor: '#E59B25' }]} />}

                    <View style={[styles.docIconWrap, { backgroundColor: isSelected ? CRIMSON : cat.bgColor }]}>
                      <MaterialCommunityIcons name={docIcon(cat.key)} size={ms(22)} color={isSelected ? '#FFFFFF' : cat.color} />
                    </View>
                    <Text style={[styles.docTypeCardTitle, isSelected && styles.docTypeCardTitleActive]} numberOfLines={2}>
                      {isHindi ? cat.shortTitleHi : cat.shortTitle}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.container}>
              <View style={styles.formCard}>
                <View style={styles.formCardHeader}>
                  <View style={[styles.formCardIconBox, { backgroundColor: selectedCategory.bgColor }]}>
                    <MaterialCommunityIcons name={docIcon(selectedCategory.key)} size={ms(24)} color={selectedCategory.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.formCardTitle}>{isHindi ? selectedCategory.titleHi : selectedCategory.title}</Text>
                    <Text style={styles.formCardDesc}>
                      {isHindi ? selectedCategory.descriptionHi : selectedCategory.description}
                    </Text>
                  </View>
                </View>

                {/* Current submission status from SQL */}
                {hasExistingRecord && (() => {
                  const c =
                    activeRecord.reject === 2 ? '#16A34A' : activeRecord.reject === 1 ? '#EB5757' : '#E59B25';
                  return (
                    <View style={[styles.currentStatusRow, { backgroundColor: `${c}12`, borderColor: `${c}40` }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(6) }}>
                        <Ionicons
                          name={
                            activeRecord.reject === 2
                              ? 'checkmark-circle'
                              : activeRecord.reject === 1
                              ? 'close-circle'
                              : 'time'
                          }
                          size={ms(15)}
                          color={c}
                        />
                        <Text style={[styles.currentStatusText, { color: c }]}>
                          {activeRecord.reject === 2
                            ? (isHindi ? 'HR द्वारा स्वीकृत' : 'Approved by HR')
                            : activeRecord.reject === 1
                            ? (isHindi ? 'HR द्वारा अस्वीकृत' : 'Rejected by HR')
                            : (isHindi ? 'सबमिट किया गया और समीक्षाधीन' : 'Submitted & Under Review')}
                        </Text>
                      </View>
                      {activeRecord.field1 ? (
                        <Text style={styles.currentIdentifierText} numberOfLines={2}>
                          {isHindi ? `सहेजा गया: ${activeRecord.field1}` : `Saved: ${activeRecord.field1}`}
                        </Text>
                      ) : null}
                    </View>
                  );
                })()}

                {selectedCategory.inputLabel ? (
                  <AppTextInput
                    label={isHindi ? (selectedCategory.inputLabelHi || selectedCategory.inputLabel) : selectedCategory.inputLabel}
                    placeholder={
                      isHindi
                        ? (selectedCategory.inputPlaceholderHi || selectedCategory.inputPlaceholder || '')
                        : (selectedCategory.inputPlaceholder || '')
                    }
                    value={identifierInput}
                    onChangeText={setIdentifierInput}
                    maxLength={selectedCategory.inputMaxLength}
                    autoCapitalize={selectedCategory.key === 'Pan_card_upload' ? 'characters' : 'none'}
                    keyboardType={selectedCategory.key === 'adhar_card_upload' ? 'number-pad' : 'default'}
                    iconLeft={selectedCategory.icon as any}
                  />
                ) : null}

                {pickedPhoto || existingImageSource ? (
                  <View style={styles.previewCard}>
                    <Image
                      source={pickedPhoto ? { uri: pickedPhoto.uri } : existingImageSource!}
                      style={styles.imagePreview}
                      resizeMode="cover"
                    />
                    <View style={styles.previewTag}>
                      <Ionicons name={pickedPhoto ? 'image' : 'cloud-done'} size={ms(11)} color="#FFFFFF" />
                      <Text style={styles.previewTagText}>
                        {pickedPhoto ? (isHindi ? 'नई फोटो' : 'New Photo') : (isHindi ? 'फ़ाइल में फोटो मौजूद' : 'Photo on File')}
                      </Text>
                    </View>
                    <View style={styles.previewActionRow}>
                      <TouchableOpacity
                        style={styles.changePhotoBtn}
                        onPress={() => setIsPhotoPickerOpen(true)}
                        activeOpacity={0.75}
                      >
                        <Ionicons name="camera-outline" size={ms(15)} color={CRIMSON} />
                        <Text style={styles.changePhotoText}>
                          {pickedPhoto
                            ? (isHindi ? 'चयनित बदलें' : 'Change Selected')
                            : (isHindi ? 'नई फोटो अपलोड करें' : 'Upload New Photo')}
                        </Text>
                      </TouchableOpacity>

                      {pickedPhoto ? (
                        <TouchableOpacity style={styles.removePhotoBtn} onPress={() => setPickedPhoto(null)} activeOpacity={0.75}>
                          <Ionicons name="trash-outline" size={ms(15)} color="#EF4444" />
                          <Text style={styles.removePhotoText}>{isHindi ? 'रद्द करें' : 'Cancel'}</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.photoDropzone} onPress={() => setIsPhotoPickerOpen(true)} activeOpacity={0.75}>
                    <View style={styles.dropzoneIconCircle}>
                      <Ionicons name="camera" size={ms(24)} color={CRIMSON} />
                    </View>
                    <Text style={styles.dropzoneTitle}>
                      {isHindi ? 'फोटो लेने या फ़ाइल चुनने के लिए टैप करें' : 'Tap to photograph or select file'}
                    </Text>
                    <Text style={styles.dropzoneSubtitle}>
                      {isHindi ? 'कैमरा फोटो, JPG, PNG और PDF समर्थित' : 'Supports Camera Photo, JPG, PNG & PDF'}
                    </Text>
                  </TouchableOpacity>
                )}

                <AppButton
                  title={
                    isSubmitting
                      ? (isHindi ? 'अपडेट सहेजे जा रहे हैं...' : 'Saving Updates...')
                      : hasExistingRecord
                      ? (isHindi ? `${selectedCategory.shortTitleHi} अपडेट करें` : `Update ${selectedCategory.shortTitle}`)
                      : (isHindi ? `${selectedCategory.shortTitleHi} सबमिट करें` : `Submit ${selectedCategory.shortTitle}`)
                  }
                  onPress={handleSubmit}
                  iconLeft={isSubmitting ? undefined : 'check'}
                  disabled={isSubmitting}
                  style={styles.submitBtn}
                  customColor={CRIMSON}
                />
              </View>
            </View>
          </>
        ) : (
          /* ══════════ TAB 2: MY RECORDS ══════════ */
          <View style={styles.container}>
            {loading && !refreshing && (
              <View style={{ paddingVertical: ms(20), alignItems: 'center' }}>
                <ActivityIndicator size="small" color={CRIMSON} />
                <Text style={{ marginTop: ms(8), fontSize: ms(12), color: '#6B7280' }}>
                  {isHindi ? 'रिकॉर्ड लोड हो रहे हैं...' : 'Loading records...'}
                </Text>
              </View>
            )}

            {DOCUMENT_CATEGORIES.map((doc) => {
              const rec = docRecords[doc.key];
              const { isUploaded, isRejected, isPending, isApproved } = getDocState(rec);

              const statusLabel = isApproved
                ? (isHindi ? 'स्वीकृत' : 'Approved')
                : isRejected
                ? (isHindi ? 'अस्वीकृत' : 'Rejected')
                : isUploaded
                ? (isHindi ? 'समीक्षा लंबित' : 'Pending Review')
                : (isHindi ? 'अपलोड नहीं हुआ' : 'Not Uploaded');

              const accentColor = isApproved ? '#16A34A' : isRejected ? '#EB5757' : isUploaded ? '#E59B25' : '#94A3B8';
              const statusIcon = isApproved ? 'checkmark-circle' : isRejected ? 'close-circle' : isUploaded ? 'time' : 'ellipse-outline';

              const remarksText = isApproved
                ? rec?.comments || rec?.kyc_status || (isHindi ? 'दस्तावेज़ एंटरप्राइज़ पोर्टल पर सत्यापित और स्वीकृत है।' : 'Document verified & approved on enterprise portal.')
                : isRejected
                ? rec?.comments || (isHindi ? 'अस्वीकृत। कृपया स्पष्ट फोटो पुनः अपलोड करें।' : 'Rejected. Please re-upload clear photo.')
                : isUploaded
                ? rec?.comments || (isHindi ? 'अपलोड हो गया। प्रशासनिक समीक्षा प्रगति पर है।' : 'Uploaded. Administrative review in progress.')
                : (isHindi ? 'दस्तावेज़ अभी तक सबमिट नहीं किया गया है।' : 'Document not yet submitted.');

              let docIdentifier = isHindi ? 'अपलोड लंबित' : 'Pending upload';
              if (rec?.field1) {
                docIdentifier = rec.field1;
              } else if (rec?.document_type) {
                docIdentifier = isHindi ? `${rec.document_type} (सत्यापित)` : `${rec.document_type} (Verified)`;
              } else if (rec?.file_name) {
                docIdentifier = isHindi ? `फ़ाइल: ${rec.file_name}` : `File: ${rec.file_name}`;
              } else if (rec?.file_url || rec?.image_path) {
                docIdentifier = isHindi ? 'दस्तावेज़ फोटो रिकॉर्ड में' : 'Document Photo on Record';
              }

              const docPath = rec?.file_url || rec?.image_path;
              const docImgSource = docPath ? apiClient.getImageSource(docPath) : null;
              const isPdf = !!docPath && docPath.toLowerCase().endsWith('.pdf');
              const actionColor = isRejected ? '#EF4444' : isApproved ? '#0D9488' : isPending ? '#D97706' : CRIMSON;

              return (
                <View key={doc.key} style={styles.docStatusCard}>
                  <View style={[styles.docAccent, { backgroundColor: accentColor }]} />
                  <View style={styles.cardTopRow}>
                    <View style={[styles.docIconBox, { backgroundColor: doc.bgColor }]}>
                      <MaterialCommunityIcons name={docIcon(doc.key)} size={ms(21)} color={doc.color} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.docCardTitle} numberOfLines={1}>{isHindi ? doc.titleHi : doc.title}</Text>
                      <Text style={styles.docCardIdentifier} numberOfLines={1}>{docIdentifier}</Text>
                    </View>
                    <View style={[styles.statusChip, { backgroundColor: `${accentColor}18`, borderColor: `${accentColor}45` }]}>
                      <Ionicons name={statusIcon} size={ms(11)} color={accentColor} />
                      <Text style={[styles.statusChipText, { color: accentColor }]} numberOfLines={1}>{statusLabel}</Text>
                    </View>
                  </View>

                  {docImgSource && !isPdf ? (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() =>
                        setPreviewDoc({
                          url: docPath,
                          title: isHindi ? doc.titleHi : doc.title,
                          subtitle: docIdentifier,
                        })
                      }
                      style={styles.docThumbContainer}
                    >
                      <View style={styles.docThumbImgWrap}>
                        <Image source={docImgSource} style={styles.docThumbImg} resizeMode="cover" />
                        <View style={styles.docZoomPill}>
                          <Ionicons name="expand" size={ms(10)} color="#FFFFFF" />
                          <Text style={styles.docZoomText}>{isHindi ? 'पूरी फोटो देखें' : 'View Full Photo'}</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ) : isPdf ? (
                    <View style={styles.pdfRow}>
                      <View style={styles.pdfIcon}>
                        <Ionicons name="document-text" size={ms(18)} color="#EF4444" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pdfTitle}>{isHindi ? 'PDF दस्तावेज़ संलग्न' : 'PDF Document Attached'}</Text>
                        <Text style={styles.pdfSub} numberOfLines={1}>{docIdentifier}</Text>
                      </View>
                    </View>
                  ) : null}

                  <View style={[styles.remarksBox, { backgroundColor: `${accentColor}0F` }]}>
                    <View style={styles.remarksHead}>
                      <Text style={[styles.remarksLabel, { color: accentColor }]}>
                        {isApproved
                          ? (isHindi ? 'HR सत्यापन' : 'HR Verification')
                          : isRejected
                          ? (isHindi ? 'अस्वीकृति कारण' : 'Rejection Reason')
                          : (isHindi ? 'स्थिति' : 'Status')}
                      </Text>
                      {rec?.uploaded_at || rec?.cur_date ? (
                        <View style={styles.dateRow}>
                          <Ionicons name="calendar-outline" size={ms(10)} color="#6B7280" />
                          <Text style={styles.dateText}>
                            {rec.uploaded_at ? new Date(rec.uploaded_at).toLocaleDateString('en-IN') : rec.cur_date}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.remarksText}>{remarksText}</Text>
                  </View>

                  <View style={styles.quickActionRow}>
                    {docImgSource && !isPdf ? (
                      <TouchableOpacity
                        style={[styles.quickUploadBtn, styles.quickViewBtn]}
                        onPress={() =>
                          setPreviewDoc({
                            url: docPath,
                            title: isHindi ? doc.titleHi : doc.title,
                            subtitle: docIdentifier,
                          })
                        }
                        activeOpacity={0.75}
                      >
                        <Ionicons name="eye-outline" size={ms(13)} color="#4B5563" />
                        <Text style={[styles.quickUploadText, { color: '#4B5563' }]}>{isHindi ? 'फोटो देखें' : 'View Photo'}</Text>
                      </TouchableOpacity>
                    ) : null}

                    <TouchableOpacity
                      style={[styles.quickUploadBtn, { borderColor: actionColor, backgroundColor: `${actionColor}10` }]}
                      onPress={() => {
                        setSelectedCategory(doc);
                        setActiveTab('upload');
                      }}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="camera-outline" size={ms(13)} color={actionColor} />
                      <Text style={[styles.quickUploadText, { color: actionColor }]}>
                        {isRejected
                          ? (isHindi ? 'अभी पुनः अपलोड करें' : 'Re-Upload Now')
                          : isApproved
                          ? (isHindi ? 'अपडेट / पुनः अपलोड' : 'Update / Re-Upload')
                          : isPending
                          ? (isHindi ? 'फोटो बदलें' : 'Change Photo')
                          : (isHindi ? 'अभी अपलोड करें' : 'Upload Now')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* ── Document Fullscreen Zoom Modal ── */}
      <Modal
        visible={!!previewDoc}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <View style={styles.zoomModalOverlay}>
          <View style={styles.zoomModalContent}>
            <View style={styles.zoomModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.zoomModalTitle}>{previewDoc?.title}</Text>
                {previewDoc?.subtitle ? (
                  <Text style={styles.zoomModalSubtitle}>{previewDoc.subtitle}</Text>
                ) : null}
              </View>
              <TouchableOpacity
                style={styles.zoomCloseBtn}
                onPress={() => setPreviewDoc(null)}
                activeOpacity={0.7}
              >
                <AppIcon name="close" size={18} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {previewDoc?.url ? (
              <Image
                source={apiClient.getImageSource(previewDoc.url)!}
                style={styles.zoomLargeImage}
                resizeMode="contain"
              />
            ) : null}

            <View style={styles.zoomModalFooter}>
              <AppButton
                title={isHindi ? 'प्रीव्यू बंद करें' : 'Close Preview'}
                variant="outline"
                onPress={() => setPreviewDoc(null)}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Custom Camera / Gallery Modal ── */}
      <CustomAlertModal
        visible={isPhotoPickerOpen}
        title={
          isHindi
            ? `${selectedCategory.shortTitleHi} अपलोड करें`
            : `Upload ${selectedCategory.shortTitle}`
        }
        message={
          isHindi
            ? 'अपने कैमरे से फोटो लें या गैलरी से कोई मौजूदा दस्तावेज़ चुनें।'
            : 'Take a photo with your camera or select an existing document from your gallery.'
        }
        type="choose"
        onClose={() => setIsPhotoPickerOpen(false)}
        buttons={[
          {
            text: isHindi ? 'कैमरा' : 'Camera',
            icon: 'camera',
            onPress: openCameraPicker,
          },
          {
            text: isHindi ? 'गैलरी' : 'Gallery',
            icon: 'document',
            onPress: openGalleryPicker,
          },
          {
            text: isHindi ? 'रद्द करें' : 'Cancel',
            style: 'cancel',
            onPress: () => setIsPhotoPickerOpen(false),
          },
        ]}
      />
    </SafeAreaView>
  );
};
