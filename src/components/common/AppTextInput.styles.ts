import { StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';
import { typography, fontSizes } from '../../theme/typography';
import { ms } from '../../theme/responsive';

export const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginBottom: spacing.md,
  },
  label: {
    ...typography.caption,
    color: '#374151',
    fontWeight: '700',
    fontSize: fontSizes.xs,
    marginBottom: ms(6),
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: ms(12),
    paddingHorizontal: ms(14),
    height: ms(50),
  },
  inputFocused: {
    borderColor: '#C62828',
    backgroundColor: '#FFFFFF',
  },
  inputError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  inputDisabled: {
    backgroundColor: '#F8FAFC',
    opacity: 1,
  },
  input: {
    flex: 1,
    color: '#111827',
    fontSize: ms(14),
    paddingVertical: 0,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  iconLeft: {
    marginRight: spacing.sm,
  },
  iconRightButton: {
    padding: spacing.xs,
    marginLeft: spacing.xs,
  },
  errorText: {
    ...typography.caption,
    color: '#EF4444',
    marginTop: ms(4),
  },
  helperText: {
    ...typography.caption,
    color: '#9CA3AF',
    marginTop: ms(4),
  },
});
