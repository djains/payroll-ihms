import { StyleSheet } from 'react-native';
import { colors } from '../../../theme/colors';
import { spacing } from '../../../theme/spacing';
import { ms } from '../../../theme/responsive';
import { brand, brandCardShadow, HEADING_FONT } from '../../../theme/brand';

const CRIMSON = brand.crimson;
const SOFT_PINK = brand.softPink;
const TEXT_DARK = brand.textDark;
const TEXT_GREY = brand.textGrey;
const CARD_BORDER = brand.cardBorder;

const cardShadow = brandCardShadow;

export const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    paddingBottom: ms(100),
    backgroundColor: colors.background,
  },

  // ===== Summary card =====
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(18),
    borderWidth: 1,
    borderColor: CARD_BORDER,
    paddingHorizontal: ms(16),
    paddingVertical: ms(14),
    marginBottom: ms(14),
    ...cardShadow,
  },
  summaryLabel: {
    fontSize: ms(12),
    fontWeight: '700',
    color: CRIMSON,
  },
  compliancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: ms(4),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    borderRadius: 999,
    paddingHorizontal: ms(10),
    paddingVertical: ms(4),
    marginTop: ms(8),
  },
  compliancePillText: {
    fontSize: ms(11),
    fontWeight: '700',
    color: CRIMSON,
  },
  summaryScoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: ms(4),
  },
  summaryScoreMain: {
    fontSize: ms(30),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  summaryScoreTotal: {
    fontSize: ms(15),
    fontWeight: '600',
    color: '#9CA3AF',
    marginLeft: ms(4),
  },
  summaryScoreUnit: {
    fontSize: ms(11.5),
    fontWeight: '600',
    color: '#4B5563',
  },
  progressTrack: {
    height: ms(6),
    borderRadius: ms(3),
    backgroundColor: '#F3F4F6',
    overflow: 'hidden',
    marginTop: ms(10),
  },
  progressFill: {
    height: '100%',
    borderRadius: ms(3),
    backgroundColor: CRIMSON,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: ms(12),
    marginHorizontal: -ms(4),
  },
  statItem: {
    width: '33.333%',
    paddingHorizontal: ms(4),
    paddingVertical: ms(6),
    alignItems: 'center',
  },
  statCount: {
    fontSize: ms(14),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
  },
  statLabel: {
    fontSize: ms(10.5),
    fontWeight: '600',
    color: '#4B5563',
    marginTop: ms(4),
  },

  // ===== Main history card =====
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(22),
    paddingHorizontal: ms(16),
    paddingTop: ms(16),
    paddingBottom: ms(14),
    marginBottom: ms(16),
    ...cardShadow,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  monthLabel: {
    flex: 1,
    fontSize: ms(16),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  monthNavBtns: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  navCircleBtn: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: ms(8),
  },

  // Month chips
  monthChipsRow: {
    paddingVertical: ms(10),
  },
  monthChip: {
    borderRadius: ms(16),
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: ms(10),
    paddingVertical: ms(5),
    marginRight: ms(6),
  },
  monthChipActive: {
    backgroundColor: SOFT_PINK,
    borderColor: 'rgba(198,40,40,0.40)',
  },
  monthChipText: {
    fontSize: ms(11),
    fontWeight: '600',
    color: TEXT_GREY,
  },
  monthChipTextActive: {
    color: CRIMSON,
    fontWeight: '700',
  },

  // Weekdays
  weekdayRow: {
    flexDirection: 'row',
    marginTop: ms(4),
    marginBottom: ms(4),
  },
  weekdayCol: {
    width: '14.2857%',
    alignItems: 'center',
  },
  weekdayText: {
    fontSize: ms(12),
    fontWeight: '600',
    color: '#D96B6B',
  },

  // Calendar grid
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    alignItems: 'center',
    paddingVertical: ms(3),
  },
  dayNumText: {
    fontSize: ms(13),
    fontWeight: '700',
    color: '#262B36',
  },
  dayNumFuture: {
    color: '#9CA3AF',
    fontWeight: '600',
  },
  dayNumTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  dayNumMuted: {
    fontSize: ms(13),
    fontWeight: '500',
    color: '#C7CBD1',
  },

  loadingBox: {
    paddingVertical: ms(30),
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: ms(12),
    fontWeight: '500',
    color: TEXT_GREY,
    marginTop: ms(8),
  },

  // Legend
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: ms(10),
    paddingTop: ms(10),
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: ms(6),
    marginVertical: ms(3),
  },
  legendText: {
    fontSize: ms(10.5),
    fontWeight: '600',
    color: '#4B5563',
  },

  // Logs
  logsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: ms(16),
    marginBottom: ms(8),
  },
  logsTitle: {
    fontSize: ms(15),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F6F7F9',
    borderRadius: ms(14),
    paddingHorizontal: ms(12),
    paddingVertical: ms(10),
    marginBottom: ms(8),
  },
  dateBadge: {
    width: ms(46),
    height: ms(46),
    borderRadius: ms(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeNum: {
    fontSize: ms(16),
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: ms(19),
  },
  badgeDay: {
    fontSize: ms(9.5),
    fontWeight: '600',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
  logMetrics: {
    flex: 1,
    flexDirection: 'row',
    marginLeft: ms(12),
  },
  metricCol: {
    flex: 1,
    alignItems: 'flex-start',
  },
  metricVal: {
    fontSize: ms(11.5),
    fontWeight: '700',
    color: '#262B36',
  },
  metricLbl: {
    fontSize: ms(9.5),
    fontWeight: '500',
    color: '#9CA3AF',
    marginTop: ms(2),
  },
  logsEmpty: {
    alignItems: 'center',
    paddingVertical: ms(20),
  },
  logsEmptyText: {
    fontSize: ms(12),
    fontWeight: '500',
    color: TEXT_GREY,
    marginTop: ms(6),
  },

  // Selected day detail
  dayNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(6),
    backgroundColor: SOFT_PINK,
    borderRadius: ms(10),
    paddingHorizontal: ms(12),
    paddingVertical: ms(8),
    marginTop: ms(10),
  },
  dayNoteText: {
    flex: 1,
    fontSize: ms(12),
    fontWeight: '600',
    color: CRIMSON,
  },
  photoRow: {
    flexDirection: 'row',
    marginTop: ms(10),
  },
  photoItem: {
    alignItems: 'center',
    marginRight: ms(12),
  },
  photoThumb: {
    width: ms(72),
    height: ms(72),
    borderRadius: ms(12),
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: CARD_BORDER,
  },
  photoCaption: {
    fontSize: ms(10.5),
    fontWeight: '600',
    color: TEXT_GREY,
    marginTop: ms(4),
  },

  // Summary hero row + drawn illustration (dashboard style)
  summaryHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  illustration: {
    width: ms(104),
    height: ms(88),
    flexShrink: 0,
  },
  illoHalo: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: ms(46),
    height: ms(46),
    borderRadius: ms(23),
    backgroundColor: 'rgba(198,40,40,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  illoOrb: {
    width: ms(24),
    height: ms(24),
    borderRadius: ms(12),
    backgroundColor: '#F59E0B',
    opacity: 0.9,
  },
  illoShadow: {
    position: 'absolute',
    left: ms(6),
    bottom: ms(2),
    width: ms(84),
    height: ms(4),
    borderRadius: ms(2),
    backgroundColor: 'rgba(198,40,40,0.22)',
  },
  illoPage: {
    position: 'absolute',
    left: ms(10),
    bottom: ms(6),
    width: ms(64),
    height: ms(62),
    borderRadius: ms(8),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    overflow: 'hidden',
    ...cardShadow,
  },
  illoPageTop: {
    height: ms(14),
    backgroundColor: CRIMSON,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: ms(10),
  },
  illoRing: {
    width: ms(6),
    height: ms(6),
    borderRadius: ms(3),
    backgroundColor: '#FFFFFF',
  },
  illoGrid: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignContent: 'space-around',
    paddingHorizontal: ms(8),
    paddingVertical: ms(5),
  },
  illoCell: {
    width: ms(12),
    height: ms(12),
    borderRadius: ms(6),
  },
  illoCheck: {
    position: 'absolute',
    left: ms(62),
    bottom: ms(0),
    width: ms(24),
    height: ms(24),
    borderRadius: ms(12),
    backgroundColor: '#6EA84F',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Stats circles
  statCircle: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Calendar day circles (status coloured)
  dayCircle: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(17),
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleToday: {
    borderColor: CRIMSON,
    borderWidth: 2,
  },
  dayCircleSelected: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 3,
  },
  legendCircle: {
    width: ms(11),
    height: ms(11),
    borderRadius: ms(5.5),
    borderWidth: 1.5,
    marginRight: ms(5),
  },

  // Selected day panel
  selPanel: {
    marginTop: ms(14),
    backgroundColor: '#FFFFFF',
    borderRadius: ms(16),
    borderWidth: 1,
    borderColor: CARD_BORDER,
    padding: ms(12),
  },
  selHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selDateBadge: {
    width: ms(50),
    height: ms(50),
    borderRadius: ms(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  selHeaderText: {
    flex: 1,
    marginLeft: ms(12),
    justifyContent: 'center',
  },
  selDateTitle: {
    fontSize: ms(14.5),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  selStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: ms(9),
    paddingVertical: ms(3),
    marginTop: ms(5),
  },
  selStatusDot: {
    width: ms(7),
    height: ms(7),
    borderRadius: ms(3.5),
    marginRight: ms(5),
  },
  selStatusText: {
    fontSize: ms(11),
    fontWeight: '700',
  },
  selCloseBtn: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: ms(8),
  },
  selMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F6F7F9',
    borderRadius: ms(12),
    paddingVertical: ms(10),
    marginTop: ms(12),
  },
  selMetricCol: {
    flex: 1,
    alignItems: 'center',
  },
  selMetricVal: {
    fontSize: ms(13),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: '#262B36',
    marginTop: ms(3),
  },
  selMetricDivider: {
    width: 1,
    height: ms(34),
    backgroundColor: '#E5E7EB',
  },

  // Logs list extras
  logsCount: {
    fontSize: ms(12),
    fontWeight: '700',
    fontFamily: undefined,
    color: '#9CA3AF',
  },
  logRowActive: {
    backgroundColor: SOFT_PINK,
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.30)',
  },
  showMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(4),
    alignSelf: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#F2C6C6',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: ms(16),
    paddingVertical: ms(7),
    marginTop: ms(4),
  },
  showMoreText: {
    fontSize: ms(12),
    fontWeight: '700',
    color: CRIMSON,
  },

  // ===== Break tab =====
  breakCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(22),
    borderWidth: 1,
    borderColor: CARD_BORDER,
    overflow: 'hidden',
    marginBottom: ms(18),
    ...cardShadow,
  },
  breakBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FDF0F0',
    paddingHorizontal: ms(16),
    paddingVertical: ms(16),
  },
  breakIllo: {
    width: ms(110),
    height: ms(96),
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakIlloHalo: {
    width: ms(78),
    height: ms(78),
    borderRadius: ms(39),
    backgroundColor: 'rgba(198,40,40,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakIlloCup: {
    width: ms(58),
    height: ms(58),
    borderRadius: ms(29),
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...cardShadow,
  },
  breakIlloBadge: {
    position: 'absolute',
    width: ms(28),
    height: ms(28),
    borderRadius: ms(14),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakIlloShadow: {
    position: 'absolute',
    bottom: 0,
    width: ms(70),
    height: ms(4),
    borderRadius: ms(2),
    backgroundColor: 'rgba(198,40,40,0.18)',
  },
  breakBannerText: {
    flex: 1,
    alignItems: 'flex-end',
  },
  breakBannerLabel: {
    fontSize: ms(12),
    fontWeight: '700',
    color: CRIMSON,
  },
  breakTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: ms(2),
  },
  breakTotalValue: {
    fontSize: ms(32),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  breakTotalUnit: {
    fontSize: ms(13),
    fontWeight: '600',
    color: '#4B5563',
    marginLeft: ms(4),
  },
  breakCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    borderRadius: 999,
    paddingHorizontal: ms(10),
    paddingVertical: ms(4),
    marginTop: ms(6),
  },
  breakCountText: {
    fontSize: ms(11),
    fontWeight: '700',
    color: CRIMSON,
  },
  breakBody: {
    padding: ms(16),
  },
  breakTitle: {
    fontSize: ms(15),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
  },
  breakSubtitle: {
    fontSize: ms(11.5),
    fontWeight: '500',
    color: '#9CA3AF',
    marginTop: ms(2),
    marginBottom: ms(12),
  },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F6F7F9',
    borderRadius: ms(14),
    paddingHorizontal: ms(12),
    paddingVertical: ms(10),
    marginBottom: ms(8),
  },
  breakIconBox: {
    width: ms(44),
    height: ms(44),
    borderRadius: ms(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakRowMid: {
    flex: 1,
    marginLeft: ms(12),
  },
  breakRowTitle: {
    fontSize: ms(13.5),
    fontWeight: '700',
    color: '#262B36',
  },
  breakStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: ms(8),
    paddingVertical: ms(2),
    marginTop: ms(4),
  },
  breakStatusDot: {
    width: ms(6),
    height: ms(6),
    borderRadius: ms(3),
    marginRight: ms(4),
  },
  breakStatusText: {
    fontSize: ms(10.5),
    fontWeight: '700',
  },
  breakTimes: {
    alignItems: 'flex-end',
    marginLeft: ms(8),
  },
  breakTimeStart: {
    fontSize: ms(13),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: '#262B36',
  },
  breakTimeEnd: {
    fontSize: ms(11),
    fontWeight: '500',
    color: '#9CA3AF',
    marginTop: ms(2),
  },
});
