/**
 * Global brand theme (dashboard crimson look).
 *
 * Every themed screen, modal, toast and header reads its colours, heading font
 * and card shadow from here, so the look stays consistent across the app and a
 * colour change is made in one place only. Sizes stay responsive via `ms()`.
 */
import { Platform } from 'react-native';
import { defaultColors } from './colors';
import { ms } from './responsive';

export const brand = {
  // Core
  crimson: defaultColors.primary, // #C62828
  crimsonDark: defaultColors.primaryDark, // #991B1B
  softPink: defaultColors.primaryLight, // #FCE8E8
  softPinkBg: '#FFF7F7',
  pinkBorder: '#F2C6C6',
  cardBorder: 'rgba(198,40,40,0.16)',
  shadowTint: '#7F1D1D',

  // Surfaces
  pageBg: defaultColors.background, // #F4F6F9 (dashboard middle background)
  card: '#FFFFFF',
  mutedBg: '#F6F7F9',
  divider: '#F3F4F6',
  neutralBorder: '#ECEEF2',

  // Text
  textDark: '#111827',
  textBody: '#4B5563',
  textGrey: '#6B7280',
  textMuted: '#9CA3AF',

  // Status
  success: '#16A34A',
  successSoft: '#DCFCE7',
  warning: '#E59B25',
  warningSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  neutral: '#94A3B8',
} as const;

/** Heading font used by the dashboard titles */
export const HEADING_FONT = Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' });

/** Soft crimson-tinted card shadow */
export const brandCardShadow = {
  shadowColor: brand.shadowTint,
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.08,
  shadowRadius: 12,
  elevation: 3,
};

/** Round white header button with pink border (back / refresh / actions) */
export const brandRoundButton = () => ({
  width: ms(36),
  height: ms(36),
  borderRadius: ms(18),
  backgroundColor: '#FFFFFF',
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  borderWidth: 1,
  borderColor: brand.pinkBorder,
});
