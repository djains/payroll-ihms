import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF8F2',
  },
  inner: {
    flex: 1,
    justifyContent: 'space-between',
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
  },
  iconBadge: {
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    color: '#475569',
    textAlign: 'center',
  },
  progressPill: {
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  progressText: {
    fontWeight: '700',
    color: '#1E293B',
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowGranted: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  rowIconBox: {
    borderRadius: 9,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconBoxGranted: {
    backgroundColor: '#DCFCE7',
  },
  rowBody: {
    flex: 1,
  },
  rowTitle: {
    fontWeight: '700',
    color: '#0F172A',
  },
  rowDesc: {
    color: '#64748B',
  },
  statusBadgeGranted: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    backgroundColor: '#DCFCE7',
    gap: 4,
  },
  statusTextGranted: {
    fontWeight: '700',
    color: '#15803D',
  },
  allowSmallBtn: {
    borderRadius: 8,
    backgroundColor: '#D97706',
  },
  allowSmallText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  footer: {
    width: '100%',
  },
  primaryBtn: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  secondaryBtnText: {
    color: '#334155',
    fontWeight: '600',
  },
  logoutBtn: {
    alignItems: 'center',
  },
  logoutText: {
    fontWeight: '600',
    color: '#DC2626',
  },
});
