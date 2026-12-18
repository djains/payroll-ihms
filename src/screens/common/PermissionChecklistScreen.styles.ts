import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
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
    backgroundColor: 'rgba(198, 40, 40, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(198, 40, 40, 0.2)',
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
    borderRadius: 18,
    borderTopWidth: 3,
    borderTopColor: '#C62828',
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
    backgroundColor: 'rgba(198, 40, 40, 0.1)',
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
    fontSize: 14,
    marginBottom: 2,
  },
  rowDesc: {
    color: '#64748B',
    fontSize: 12,
    lineHeight: 17,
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
    backgroundColor: '#C62828',
  },
  allowSmallText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  footer: {
    width: '100%',
  },
  primaryBtn: {
    backgroundColor: '#C62828',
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
