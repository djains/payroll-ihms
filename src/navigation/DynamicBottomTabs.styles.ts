import { StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import { spacing, shadows, borderRadius } from '../theme/spacing';
import { typography, fontSizes } from '../theme/typography';
import { ms } from '../theme/responsive';

export const styles = StyleSheet.create({
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#C62828',
    borderRadius: 999,
    marginHorizontal: ms(16),
    marginBottom: ms(10),
    paddingVertical: ms(6),
    paddingHorizontal: ms(8),
    minHeight: ms(60),
    shadowColor: '#C62828',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: ms(2),
  },
  activePill: {
    backgroundColor: '#991B1B',
    paddingHorizontal: ms(18),
    paddingVertical: ms(6),
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(2),
  },
  inactiveIconWrap: {
    height: ms(32),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(2),
  },
  tabLabel: {
    ...typography.caption,
    fontSize: fontSizes.xxs,
    marginTop: ms(1),
  },
  tabLabelActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  tabLabelInactive: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontWeight: '500',
  },
});
