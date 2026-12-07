import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { styles } from './FireExtinguisherScreen.styles';
import { AppScreenContainer, AppHeader, AppButton, AppTextInput, AppIcon } from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useTenantStore } from '../../../store/tenantStore';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { useTranslation } from '../../../i18n';

interface ExtinguisherType {
  id: string;
  label: string;
  labelHi: string;
}

const EXTINGUISHER_TYPES: ExtinguisherType[] = [
  { id: 'ABC_DRY_POWDER', label: 'ABC Dry Powder', labelHi: 'ABC ड्राई पाउडर' },
  { id: 'CO2_CARBON_DIOXIDE', label: 'CO2 (Carbon Dioxide)', labelHi: 'CO2 (कार्बन डाइऑक्साइड)' },
  { id: 'WATER_TYPE', label: 'Water Type', labelHi: 'वॉटर टाइप (पानी)' },
  { id: 'FOAM_TYPE', label: 'Mechanical Foam', labelHi: 'मैकेनिकल फोम' },
];

export const FireExtinguisherScreen: React.FC = () => {
  const [selectedType, setSelectedType] = useState('ABC_DRY_POWDER');
  const [pressureGaugeStatus, setPressureGaugeStatus] = useState('');
  const [cylinderNumber, setCylinderNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [hasPhoto, setHasPhoto] = useState(false);

  const { currentCompany } = useTenantStore();
  const { goBack } = useNavigation();
  const { isHindi } = useTranslation();

  const handleCapturePhoto = () => {
    setHasPhoto(true);
    showToast({
      type: 'info',
      title: isHindi ? 'गेज फोटो स्टैम्प की गई' : 'Gauge Photo Stamped',
      message: isHindi ? 'प्रेशर गेज और टैग वैधता फोटो संलग्न की गई।' : 'Pressure gauge & tag validity photo attached.',
    });
  };

  const handleSubmitAudit = () => {
    showToast({
      type: 'success',
      title: isHindi ? 'अग्निशामक दर्ज किया गया' : 'Extinguisher Logged',
      message: isHindi
        ? `${cylinderNumber} निरीक्षण रिपोर्ट सबमिट की गई।`
        : `${cylinderNumber} inspection report submitted.`,
    });
    goBack();
  };

  const brandColor = currentCompany?.brandColor || colors.primary;

  return (
    <AppScreenContainer scrollable contentContainerStyle={styles.container}>
      <AppHeader
        title={isHindi ? 'अग्निशामक ऑडिट' : 'Fire Extinguisher Audit'}
        subtitle={isHindi ? 'प्रेशर गेज एवं टैग निरीक्षण (SO)' : 'Pressure Gauge & Tag Inspection (SO)'}
        onBack={goBack}
      />

      <View style={styles.card}>
        <Text style={{ ...styles.typeText, marginBottom: 8 }}>
          {isHindi ? 'अग्निशामक प्रकार' : 'Extinguisher Type'}
        </Text>
        <View style={styles.typeRow}>
          {EXTINGUISHER_TYPES.map((t) => {
            const isSelected = selectedType === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => setSelectedType(t.id)}
                style={[styles.typeBtn, isSelected && { backgroundColor: brandColor, borderColor: brandColor }]}
                activeOpacity={0.7}
              >
                <Text style={[styles.typeText, isSelected && styles.typeTextActive]}>
                  {isHindi ? t.labelHi : t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <AppTextInput
          label={isHindi ? 'सिलेंडर सीरियल / टैग नंबर' : 'Cylinder Serial / Tag Number'}
          value={cylinderNumber}
          onChangeText={setCylinderNumber}
          iconLeft="shield"
        />

        <AppTextInput
          label={isHindi ? 'प्रेशर गेज रीडिंग' : 'Pressure Gauge Reading'}
          value={pressureGaugeStatus}
          onChangeText={setPressureGaugeStatus}
          iconLeft="audit"
        />

        <AppTextInput
          label={isHindi ? 'समाप्ति तिथि तक वैध' : 'Valid Until Expiry Date'}
          value={expiryDate}
          onChangeText={setExpiryDate}
          iconLeft="calendar"
        />

        {/* Photo evidence slot */}
        <TouchableOpacity
          onPress={handleCapturePhoto}
          style={[styles.photoBox, hasPhoto && { backgroundColor: colors.successLight }]}
          activeOpacity={0.7}
        >
          <AppIcon name="camera" size={24} color={hasPhoto ? colors.success : brandColor} />
          <Text style={[styles.photoBoxText, hasPhoto && { color: colors.success, fontWeight: '700' }]}>
            {hasPhoto
              ? (isHindi ? 'फोटो प्रमाण स्टैम्प किया गया ✓' : 'Photo Evidence Stamped ✓')
              : (isHindi ? 'प्रेशर गेज और टैग की फोटो लेने के लिए टैप करें' : 'Tap to photograph pressure gauge & tag')}
          </Text>
        </TouchableOpacity>

        <AppButton
          title={isHindi ? 'अग्निशामक निरीक्षण सबमिट करें' : 'Submit Extinguisher Inspection'}
          onPress={handleSubmitAudit}
          iconLeft="check"
          style={styles.submitBtn}
          customColor={brandColor}
        />
      </View>
    </AppScreenContainer>
  );
};
