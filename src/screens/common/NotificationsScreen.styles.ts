import { StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';
import { fontSizes } from '../../theme/typography';
import { ms } from '../../theme/responsive';

export const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: spacing.md,
    backgroundColor: '#F8FAFC',
  },
  // Same clean white card as Profile screen (accordionCard): crimson hairline border, 12 radius, no shadow
  notifCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(12),
    paddingHorizontal: ms(16),
    paddingVertical: ms(14),
    marginBottom: ms(12),
    borderWidth: 1,
    borderColor: 'rgba(198, 40, 40, 0.16)',
    position: 'relative',
  },
  notifCardUnread: {
    borderColor: 'rgba(198, 40, 40, 0.40)',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: ms(6),
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    flex: 1,
    marginRight: ms(8),
  },
  // Same as Profile iconBox
  cardIconWrap: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(8),
    backgroundColor: '#FCE8E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: ms(14),
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.1,
    flex: 1,
  },
  cardTime: {
    fontSize: ms(11),
    color: '#6B7280',
    fontWeight: '500',
    marginRight: ms(16),
  },
  cardMessage: {
    fontSize: ms(12.5),
    color: '#6B7280',
    fontWeight: '500',
    lineHeight: ms(18),
    marginLeft: ms(40),
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: ms(10),
    marginLeft: ms(40),
  },
  tagWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(6),
  },
  distanceTag: {
    backgroundColor: '#FCE8E8',
    paddingHorizontal: ms(8),
    paddingVertical: ms(2),
    borderRadius: ms(6),
  },
  distanceTagText: {
    fontSize: ms(10.5),
    color: '#C62828',
    fontWeight: '700',
  },
  actionTextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(3),
  },
  actionText: {
    fontSize: ms(12),
    color: '#C62828',
    fontWeight: '700',
  },
  unreadDot: {
    width: ms(8),
    height: ms(8),
    borderRadius: ms(4),
    backgroundColor: '#C62828',
    position: 'absolute',
    top: ms(14),
    right: ms(12),
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: ms(80),
    paddingHorizontal: ms(24),
  },
  emptyIconWrap: {
    width: ms(72),
    height: ms(72),
    borderRadius: ms(36),
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(16),
  },
  // Same type scale as Profile screen: titles 700 #111827, secondary text 12.5 / 500 #6B7280
  emptyTitle: {
    fontSize: ms(16),
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.1,
    marginBottom: ms(6),
  },
  emptySubtitle: {
    fontSize: ms(12.5),
    fontWeight: '500',
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: ms(18),
    maxWidth: ms(260),
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: ms(16),
    paddingBottom: ms(32),
    gap: ms(12),
  },
  clearBtn: {
    paddingVertical: ms(8),
    paddingHorizontal: ms(18),
    borderRadius: borderRadius.md,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  clearBtnText: {
    fontSize: fontSizes.xs,
    color: '#64748B',
    fontWeight: '700',
  },
  markReadBtn: {
    paddingVertical: ms(8),
    paddingHorizontal: ms(18),
    borderRadius: borderRadius.md,
    backgroundColor: '#FCE8E8',
    borderWidth: 1,
    borderColor: 'rgba(198, 40, 40, 0.16)',
  },
  markReadBtnText: {
    fontSize: fontSizes.xs,
    color: '#C62828',
    fontWeight: '700',
  },
});
