import { StyleSheet, Platform } from 'react-native';
import { ms } from '../../theme/responsive';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F6F9',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: ms(24),
    overflow: 'hidden',
  },
  // Rich diagonal geometric stripe layers
  stripe1: {
    position: 'absolute',
    top: -ms(120),
    left: -ms(280),
    width: ms(1000),
    height: ms(220),
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    transform: [{ rotate: '-35deg' }],
  },
  stripe2: {
    position: 'absolute',
    bottom: -ms(100),
    right: -ms(280),
    width: ms(1000),
    height: ms(220),
    backgroundColor: 'rgba(226, 231, 239, 0.55)',
    transform: [{ rotate: '-35deg' }],
  },
  topSpacer: {
    height: ms(8),
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  // Outer Soft Pink/Red Ring
  logoRingOuter: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1.5,
    borderColor: 'rgba(198, 40, 40, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(28),
    shadowColor: '#C62828',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
  },
  // Inner Neumorphic White Circle
  logoCircleInner: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#C62828',
    shadowOffset: { width: 4, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 6,
  },
  appTitle: {
    fontSize: ms(30),
    fontWeight: '800',
    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
    color: '#111827',
    letterSpacing: 0.8,
    marginBottom: ms(6),
    textAlign: 'center',
  },
  appSubtitle: {
    fontSize: ms(14.5),
    fontWeight: '500',
    fontFamily: Platform.select({ ios: 'AvenirNext-Medium', android: 'sans-serif-light' }),
    color: '#64748B',
    letterSpacing: 1.0,
    marginBottom: ms(26),
    textAlign: 'center',
  },
  progressTrack: {
    height: ms(6),
    backgroundColor: 'rgba(198, 40, 40, 0.14)',
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#C62828',
    borderRadius: 999,
  },
  footerWrap: {
    width: '100%',
    alignItems: 'center',
    paddingTop: ms(12),
  },
  footerText: {
    fontSize: ms(13),
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'AvenirNext-DemiBold', android: 'sans-serif-condensed' }),
    color: '#6B7280',
    letterSpacing: 1.0,
    textAlign: 'center',
  },
});
