import { StyleSheet, Platform } from 'react-native';
import { spacing, borderRadius, shadows } from '../../theme/spacing';
import { ms } from '../../theme/responsive';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF8F2',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  innerWrapper: {
    width: '100%',
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  header: {
    alignItems: 'center',
    marginTop: spacing.xxl,
    paddingHorizontal: spacing.sm,
  },
  title: {
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'serif',
    }),
    fontSize: ms(26),
    fontWeight: '800',
    color: '#111827',
    textAlign: 'center',
  },
  grid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: ms(16),
    marginVertical: spacing.lg,
  },
  card: {
    width: '47%',
    aspectRatio: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: '#EAE5D9',
    padding: ms(18),
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  footer: {
    height: spacing.lg,
  },
});
