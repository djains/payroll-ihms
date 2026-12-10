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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const insets = useSafeAreaInsets();
  const { isTablet, maxContentWidth } = useResponsive();
  const { isHindi } = useTranslation();

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 16),
          paddingBottom: Math.max(insets.bottom, 16) + 8,
        },
      ]}
    >
      <StatusBar
        barStyle="dark-content"
        {...(Platform.OS === 'android' ? ({ backgroundColor: '#F4F6F9' } as any) : {})}
      />

      {/* Subtle diagonal geometric stripes */}
      <View style={styles.stripe1} pointerEvents="none" />
      <View style={styles.stripe2} pointerEvents="none" />

      <View style={[styles.innerWrapper, isTablet && { maxWidth: maxContentWidth }]}>
        <View style={styles.header}>
          <Text style={styles.title}>
            {isHindi ? 'अपना संगठन चुनें' : 'Select Your Organization'}
          </Text>
          <Text style={styles.subtitle}>
            {isHindi ? 'आगे बढ़ने के लिए अपनी कंपनी चुनें' : 'Choose your workspace to continue'}
          </Text>
        </View>

        <View style={styles.grid}>
          {COMPANY_OPTIONS.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.circleItem}
              activeOpacity={0.82}
              onPress={() => onSelectCompany(item)}
              accessibilityRole="button"
              accessibilityLabel={isHindi ? `${item.name} चुनें` : `Select ${item.name}`}
            >
              {item.logo ? (
                <Image
                  source={item.logo}
                  style={[
                    styles.logoImage,
                    item.id === 'coreal' && { transform: [{ scale: 1.85 }, { translateY: 4 }] },
                  ]}
                  resizeMode="contain"
                />
              ) : null}
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Powered by NG Global</Text>
        </View>
      </View>
    </View>
  );
};
