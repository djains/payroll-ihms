import { StyleSheet, Platform } from 'react-native';
import { spacing, borderRadius, shadows, fontSizes, ms } from '../../../theme';

export const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },

  // ── Hero Banner ──────────────────────────────────────────────────────────
  heroBanner: {
    marginHorizontal: -spacing.md,
    marginTop: -spacing.xs,
    backgroundColor: '#FFF7F7',
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(198, 40, 40, 0.18)',
    paddingHorizontal: spacing.md,
    paddingTop: ms(14),
    paddingBottom: ms(20),
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: ms(10),
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: ms(10),
    gap: ms(12),
  },
  avatarCircle: {
    width: ms(54),
    height: ms(54),
    borderRadius: ms(27),
    backgroundColor: '#C62828',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadows.sm,
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: ms(18),
  },
  headerTextGroup: {
    flex: 1,
  },
  roleLabel: {
    fontSize: ms(12),
    fontWeight: '700',
    color: '#C62828',
    lineHeight: ms(15),
  },
  nameText: {
    fontSize: ms(18),
    fontWeight: '800',
    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
    color: '#111827',
    lineHeight: ms(22),
  },
  usernameText: {
    fontSize: ms(11.5),
    fontWeight: '600',
    color: '#4B5563',
    marginTop: ms(2),
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(8),
    flexShrink: 0,
  },
  iconBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(8),
    marginTop: ms(2),
  },
  saBadge: {
    backgroundColor: '#C62828',
    paddingHorizontal: ms(8),
    paddingVertical: ms(3),
    borderRadius: borderRadius.full,
  },
  saBadgeText: {
    fontSize: ms(9.5),
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  orgText: {
    fontSize: ms(11.5),
    fontWeight: '600',
    color: '#4B5563',
    flex: 1,
  },

  // ── Section heading ──────────────────────────────────────────────────────
  sectionHeading: {
    fontSize: ms(15),
    fontWeight: '800',
    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
    color: '#111827',
    marginBottom: ms(8),
    marginTop: ms(12),
  },

  // ── Crimson overview strip ───────────────────────────────────────────────
  overviewStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    backgroundColor: '#C62828',
    borderRadius: ms(16),
    paddingHorizontal: ms(12),
    paddingVertical: ms(8),
    marginBottom: ms(6),
    overflow: 'hidden',
  },
  overviewStripIconCircle: {
    width: ms(40),
    height: ms(40),
    borderRadius: ms(20),
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewStripPct: {
    fontSize: ms(13),
    fontWeight: '800',
    color: '#FFFFFF',
  },
  overviewStripTitle: {
    fontSize: ms(13.5),
    fontWeight: '800',
    color: '#FFFFFF',
  },
  overviewStripSub: {
    fontSize: ms(11),
    fontWeight: '600',
    color: 'rgba(255,255,255,0.85)',
    marginTop: ms(1),
  },

  // ── KPI tiles (horizontal scroll) ───────────────────────────────────────
  // width/height set dynamically in TSX so exactly 3 tiles + peek fit on screen
  kpiTile: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(14),
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7F1D1D',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  kpiIconCircle: {
    width: ms(32),
    height: ms(32),
    borderRadius: ms(10),
    backgroundColor: '#FCE8E8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(2),
  },
  kpiValue: {
    fontSize: ms(15),
    fontWeight: '800',
    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
    color: '#111827',
    lineHeight: ms(18),
  },
  kpiLabel: {
    fontSize: ms(9),
    fontWeight: '600',
    color: '#6B7280',
    marginTop: ms(0),
    textAlign: 'center',
  },

  // Scroll indicator
  scrollIndicatorWrap: {
    alignItems: 'center',
    marginTop: ms(3),
    marginBottom: ms(0),
  },  scrollIndicatorTrack: {
    width: ms(48),
    height: ms(3),
    borderRadius: ms(2),
    backgroundColor: '#F2C6C6',
    overflow: 'hidden',
  },
  scrollIndicatorThumb: {
    position: 'absolute',
    height: '100%',
    borderRadius: ms(2),
    backgroundColor: '#C62828',
  },

  // ── Admin module cards (2 per row, wrapping cleanly) ─────────────────────────
  modulesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ms(12),
    marginBottom: ms(20),
  },
  // Each card: white, rounded, square-ish, centres icon wrap + label
  moduleCard: {
    width: '48%',
    flexGrow: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: ms(18),
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.14)',
    paddingVertical: ms(14),
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(6),
    shadowColor: '#7F1D1D',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  // Icon wrap: pink rounded square inside card
  moduleIconWrap: {
    width: ms(52),
    height: ms(52),
    borderRadius: ms(16),
    backgroundColor: '#FCE8E8',
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleLabel: {
    fontSize: ms(12),
    fontWeight: '700',
    color: '#1C2434',
    textAlign: 'center',
    paddingHorizontal: ms(8),
    lineHeight: ms(16),
  },
});
