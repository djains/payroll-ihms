import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Image } from 'react-native';
import { styles } from './PoliceVerificationScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  AppButton,
  AppTextInput,
  StatusBadge,
  AppIcon,
  CustomAlertModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useTenantStore } from '../../../store/tenantStore';
import { useAuthStore } from '../../../store/authStore';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { staffApi } from '../../../api';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useTranslation } from '../../../i18n';

export const PoliceVerificationScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const [tokenNumber, setTokenNumber] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [docPhoto, setDocPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [isPhotoPickerOpen, setIsPhotoPickerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentRecord, setCurrentRecord] = useState<any>(null);

  const { currentCompany } = useTenantStore();
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();

  useEffect(() => {
    fetchExistingStatus();
  }, []);

  const fetchExistingStatus = async () => {
    try {
      const empCode = currentUser?.empCode || currentUser?.username || '';
      const res = await staffApi.getDocumentsStatus(empCode);
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : res.data.results || [];
        const pol = list.find((item: any) => item.image_name === 'police_verification_form');
        if (pol) {
          setCurrentRecord(pol);
          if (pol.field1) setTokenNumber(pol.field1);
          if (pol.field2) setValidUntil(pol.field2);
        }
      }
    } catch (e) {
      // ignore
    }
  };

  const openCameraPicker = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchCamera(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6, saveToPhotos: false },
        (response) => {
          if (response.assets && response.assets.length > 0) {
            const asset = response.assets[0];
            setDocPhoto({
              uri: asset.uri || '',
              name: asset.fileName || `police_doc_${Date.now()}.jpg`,
              type: asset.type || 'image/jpeg',
            });
            showToast({
              type: 'success',
              title: isHindi ? 'फोटो कैप्चर हुई' : 'Photo Captured',
              message: isHindi ? 'क्लीयरेंस प्रमाणपत्र संलग्न हो गया।' : 'Clearance certificate attached.',
            });
          }
        }
      );
    }, 250);
  };

  const openGalleryPicker = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchImageLibrary(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6 },
        (response) => {
          if (response.assets && response.assets.length > 0) {
          const asset = response.assets[0];
          setDocPhoto({
            uri: asset.uri || '',
            name: asset.fileName || `police_doc_${Date.now()}.jpg`,
            type: asset.type || 'image/jpeg',
          });
          showToast({
            type: 'success',
            title: isHindi ? 'फोटो चुनी गई' : 'Photo Selected',
            message: isHindi ? 'क्लीयरेंस प्रमाणपत्र संलग्न हो गया।' : 'Clearance certificate attached.',
          });
        }
      });
    }, 250);
  };

  const handleSubmit = async () => {
    if (!tokenNumber.trim()) {
      showToast({
        type: 'warning',
        title: isHindi ? 'विवरण अधूरा है' : 'Missing Details',
        message: isHindi ? 'कृपया पुलिस प्रमाणपत्र या टोकन नंबर दर्ज करें।' : 'Please enter the police certificate or token number.',
      });
      return;
    }

    if (!docPhoto) {
      showToast({
        type: 'warning',
        title: isHindi ? 'दस्तावेज़ आवश्यक' : 'Document Required',
        message: isHindi
          ? 'कृपया पुलिस सत्यापन प्रमाणपत्र की फोटो लें या चुनें।'
          : 'Please photograph or select the police verification certificate.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const empCode = currentUser?.empCode || currentUser?.username || '';
      const empName = currentUser?.name || 'Staff User';

      const formData = new FormData();
      formData.append('emp_code', empCode);
      formData.append('emp_name', empName);
      formData.append('image_name', 'police_verification_form');
      formData.append('field1', tokenNumber.trim());
      formData.append('field2', validUntil.trim());
      formData.append('file', {
        uri: docPhoto.uri,
        name: docPhoto.name,
        type: docPhoto.type,
      } as any);

      const res = await staffApi.uploadDocument(formData);

      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'दस्तावेज़ सबमिट किया गया' : 'Document Submitted',
          message: isHindi
            ? 'पुलिस क्लीयरेंस प्रमाणपत्र सत्यापन के लिए सबमिट कर दिया गया है।'
            : 'Police clearance certificate submitted for verification.',
        });
        goBack();
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'अपलोड विफल' : 'Upload Failed',
          message: res.error || (isHindi ? 'प्रमाणपत्र सबमिट करने में विफल। कृपया पुनः प्रयास करें।' : 'Failed to submit certificate. Please try again.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'अपलोड त्रुटि' : 'Upload Error',
        message: e?.message || (isHindi ? 'अपलोड करते समय नेटवर्क त्रुटि।' : 'Network error while uploading.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const brandColor = currentCompany?.brandColor || colors.primary;

  const statusVal = currentRecord
    ? currentRecord.reject === 2
      ? 'approved'
      : currentRecord.reject === 1
      ? 'rejected'
      : 'pending'
    : 'pending';

  const statusLabel = currentRecord
    ? currentRecord.reject === 2
      ? (isHindi ? 'सत्यापित सक्रिय' : 'Verified Active')
      : currentRecord.reject === 1
      ? (isHindi ? 'अस्वीकृत' : 'Rejected')
      : (isHindi ? 'समीक्षाधीन' : 'Under Review')
    : (isHindi ? 'अपलोड नहीं हुआ' : 'Not Uploaded');

  return (
    <AppScreenContainer scrollable contentContainerStyle={styles.container}>
      <AppHeader
        title={isHindi ? 'पुलिस क्लीयरेंस सत्यापन' : 'Police Clearance Verification'}
        onBack={goBack}
      />

      <View style={styles.card}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>{isHindi ? 'वर्तमान स्थिति' : 'Current Status'}</Text>
          <StatusBadge status={statusVal} label={statusLabel} />
        </View>

        {currentRecord?.comments ? (
          <View style={{ marginBottom: 12, padding: 8, backgroundColor: colors.surfaceVariant, borderRadius: 8 }}>
            <Text style={{ fontSize: 12, color: colors.textSecondary }}>
              {isHindi ? `नोट: ${currentRecord.comments}` : `Note: ${currentRecord.comments}`}
            </Text>
          </View>
        ) : null}

        <AppTextInput
          label={isHindi ? 'पुलिस प्रमाणपत्र / टोकन नंबर' : 'Police Certificate / Token Number'}
          placeholder={isHindi ? 'जैसे POL-MH-2026-88412' : 'e.g. POL-MH-2026-88412'}
          value={tokenNumber}
          onChangeText={setTokenNumber}
          iconLeft="shield"
        />

        <AppTextInput
          label={isHindi ? 'समाप्ति तिथि तक मान्य (वैकल्पिक)' : 'Valid Until Expiry Date (Optional)'}
          placeholder="DD/MM/YYYY"
          value={validUntil}
          onChangeText={setValidUntil}
          iconLeft="calendar"
        />

        <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginTop: 8 }}>
          {isHindi ? 'क्लीयरेंस प्रमाणपत्र फोटो' : 'Clearance Certificate Photo'}
        </Text>

        {docPhoto ? (
          <View style={styles.imagePreviewContainer}>
            <Image source={{ uri: docPhoto.uri }} style={styles.cardPreview} resizeMode="cover" />
            <View style={styles.imageActionOverlay}>
              <TouchableOpacity
                onPress={() => setIsPhotoPickerOpen(true)}
                style={styles.changeImageBtn}
                activeOpacity={0.8}
              >
                <AppIcon name="camera" size={14} color="#FFFFFF" />
                <Text style={styles.changeImageText}>{isHindi ? 'बदलें' : 'Change'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setDocPhoto(null)}
                style={styles.removeImageBtn}
                activeOpacity={0.8}
              >
                <AppIcon name="x" size={14} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            onPress={() => setIsPhotoPickerOpen(true)}
            style={styles.uploadBox}
            activeOpacity={0.7}
          >
            <AppIcon name="camera" size={32} color={brandColor} />
            <Text style={styles.uploadText}>
              {isHindi ? 'पुलिस क्लीयरेंस प्रमाणपत्र की फोटो लें' : 'Photograph police clearance certificate'}
            </Text>
          </TouchableOpacity>
        )}

        <AppButton
          title={
            isSubmitting
              ? (isHindi ? 'सबमिट हो रहा है...' : 'Submitting...')
              : (isHindi ? 'क्लीयरेंस प्रमाणपत्र सबमिट करें' : 'Submit Clearance Certificate')
          }
          onPress={handleSubmit}
          iconLeft={isSubmitting ? undefined : 'check'}
          disabled={isSubmitting}
          style={styles.submitBtn}
          customColor={brandColor}
        />
      </View>

      {/* Camera / Gallery Selection Modal */}
      <CustomAlertModal
        visible={isPhotoPickerOpen}
        title={isHindi ? 'प्रमाणपत्र फोटो अपलोड करें' : 'Upload Certificate Photo'}
        message={
          isHindi
            ? 'चुनें कि आप अपने पुलिस प्रमाणपत्र की फोटो कैसे लेना या संलग्न करना चाहते हैं।'
            : 'Choose how you would like to photograph or attach your police certificate.'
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
    </AppScreenContainer>
  );
};
