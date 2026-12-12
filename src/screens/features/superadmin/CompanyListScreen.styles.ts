import { StyleSheet, Platform } from 'react-native';
import { spacing, borderRadius, shadows, fontSizes, ms } from '../../../theme';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F6F9',
  },

  // ── Header action button ─────────────────────────────────────────────────
  headerActionBtn: {
    paddingHorizontal: ms(12),
    paddingVertical: ms(6),
    backgroundColor: '#C62828',
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
  },
  headerActionText: {
    fontSize: fontSizes.xs,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // ── Search bar ───────────────────────────────────────────────────────────
  searchSection: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: ms(8),
    backgroundColor: '#F4F6F9',
  },
  searchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    paddingHorizontal: ms(12),
    height: ms(44),
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...shadows.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: fontSizes.sm,
    color: '#0F172A',
    marginLeft: ms(8),
    paddingVertical: 0,
  },
  clearBtn: {
    padding: ms(4),
  },

  // ── List container ───────────────────────────────────────────────────────
  listContent: {
    paddingHorizontal: spacing.md,
    paddingTop: ms(8),
    paddingBottom: ms(90),
    gap: ms(12),
  },

  // ── Company card — white card with 3.5px crimson top accent ─────────────
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(20),
    borderTopWidth: 3.5,
    borderTopColor: '#C62828',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
  },

  // ── Card header row ──────────────────────────────────────────────────────
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: ms(16),
    paddingTop: ms(14),
    paddingBottom: ms(12),
    gap: ms(12),
  },
  companyAvatar: {
    width: ms(46),
    height: ms(46),
    borderRadius: ms(14),
    backgroundColor: '#FCE8E8',
    borderWidth: 1.5,
    borderColor: 'rgba(198,40,40,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyAvatarText: {
    fontSize: ms(18),
    fontWeight: '800',
    color: '#C62828',
  },
  companyMetaWrap: {
    flex: 1,
    minWidth: 0,
  },
  companyName: {
    fontSize: fontSizes.sm + 1,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: ms(4),
    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(6),
    flexWrap: 'wrap',
  },
  codeBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: ms(7),
    paddingVertical: ms(2),
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  codeBadgeText: {
    fontSize: fontSizes.xxs + 1,
    fontWeight: '700',
    color: '#334155',
    letterSpacing: 0.3,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    backgroundColor: '#DCFCE7',
    paddingHorizontal: ms(7),
    paddingVertical: ms(2),
    borderRadius: borderRadius.sm,
  },
  activeDot: {
    width: ms(5),
    height: ms(5),
    borderRadius: ms(3),
    backgroundColor: '#16A34A',
  },
  activePillText: {
    fontSize: fontSizes.xxs,
    fontWeight: '700',
    color: '#15803D',
  },

  // ── Info grid (2-column key-value) ───────────────────────────────────────
  infoGrid: {
    backgroundColor: '#F8FAFC',
    marginHorizontal: ms(12),
    marginBottom: ms(12),
    borderRadius: ms(14),
    borderWidth: 1,
    borderColor: '#EDF2F7',
    overflow: 'hidden',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: ms(12),
    paddingVertical: ms(8),
  },
  infoRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#EDF2F7',
  },
  infoIconWrap: {
    width: ms(26),
    height: ms(26),
    borderRadius: ms(8),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: ms(10),
  },
  infoLabel: {
    fontSize: fontSizes.xs,
    color: '#64748B',
    fontWeight: '600',
    flex: 1,
  },
  infoValue: {
    fontSize: fontSizes.xs,
    color: '#0F172A',
    fontWeight: '700',
    textAlign: 'right',
    maxWidth: '55%',
  },

  // ── Root admin footer strip ──────────────────────────────────────────────
  adminFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: ms(16),
    paddingVertical: ms(10),
    backgroundColor: '#FFF7F7',
    borderTopWidth: 1,
    borderTopColor: '#FEE2E2',
    gap: ms(8),
  },
  adminFooterIconWrap: {
    width: ms(28),
    height: ms(28),
    borderRadius: ms(8),
    backgroundColor: '#FCE8E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminFooterLabel: {
    fontSize: fontSizes.xs,
    color: '#64748B',
    fontWeight: '600',
    flex: 1,
  },
  adminFooterValue: {
    fontSize: fontSizes.xs,
    color: '#C62828',
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  // ── Empty / loading states ───────────────────────────────────────────────
  centerBox: {
    paddingVertical: ms(60),
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircle: {
    width: ms(64),
    height: ms(64),
    borderRadius: ms(32),
    backgroundColor: '#FCE8E8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(14),
  },
  emptyTitle: {
    fontSize: fontSizes.md,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: ms(4),
  },
  emptySubtitle: {
    fontSize: fontSizes.xs,
    color: '#64748B',
    textAlign: 'center',
    paddingHorizontal: ms(30),
    marginBottom: ms(18),
    lineHeight: ms(18),
  },
  emptyActionBtn: {
    backgroundColor: '#C62828',
    paddingHorizontal: ms(20),
    paddingVertical: ms(10),
    borderRadius: ms(12),
  },
  emptyActionText: {
    color: '#FFFFFF',
    fontSize: fontSizes.xs,
    fontWeight: '700',
  },
});
