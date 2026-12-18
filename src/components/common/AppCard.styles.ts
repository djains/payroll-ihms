import { StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { spacing, shadows } from '../../theme/spacing';
import { ms } from '../../theme/responsive';

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.cardBackground,
    borderRadius: ms(18),
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: ms(1),
    borderColor: 'rgba(198,40,40,0.14)',
    shadowColor: '#7F1D1D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
  },
  flat: {
    elevation: 0,
    shadowOpacity: 0,
    borderWidth: ms(1),
    borderColor: colors.border,
  },
  outlined: {
    elevation: 0,
    shadowOpacity: 0,
    borderWidth: ms(1.5),
    borderColor: colors.border,
  },
  elevated: {
    ...shadows.md,
  },
});
