import React from 'react';
import { View, Text } from 'react-native';
import { styles } from './ImpersonateUserScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  AppButton,
} from '../../../components/common';
import { useAuthStore } from '../../../store/authStore';
import { useNavigation } from '../../../navigation/navigationContext';
import { useTranslation } from '../../../i18n';

export const ImpersonateUserScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();

  return (
    <AppScreenContainer scrollable contentContainerStyle={styles.container}>
      <AppHeader
        title={isHindi ? 'सक्रिय लाइव सत्र' : 'Active Live Session'}
        subtitle={isHindi ? 'MySQL बैकएंड से जुड़ा हुआ' : 'Connected to MySQL Backend'}
        onBack={goBack}
        transparent
      />

      <View style={styles.card}>
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>
            {isHindi
              ? 'आप सीधे MySQL डेटाबेस `ihms_18_02_2026` से प्रमाणित हैं। लाइव API मोड में मॉक सिमुलेशन अक्षम है।'
              : 'You are authenticated directly against MySQL database `ihms_18_02_2026`. Mock simulation is disabled in live API mode.'}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>
          {isHindi ? 'वर्तमान प्रमाणित पहचान' : 'Current Authenticated Identity'}
        </Text>
        <Text style={styles.sectionSubtitle}>
          {isHindi ? 'यूज़र आईडी' : 'User ID'}: {currentUser?.username || '—'}
        </Text>
        <Text style={styles.sectionSubtitle}>
          {isHindi ? 'भूमिका' : 'Role'}: {currentUser?.role || '—'}
        </Text>
        <Text style={styles.sectionSubtitle}>
          {isHindi ? 'कंपनी' : 'Company'}: {currentUser?.companyId || (isHindi ? 'ग्लोबल' : 'Global')}
        </Text>

        <AppButton
          title={isHindi ? 'कंसोल पर लौटें' : 'Return to Console'}
          onPress={goBack}
          style={{ marginTop: 20 }}
        />
      </View>
    </AppScreenContainer>
  );
};
