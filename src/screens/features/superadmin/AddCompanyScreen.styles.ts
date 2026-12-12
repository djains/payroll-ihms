import { StyleSheet, Platform } from 'react-native';
import { spacing, borderRadius, shadows, fontSizes, ms } from '../../../theme';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F6F9',
  },
  contentWrap: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: ms(40),
  },

  // ── Step indicator bar ───────────────────────────────────────────────────
  stepIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: ms(16),
    paddingHorizontal: ms(16),
    paddingVertical: ms(12),
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  stepItem: {
    alignItems: 'center',
    gap: ms(4),
  },
  stepBadge: {
    width: ms(28),
    height: ms(28),
    borderRadius: ms(14),
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  stepBadgeActive: {
    backgroundColor: '#C62828',
    borderColor: '#C62828',
  },
  stepBadgeDone: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  stepBadgeText: {
    fontSize: fontSizes.xs,
    fontWeight: '800',
    color: '#94A3B8',
  },
  stepBadgeTextActive: {
    color: '#FFFFFF',
  },
  stepLabel: {
    fontSize: ms(10),
    fontWeight: '600',
    color: '#94A3B8',
  },
  stepLabelActive: {
    color: '#C62828',
    fontWeight: '800',
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: '#E2E8F0',
    marginHorizontal: ms(6),
    marginBottom: ms(14),
    borderRadius: ms(1),
  },
  stepLineActive: {
    backgroundColor: '#10B981',
  },

  // ── Form card — white card with 3.5px crimson top accent ─────────────────
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(20),
    borderTopWidth: 3.5,
    borderTopColor: '#C62828',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: ms(18),
    marginBottom: spacing.md,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    marginBottom: ms(14),
    paddingBottom: ms(12),
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  cardIconCircle: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(12),
    backgroundColor: '#FCE8E8',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.15)',
  },
  cardHeaderTextWrap: {
    flex: 1,
  },
  cardSectionTitle: {
    fontSize: fontSizes.sm + 1,
    fontWeight: '800',
    color: '#0F172A',
    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
  },
  cardSectionSub: {
    fontSize: fontSizes.xxs + 1,
    fontWeight: '500',
    color: '#64748B',
    marginTop: ms(2),
    lineHeight: ms(15),
  },

  // ── Navigation buttons ───────────────────────────────────────────────────
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
  prevButton: {
    flex: 1,
    paddingVertical: ms(14),
    borderRadius: ms(14),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  prevButtonText: {
    fontSize: fontSizes.sm,
    fontWeight: '700',
    color: '#475569',
  },
  nextButton: {
    flex: 2,
    paddingVertical: ms(14),
    borderRadius: ms(14),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#C62828',
    shadowColor: '#C62828',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  nextButtonText: {
    fontSize: fontSizes.sm,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
