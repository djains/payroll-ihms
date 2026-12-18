import { StyleSheet } from 'react-native';
import { ms } from '../../theme/responsive';
import { brand, HEADING_FONT } from '../../theme/brand';

const CRIMSON = brand.crimson;

// Same header as the Attendance / KYC screens: sits on the screen background, round crimson buttons
const roundBtn = {
  width: ms(36),
  height: ms(36),
  borderRadius: ms(18),
  backgroundColor: '#FFFFFF',
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  borderWidth: 1,
  borderColor: '#F2C6C6',
};

export const styles = StyleSheet.create({
  container: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: ms(16),
    paddingTop: ms(8),
    paddingBottom: ms(8),
    minHeight: ms(56),
    backgroundColor: 'transparent',
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backButton: {
    ...roundBtn,
    marginRight: ms(10),
  },
  titleContainer: {
    flex: 1,
    marginRight: ms(8),
  },
  title: {
    fontSize: ms(18),
    color: '#111827',
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    lineHeight: ms(22),
  },
  subtitle: {
    fontSize: ms(11),
    color: '#6B7280',
    fontWeight: '500',
    marginTop: ms(1),
  },
  rightSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  actionButton: {
    ...roundBtn,
    marginLeft: ms(8),
  },
  bellButton: {
    ...roundBtn,
    position: 'relative',
    marginLeft: ms(8),
  },
  bellBadge: {
    position: 'absolute',
    top: -ms(2),
    right: -ms(2),
    minWidth: ms(16),
    height: ms(16),
    borderRadius: ms(8),
    backgroundColor: CRIMSON,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: ms(2),
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: ms(9),
    fontWeight: '800',
    lineHeight: ms(11),
  },
});
