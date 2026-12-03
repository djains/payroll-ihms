import { StyleSheet } from 'react-native';
import { spacing, borderRadius, shadows } from '../../theme/spacing';
import { typography, fontSizes } from '../../theme/typography';
import { ms } from '../../theme/responsive';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF8F2', // Warm Ivory Cream
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  topSpacer: {
    height: ms(20),
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },

  // Pure CSS-Style Orbital Animation Stage
  orbitalStage: {
    width: ms(150),
    height: ms(150),
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerRing: {
    position: 'absolute',
    width: ms(142),
    height: ms(142),
    borderRadius: ms(71),
    borderWidth: 1.5,
    borderColor: '#E5DEC9',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  orbitDotTop: {
    width: ms(8),
    height: ms(8),
    borderRadius: ms(4),
    backgroundColor: '#111827',
    marginTop: -ms(4.5),
  },
  orbitDotBottom: {
    width: ms(6),
    height: ms(6),
    borderRadius: ms(3),
    backgroundColor: '#D97706',
    marginBottom: -ms(3.5),
  },
  innerRing: {
    position: 'absolute',
    width: ms(108),
    height: ms(108),
    borderRadius: ms(54),
    borderWidth: 2,
    borderTopColor: '#111827',
    borderRightColor: 'transparent',
    borderBottomColor: '#D97706',
    borderLeftColor: 'transparent',
  },
  pulseHalo: {
    position: 'absolute',
    width: ms(84),
    height: ms(84),
    borderRadius: ms(42),
    backgroundColor: '#FDF1C8',
  },
  coreBox: {
    width: ms(66),
    height: ms(66),
    borderRadius: ms(22),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EFE3B8',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(5),
    height: ms(28),
  },
  waveBar: {
    width: ms(4),
    height: ms(24),
    borderRadius: ms(2),
    backgroundColor: '#111827',
  },

  // Bottom Loading Indicator
  footer: {
    width: '100%',
    alignItems: 'center',
  },
  progressBarTrack: {
    width: '70%',
    height: ms(3),
    backgroundColor: '#EAE5D9',
    borderRadius: borderRadius.full,
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#111827',
    borderRadius: borderRadius.full,
  },
  statusMessage: {
    ...typography.caption,
    color: '#6B7280',
    fontSize: fontSizes.xs,
    fontWeight: '500',
    marginBottom: ms(2),
  },
  versionText: {
    ...typography.caption,
    fontSize: fontSizes.xxs,
    color: '#9CA3AF',
    marginTop: ms(2),
  },
});
