import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  StatusBar,
  Platform,
  ImageSourcePropType,
} from 'react-native';
import { styles } from './CompanySelectScreen.styles';
import { useResponsive } from '../../theme/responsive';
import { useTranslation } from '../../i18n';

export interface CompanyOption {
  id: string;
  name: string;
  subtitle: string;
  logo?: ImageSourcePropType;
  accentColor: string;
}

export const COMPANY_OPTIONS: CompanyOption[] = [
  {
    id: 'coreal',
    name: 'COREAL',
    subtitle: 'Workforce & Facility',
    logo: require('../../assests/coreal_logo.png'),
    accentColor: '#1E40AF',
  },
  {
    id: 'turag',
    name: 'TURAG',
    subtitle: 'Security & Operations',
    logo: require('../../assests/turag_logo.png'),
    accentColor: '#B45309',
  },
  {
    id: 'iss',
    name: 'ISS',
    subtitle: 'Integrated Services',
    logo: require('../../assests/iss_logo.png'),
    accentColor: '#047857',
  },
  {
    id: 'ng_global',
    name: 'NG GLOBAL',
    subtitle: 'Enterprise Platform',
    logo: require('../../assests/ng_global_logo.png'),
    accentColor: '#111827',
  },
];

interface CompanySelectScreenProps {
  onSelectCompany: (company: CompanyOption) => void;
}

export const CompanySelectScreen: React.FC<CompanySelectScreenProps> = ({
  onSelectCompany,
}) => {
  const { isTablet, maxContentWidth } = useResponsive();
  const { isHindi } = useTranslation();

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="dark-content"
        {...(Platform.OS === 'android' ? ({ backgroundColor: '#FAF8F2' } as any) : {})}
      />

      <View style={[styles.innerWrapper, isTablet && { maxWidth: maxContentWidth }]}>
        <View style={styles.header}>
          <Text style={styles.title}>{isHindi ? 'अपनी कंपनी चुनें' : 'Select Your Company'}</Text>
        </View>

        <View style={styles.grid}>
          {COMPANY_OPTIONS.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.card}
              activeOpacity={0.82}
              onPress={() => onSelectCompany(item)}
              accessibilityRole="button"
              accessibilityLabel={isHindi ? `${item.name} चुनें` : `Select ${item.name}`}
            >
              {item.logo ? (
                <Image
                  source={item.logo}
                  style={styles.logoImage}
                  resizeMode="contain"
                />
              ) : null}
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.footer} />
      </View>
    </View>
  );
};
