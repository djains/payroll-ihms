import { StyleSheet } from 'react-native';
import { colors } from '../../../theme/colors';
import { spacing, borderRadius, shadows } from '../../../theme/spacing';
import { typography, fontSizes } from '../../../theme/typography';
import { ms } from '../../../theme/responsive';
import { brand, brandCardShadow, HEADING_FONT } from '../../../theme/brand';

const CRIMSON = brand.crimson;
const SOFT_PINK = brand.softPink;
const TEXT_DARK = brand.textDark;
const TEXT_GREY = brand.textGrey;
const CARD_BORDER = brand.cardBorder;

const cardShadow = brandCardShadow;

export const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: ms(12),
  },
  topHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    flex: 1,
  },
  topBackBtn: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(18),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: ms(18),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: '#111827',
    lineHeight: ms(22),
  },
  topSubtitle: {
    fontSize: ms(11),
    fontWeight: '500',
    color: '#6B7280',
  },
  container: {
    flex: 1,
    paddingHorizontal: 0,
    paddingVertical: 0,
    backgroundColor: colors.background,
  },

  // ── Profile header ──

  // ── Clock ──

  // ── Work mode ──
  modeRow: {
    flexDirection: 'row',
    gap: ms(8),
    marginBottom: ms(10),
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(5),
    paddingVertical: ms(9),
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
  },
  modeBtnActive: {
    backgroundColor: CRIMSON,
    borderColor: CRIMSON,
  },
  modeBtnText: {
    fontSize: ms(12),
    fontWeight: '700',
    color: CRIMSON,
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },

  // ── Site details ──

  // ── Map ──
  mapBox: {
    flex: 1,
    borderRadius: ms(14),
    overflow: 'hidden',
    backgroundColor: '#EEF1F5',
  },
  mapTitleTag: {
    position: 'absolute',
    top: ms(8),
    left: ms(8),
    backgroundColor: '#FFFFFF',
    borderRadius: ms(8),
    paddingHorizontal: ms(10),
    paddingVertical: ms(5),
    ...cardShadow,
  },
  mapTitleTagText: {
    fontSize: ms(12),
    fontWeight: '700',
    color: TEXT_DARK,
  },
  mapExpandBtn: {
    position: 'absolute',
    top: ms(8),
    right: ms(8),
    width: ms(32),
    height: ms(32),
    borderRadius: ms(16),
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...cardShadow,
  },
  mapInfoTag: {
    position: 'absolute',
    left: ms(8),
    bottom: ms(8),
    maxWidth: '70%',
    backgroundColor: '#FFFFFF',
    borderRadius: ms(8),
    paddingHorizontal: ms(10),
    paddingVertical: ms(6),
    ...cardShadow,
  },
  mapInfoTitle: {
    fontSize: ms(11),
    fontWeight: '700',
    color: TEXT_DARK,
  },
  mapInfoSub: {
    fontSize: ms(10),
    fontWeight: '500',
    color: TEXT_GREY,
    flexShrink: 1,
  },
  mapStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ms(36),
    paddingVertical: ms(4),
    paddingHorizontal: ms(6),
    marginTop: ms(4),
  },
  mapStatusDot: {
    width: ms(8),
    height: ms(8),
    borderRadius: ms(4),
    marginRight: ms(6),
  },
  mapStatusText: {
    flex: 1,
    fontSize: ms(12),
    fontWeight: '700',
  },
  mapRefreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    backgroundColor: SOFT_PINK,
    borderRadius: 999,
    paddingHorizontal: ms(10),
    paddingVertical: ms(5),
    marginLeft: ms(8),
  },
  mapRefreshText: {
    fontSize: ms(11),
    fontWeight: '700',
    color: CRIMSON,
  },

  // ── Face verification ──
  faceFrame: {
    flex: 1,
    borderRadius: ms(14),
    overflow: 'hidden',
    backgroundColor: '#F6F1F1',
  },
  faceImage: {
    width: '100%',
    height: '100%',
  },
  facePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: ms(30),
  },
  faceRing: {
    width: ms(110),
    height: ms(110),
    borderRadius: ms(55),
    borderWidth: 2,
    borderColor: 'rgba(198,40,40,0.30)',
    borderStyle: 'dashed',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  facePlaceholderText: {
    fontSize: ms(11.5),
    fontWeight: '500',
    color: TEXT_GREY,
    textAlign: 'center',
    marginTop: ms(12),
  },
  faceCorner: {
    position: 'absolute',
    width: ms(30),
    height: ms(30),
    borderColor: CRIMSON,
  },
  faceCornerOk: {
    borderColor: '#22C55E',
  },
  faceCornerTL: {
    top: ms(12),
    left: ms(12),
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: ms(10),
  },
  faceCornerTR: {
    top: ms(12),
    right: ms(12),
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: ms(10),
  },
  faceCornerBL: {
    bottom: ms(12),
    left: ms(12),
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: ms(10),
  },
  faceCornerBR: {
    bottom: ms(12),
    right: ms(12),
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: ms(10),
  },
  faceOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingVertical: ms(10),
    paddingHorizontal: ms(12),
    backgroundColor: 'rgba(17,24,39,0.55)',
  },
  faceOverlayTitle: {
    fontSize: ms(13),
    fontWeight: '800',
    color: '#FFFFFF',
  },
  faceOverlaySub: {
    fontSize: ms(10),
    fontWeight: '500',
    color: 'rgba(255,255,255,0.88)',
    marginTop: ms(2),
  },
  faceCaptureInfo: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: ms(50),
    paddingVertical: ms(6),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F3F4F6',
    borderRadius: ms(12),
    paddingHorizontal: ms(12),
    marginTop: ms(8),
  },
  faceCaptureTitle: {
    fontSize: ms(13),
    fontWeight: '800',
    color: CRIMSON,
    letterSpacing: 0.4,
  },
  faceCaptureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    marginTop: ms(3),
  },
  faceCaptureSub: {
    fontSize: ms(10.5),
    fontWeight: '500',
    color: TEXT_GREY,
    flexShrink: 1,
  },
  cameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(8),
    minHeight: ms(46),
    paddingVertical: ms(8),
    backgroundColor: CRIMSON,
    borderRadius: ms(14),
    marginTop: ms(8),
  },
  cameraBtnText: {
    fontSize: ms(13.5),
    fontWeight: '800',
    color: '#FFFFFF',
  },
  retakeOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(8),
    minHeight: ms(46),
    paddingVertical: ms(8),
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: CRIMSON,
    borderRadius: ms(14),
    marginTop: ms(8),
  },
  retakeOutlineText: {
    fontSize: ms(13),
    fontWeight: '800',
    color: CRIMSON,
  },

  // ── Punch success summary ──

  // ── Checklist ──

  // ── Punch action ──

  // ── Fixed top area ──
  fixedTop: {
    paddingHorizontal: ms(16),
    paddingTop: ms(10),
    paddingBottom: ms(8),
    zIndex: 20,
  },

  // ── Branch & shift card ──

  // ── Middle tabs ──
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: ms(14),
    borderWidth: 1,
    borderColor: '#ECEEF2',
    padding: ms(4),
    gap: ms(4),
    zIndex: 1,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(5),
    paddingVertical: ms(9),
    borderRadius: ms(10),
  },
  tabBtnActive: {
    backgroundColor: CRIMSON,
  },
  tabText: {
    fontSize: ms(12),
    fontWeight: '700',
    color: '#4B5563',
    flexShrink: 1,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  tabDot: {
    width: ms(7),
    height: ms(7),
    borderRadius: ms(3.5),
  },
  mapGpsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(5),
    minHeight: ms(20),
    paddingHorizontal: ms(6),
  },
  mapGpsText: {
    flex: 1,
    fontSize: ms(11.5),
    fontWeight: '600',
  },

  // ── Fixed bottom punch bar ──
  bottomBar: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: ms(22),
    borderTopRightRadius: ms(22),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: CARD_BORDER,
    paddingHorizontal: ms(14),
    paddingTop: ms(10),
    paddingBottom: ms(10),
    shadowColor: '#7F1D1D',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 12,
  },
  bottomStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(6),
    marginBottom: ms(10),
  },
  bottomTimeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    backgroundColor: '#F6F7F9',
    borderRadius: 999,
    paddingHorizontal: ms(8),
    paddingVertical: ms(4),
  },
  bottomTimeText: {
    fontSize: ms(10.5),
    fontWeight: '700',
    color: '#374151',
  },
  bottomHint: {
    flex: 1,
    textAlign: 'right',
    fontSize: ms(11),
    fontWeight: '700',
  },
  bottomBtnRow: {
    flexDirection: 'row',
    gap: ms(10),
  },
  punchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(8),
    minHeight: ms(54),
    borderRadius: ms(16),
    paddingHorizontal: ms(10),
  },
  punchInBtn: {
    backgroundColor: CRIMSON,
  },
  punchOutBtn: {
    backgroundColor: '#1F2937',
  },
  punchBtnDim: {
    opacity: 0.5,
  },
  punchBtnTitle: {
    fontSize: ms(13.5),
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  punchBtnSub: {
    fontSize: ms(10),
    fontWeight: '600',
    color: 'rgba(255,255,255,0.85)',
    marginTop: ms(1),
  },

  pager: {
    flex: 1,
    zIndex: 1,
  },

  page: {
    flex: 1,
    paddingHorizontal: ms(16),
    paddingTop: ms(2),
    paddingBottom: ms(16),
  },

  pageCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: ms(18),
    borderWidth: 1,
    borderColor: CARD_BORDER,
    padding: ms(8),
    ...cardShadow,
  },

  pageDots: {
    position: 'absolute',
    bottom: ms(5),
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: ms(5),
  },

  pageDot: {
    width: ms(6),
    height: ms(6),
    borderRadius: ms(3),
    backgroundColor: '#D1D5DB',
  },

  pageDotActive: {
    width: ms(16),
    backgroundColor: CRIMSON,
  },

  // ── Fullscreen map modal (unchanged) ──

  modalBackdrop: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  modalHeader: {
    height: ms(54),
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    ...shadows.sm,
  },

  modalHeaderTitle: {
    fontSize: fontSizes.md,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },

  unitSubtitle: {
    ...typography.caption,
    fontSize: fontSizes.xs,
    color: colors.textSecondary,
    marginTop: ms(2),
  },

  modalCloseBtn: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(18),
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },

  modalMapArea: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },

  mapWebView: {
    flex: 1,
    backgroundColor: 'transparent',
  },

  modalBottomBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: spacing.md,
    paddingVertical: ms(10),
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ms(10),
    ...shadows.md,
  },

  modalBottomInfo: {
    flex: 1,
  },

  modalBottomDistance: {
    fontSize: fontSizes.sm,
    fontWeight: '800',
    color: '#0F172A',
  },

  modalBottomCoords: {
    fontSize: fontSizes.xxs,
    color: '#64748B',
    fontFamily: 'monospace',
    marginTop: ms(2),
  },

  gpsRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    paddingHorizontal: ms(10),
    paddingVertical: ms(6),
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    ...shadows.sm,
  },

  gpsRefreshBtnText: {
    fontSize: fontSizes.xxs + 1,
    color: '#0F172A',
    fontWeight: '700',
  },
  // ── Compact variants (short screens / large system font) ──
  fixedTopCompact: {
    paddingTop: ms(6),
    paddingBottom: ms(6),
  },
  topHeaderCompact: {
    marginBottom: ms(8),
  },
  modeRowCompact: {
    marginBottom: ms(8),
  },
  modeBtnCompact: {
    paddingVertical: ms(7),
  },
  tabBtnCompact: {
    paddingVertical: ms(7),
  },
  pageCompact: {
    paddingBottom: ms(14),
  },
  faceRingCompact: {
    width: ms(80),
    height: ms(80),
    borderRadius: ms(40),
  },
  cameraBtnCompact: {
    minHeight: ms(42),
    marginTop: ms(6),
  },
  bottomBarCompact: {
    paddingTop: ms(8),
    paddingBottom: ms(8),
  },
  bottomStatusRowCompact: {
    marginBottom: ms(8),
  },
  punchBtnCompact: {
    minHeight: ms(48),
  },
});
