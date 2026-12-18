import { StyleSheet } from 'react-native';
import { ms } from '../../../theme';
import { brand, brandCardShadow, HEADING_FONT } from '../../../theme/brand';

const CRIMSON = brand.crimson;
const SOFT_PINK = brand.softPink;
const TEXT_DARK = brand.textDark;
const TEXT_GREY = brand.textGrey;
const CARD_BORDER = brand.cardBorder;
const cardShadow = brandCardShadow;

export const styles = StyleSheet.create({
  container: {
    paddingHorizontal: ms(16),
    paddingTop: ms(8),
    paddingBottom: ms(48),
  },

  // ── Header ──
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    marginBottom: ms(12),
  },
  backBtn: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(18),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: ms(18),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
    lineHeight: ms(22),
  },
  headerSubtitle: {
    fontSize: ms(11),
    fontWeight: '500',
    color: TEXT_GREY,
  },

  // ── Hero site card ──
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: ms(20),
    borderWidth: 1,
    borderColor: CARD_BORDER,
    padding: ms(14),
    overflow: 'hidden',
    ...cardShadow,
  },
  heroLabel: {
    fontSize: ms(11),
    fontWeight: '700',
    color: TEXT_GREY,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: ms(20),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
    marginTop: ms(2),
  },
  heroChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ms(6),
    marginTop: ms(6),
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    backgroundColor: SOFT_PINK,
    borderRadius: 999,
    paddingHorizontal: ms(8),
    paddingVertical: ms(3),
    maxWidth: '100%',
  },
  heroChipText: {
    fontSize: ms(10.5),
    fontWeight: '800',
    color: CRIMSON,
    flexShrink: 1,
  },
  heroSub: {
    fontSize: ms(11),
    fontWeight: '500',
    color: '#4B5563',
    marginTop: ms(8),
  },
  illoWrap: {
    width: ms(96),
    height: ms(96),
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: ms(8),
  },
  illoHalo: {
    position: 'absolute',
    width: ms(86),
    height: ms(86),
    borderRadius: ms(43),
    backgroundColor: SOFT_PINK,
  },
  illoBubbleA: {
    position: 'absolute',
    top: ms(2),
    left: ms(4),
    width: ms(13),
    height: ms(13),
    borderRadius: ms(6.5),
    backgroundColor: 'rgba(198,40,40,0.18)',
  },
  illoBubbleB: {
    position: 'absolute',
    bottom: ms(4),
    right: ms(2),
    width: ms(10),
    height: ms(10),
    borderRadius: ms(5),
    borderWidth: 1.5,
    borderColor: 'rgba(198,40,40,0.35)',
  },
  illoPhone: {
    width: ms(56),
    height: ms(56),
    borderRadius: ms(16),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-6deg' }],
    ...cardShadow,
  },
  illoSiren: {
    position: 'absolute',
    top: ms(12),
    right: ms(10),
    width: ms(28),
    height: ms(28),
    borderRadius: ms(14),
    backgroundColor: CRIMSON,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Quick SOS ──
  sosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: ms(16),
    marginBottom: ms(8),
  },
  sosTitle: {
    fontSize: ms(14),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  sosHint: {
    fontSize: ms(11),
    fontWeight: '600',
    color: '#9CA3AF',
  },
  sosRow: {
    flexDirection: 'row',
    gap: ms(10),
  },
  sosTile: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: ms(16),
    borderWidth: 1.5,
    paddingVertical: ms(12),
    paddingHorizontal: ms(6),
    ...cardShadow,
  },
  sosIcon: {
    width: ms(44),
    height: ms(44),
    borderRadius: ms(22),
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosNumber: {
    fontSize: ms(20),
    fontWeight: '800',
    marginTop: ms(6),
    lineHeight: ms(24),
  },
  sosLabel: {
    fontSize: ms(11),
    fontWeight: '700',
    color: '#4B5563',
  },

  // ── Sections ──
  section: {
    marginTop: ms(16),
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(8),
    marginBottom: ms(8),
  },
  sectionIcon: {
    width: ms(24),
    height: ms(24),
    borderRadius: ms(8),
    backgroundColor: SOFT_PINK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    flex: 1,
    fontSize: ms(14),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  countPill: {
    minWidth: ms(24),
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    borderRadius: 999,
    paddingHorizontal: ms(7),
    paddingVertical: ms(2),
  },
  countPillText: {
    fontSize: ms(11),
    fontWeight: '800',
    color: CRIMSON,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(18),
    borderWidth: 1,
    borderColor: '#ECEEF2',
    paddingHorizontal: ms(12),
    ...cardShadow,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    paddingVertical: ms(12),
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  iconBox: {
    width: ms(44),
    height: ms(44),
    borderRadius: ms(14),
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactName: {
    fontSize: ms(13.5),
    fontWeight: '800',
    color: TEXT_DARK,
  },
  contactRole: {
    fontSize: ms(11),
    fontWeight: '500',
    color: TEXT_GREY,
    marginTop: ms(1),
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    marginTop: ms(3),
  },
  phoneText: {
    fontSize: ms(12),
    fontWeight: '700',
    color: '#374151',
    letterSpacing: 0.3,
  },
  callBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: ms(20),
    gap: ms(6),
  },
  emptyText: {
    fontSize: ms(12),
    fontWeight: '500',
    color: TEXT_GREY,
    textAlign: 'center',
  },
});
