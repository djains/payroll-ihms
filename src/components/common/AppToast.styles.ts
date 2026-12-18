import { StyleSheet, Platform } from 'react-native';
import { ms } from '../../theme';
import { HEADING_FONT } from '../../theme/brand';

export const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? ms(54) : ms(20),
    left: ms(16),
    right: ms(16),
    zIndex: 99999,
    elevation: 99999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastCard: {
    width: '100%',
    maxWidth: ms(480),
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderRadius: ms(16),
    paddingVertical: ms(10),
    paddingLeft: ms(14),
    paddingRight: ms(10),
    overflow: 'hidden',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 10,
  },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: ms(4),
  },
  iconCircle: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(18),
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  toastTitle: {
    fontSize: ms(13.5),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
  },
  toastText: {
    color: '#374151',
    fontSize: ms(12.5),
    fontWeight: '500',
    lineHeight: ms(17),
    marginTop: ms(1),
  },
  closeBtn: {
    width: ms(24),
    height: ms(24),
    borderRadius: ms(12),
    backgroundColor: '#F6F7F9',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
});
