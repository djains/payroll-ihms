import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, ActivityIndicator,
  RefreshControl, Platform, Modal, ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {
  AppScreenContainer, AppHeader, AppTextInput, CustomAlertModal,
} from '../../../components/common';
import { useNavigation, useNavigationState } from '../../../navigation/navigationContext';
import { useAuthStore } from '../../../store/authStore';
import { staffApi } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { ms, spacing, fontSizes, shadows } from '../../../theme';
import { useTranslation } from '../../../i18n';

interface QueryRecord {
  id: number;
  emp_code: string;
  emp_name?: string;
  unit_code?: string;
  unit_name?: string;
  date: string;
  in_time: string;
  out_time: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  approved_attendance_status?: string;
  admin_remark?: string;
  created_at: string;
}

const STATUS_COLOR: Record<string, { bg: string; text: string; dot: string }> = {
  Pending:  { bg: '#FEF3C7', text: '#B45309', dot: '#F59E0B' },
  Approved: { bg: '#DCFCE7', text: '#15803D', dot: '#16A34A' },
  Rejected: { bg: '#FEE2E2', text: '#DC2626', dot: '#DC2626' },
};

const ATTEND_OPTS = [
  { code: 'P',  label: 'Present',  labelHi: 'उपस्थित',    color: '#16A34A', bg: '#DCFCE7' },
  { code: 'HD', label: 'Half Day', labelHi: 'आधा दिन',    color: '#D97706', bg: '#FEF3C7' },
  { code: 'A',  label: 'Absent',   labelHi: 'अनुपस्थित',  color: '#DC2626', bg: '#FEE2E2' },
];

export const AttendanceQueryAdminScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();
  const { history: navHistory } = useNavigationState();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [queries, setQueries]   = useState<QueryRecord[]>([]);
  const [loading, setLoading]   = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Unit tabs
  const [activeUnit, setActiveUnit] = useState<string>('ALL');

  // Filter tab: Pending | Approved | Rejected | ALL
  const [filterStatus, setFilterStatus] = useState<string>('Pending');

  // Action modal
  const [actionModal, setActionModal] = useState<{ visible: boolean; query: QueryRecord | null }>({ visible: false, query: null });
  const [selectedAttend, setSelectedAttend] = useState<string>('P');
  const [adminRemark, setAdminRemark] = useState('');
  const [actioning, setActioning] = useState(false);

  const fetchQueries = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await staffApi.getAttendanceQueries({ comp_code: currentUser?.companyId || '' });
      if (res.success && res.data) {
        const list: QueryRecord[] = Array.isArray((res.data as any).results)
          ? (res.data as any).results
          : Array.isArray(res.data) ? res.data : [];
        setQueries(list);
      }
    } catch {}
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { fetchQueries(); }, []);

  // Derive unique units from query list
  const unitTabs = useMemo(() => {
    const map = new Map<string, string>();
    queries.forEach((q) => {
      const code = q.unit_code || '';
      if (code && !map.has(code)) map.set(code, q.unit_name || code);
    });
    return [{ code: 'ALL', name: isHindi ? 'सभी' : 'All' }, ...Array.from(map.entries()).map(([code, name]) => ({ code, name }))];
  }, [queries, isHindi]);

  const displayedList = useMemo(() => {
    return queries.filter((q) => {
      const unitMatch = activeUnit === 'ALL' || q.unit_code === activeUnit;
      const statusMatch = filterStatus === 'ALL' || q.status === filterStatus;
      return unitMatch && statusMatch;
    });
  }, [queries, activeUnit, filterStatus]);

  const handleAction = async (action: 'accept' | 'reject') => {
    if (!actionModal.query) return;
    setActioning(true);
    try {
      const res = await staffApi.actionAttendanceQuery(actionModal.query.id, {
        action,
        ...(action === 'accept' ? { attendance_status: selectedAttend } : {}),
        admin_remark: adminRemark.trim(),
      });
      if (res.success) {
        showToast({
          type: 'success',
          title: action === 'accept' ? (isHindi ? 'स्वीकृत' : 'Approved') : (isHindi ? 'अस्वीकृत' : 'Rejected'),
          message: (res.data as any)?.message || 'Done',
        });
        setActionModal({ visible: false, query: null });
        setAdminRemark('');
        fetchQueries(true);
      } else {
        const msg = typeof res.error === 'object' ? JSON.stringify(res.error) : res.error;
        showToast({ type: 'error', title: isHindi ? 'विफल' : 'Failed', message: msg || 'Error' });
      }
    } catch (e: any) {
      showToast({ type: 'error', title: isHindi ? 'त्रुटि' : 'Error', message: e?.message || 'Network error' });
    } finally { setActioning(false); }
  };

  const pendingCount = queries.filter(q => q.status === 'Pending').length;

  const renderCard = ({ item }: { item: QueryRecord }) => {
    const sc = STATUS_COLOR[item.status] || STATUS_COLOR.Pending;
    const isPending = item.status === 'Pending';
    return (
      <View style={{ backgroundColor: '#FFFFFF', borderRadius: ms(16), borderTopWidth: 3, borderTopColor: sc.dot, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: ms(10), overflow: 'hidden', ...shadows.sm }}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: ms(14), paddingTop: ms(12), paddingBottom: ms(8), gap: ms(10) }}>
          <View style={{ width: ms(38), height: ms(38), borderRadius: ms(12), backgroundColor: '#FCE8E8', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(198,40,40,0.14)' }}>
            <Ionicons name="person-outline" size={ms(18)} color="#C62828" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: fontSizes.sm, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
              {item.emp_name || item.emp_code}
            </Text>
            <Text style={{ fontSize: fontSizes.xxs + 1, color: '#64748B', marginTop: ms(2) }}>
              {item.emp_code}{item.unit_code ? ` • ${item.unit_code}` : ''}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(4), backgroundColor: sc.bg, paddingHorizontal: ms(8), paddingVertical: ms(3), borderRadius: ms(8) }}>
            <View style={{ width: ms(6), height: ms(6), borderRadius: ms(3), backgroundColor: sc.dot }} />
            <Text style={{ fontSize: fontSizes.xxs, fontWeight: '700', color: sc.text }}>{item.status}</Text>
          </View>
        </View>

        {/* Info grid */}
        <View style={{ backgroundColor: '#F8FAFC', marginHorizontal: ms(10), borderRadius: ms(10), borderWidth: 1, borderColor: '#EDF2F7', overflow: 'hidden' }}>
          {[
            { label: isHindi ? 'दिनांक' : 'Date', value: item.date },
            { label: isHindi ? 'समय' : 'Time', value: `${item.in_time?.slice(0,5)} → ${item.out_time?.slice(0,5)}` },
            { label: isHindi ? 'कारण' : 'Reason', value: item.reason },
            ...(item.approved_attendance_status ? [{ label: isHindi ? 'स्वीकृत' : 'Approved As', value: item.approved_attendance_status }] : []),
            ...(item.admin_remark ? [{ label: isHindi ? 'टिप्पणी' : 'Remark', value: item.admin_remark }] : []),
          ].map((row, idx) => (
            <View key={row.label} style={{ flexDirection: 'row', paddingHorizontal: ms(12), paddingVertical: ms(7), ...(idx > 0 ? { borderTopWidth: 1, borderTopColor: '#EDF2F7' } : {}) }}>
              <Text style={{ fontSize: fontSizes.xs, color: '#64748B', flex: 1 }}>{row.label}</Text>
              <Text style={{ fontSize: fontSizes.xs, color: '#0F172A', fontWeight: '600', maxWidth: '60%', textAlign: 'right' }} numberOfLines={2}>{row.value}</Text>
            </View>
          ))}
        </View>

        {/* Action button — only for Pending */}
        {isPending && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => { setActionModal({ visible: true, query: item }); setSelectedAttend('P'); setAdminRemark(''); }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ms(6), margin: ms(10), marginTop: ms(8), backgroundColor: '#C62828', borderRadius: ms(10), paddingVertical: ms(10) }}
          >
            <Ionicons name="checkmark-done-outline" size={ms(15)} color="#FFFFFF" />
            <Text style={{ fontSize: fontSizes.xs, fontWeight: '800', color: '#FFFFFF' }}>
              {isHindi ? 'समीक्षा करें' : 'Review'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <AppScreenContainer
      style={{ flex: 1, backgroundColor: '#F4F6F9' }}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'अटेंडेंस क्वेरी समीक्षा' : 'Attendance Query Review'}
          subtitle={pendingCount > 0 ? `${pendingCount} ${isHindi ? 'लंबित' : 'Pending'}` : (isHindi ? 'सभी निपटाई गईं' : 'All cleared')}
          onBack={goBack}
        />
      }
    >
      <View style={{ flex: 1 }}>
        {/* Unit tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: ms(44) }}
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingVertical: ms(6), gap: ms(6), flexDirection: 'row' }}>
          {unitTabs.map((u) => {
            const active = u.code === activeUnit;
            return (
              <TouchableOpacity key={u.code} onPress={() => setActiveUnit(u.code)} activeOpacity={0.8}
                style={{ paddingHorizontal: ms(12), paddingVertical: ms(5), borderRadius: ms(20), backgroundColor: active ? '#C62828' : '#FFFFFF', borderWidth: 1, borderColor: active ? '#C62828' : '#E2E8F0' }}>
                <Text style={{ fontSize: ms(11.5), fontWeight: '700', color: active ? '#FFFFFF' : '#4B5563' }}>{u.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Status filter row */}
        <View style={{ flexDirection: 'row', paddingHorizontal: spacing.md, gap: ms(6), marginBottom: ms(8), marginTop: ms(4) }}>
          {(['Pending', 'Approved', 'Rejected', 'ALL'] as const).map((s) => {
            const active = s === filterStatus;
            const sc = STATUS_COLOR[s] || { bg: '#F1F5F9', text: '#64748B', dot: '#94A3B8' };
            return (
              <TouchableOpacity key={s} onPress={() => setFilterStatus(s)} activeOpacity={0.8}
                style={{ flex: 1, alignItems: 'center', paddingVertical: ms(5), borderRadius: ms(8), backgroundColor: active ? (s === 'ALL' ? '#0F172A' : sc.bg) : '#FFFFFF', borderWidth: 1, borderColor: active ? (s === 'ALL' ? '#0F172A' : sc.dot) : '#E2E8F0' }}>
                <Text style={{ fontSize: ms(10), fontWeight: '800', color: active ? (s === 'ALL' ? '#FFFFFF' : sc.text) : '#64748B' }}>
                  {s === 'ALL' ? (isHindi ? 'सभी' : 'All') : s === 'Pending' ? (isHindi ? 'लंबित' : 'Pending') : s === 'Approved' ? (isHindi ? 'स्वीकृत' : 'Approved') : (isHindi ? 'अस्वीकृत' : 'Rejected')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color="#C62828" />
          </View>
        ) : (
          <FlatList
            data={displayedList}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderCard}
            contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: bottomInset + 40, paddingTop: ms(4) }}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchQueries(); }} colors={['#C62828']} tintColor="#C62828" />}
            ListEmptyComponent={
              <View style={{ paddingVertical: ms(60), alignItems: 'center' }}>
                <View style={{ width: ms(64), height: ms(64), borderRadius: ms(32), backgroundColor: '#FCE8E8', alignItems: 'center', justifyContent: 'center', marginBottom: ms(14) }}>
                  <Ionicons name="checkmark-done-circle-outline" size={ms(28)} color="#C62828" />
                </View>
                <Text style={{ fontSize: fontSizes.md, fontWeight: '800', color: '#0F172A', marginBottom: ms(4) }}>
                  {isHindi ? 'कोई क्वेरी नहीं' : 'No Queries'}
                </Text>
                <Text style={{ fontSize: fontSizes.xs, color: '#64748B', textAlign: 'center', paddingHorizontal: ms(30) }}>
                  {filterStatus === 'Pending' ? (isHindi ? 'सभी लंबित क्वेरी निपटा दी गई हैं।' : 'All pending queries are cleared.') : (isHindi ? 'इस फ़िल्टर में कोई रिकॉर्ड नहीं।' : 'No records for this filter.')}
                </Text>
              </View>
            }
          />
        )}
      </View>

      {/* Action modal */}
      <Modal visible={actionModal.visible} transparent animationType="slide" onRequestClose={() => setActionModal({ visible: false, query: null })}>
        <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: ms(24), borderTopRightRadius: ms(24), padding: spacing.md, paddingBottom: bottomInset + 20 }}>
            {/* Modal header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: ms(16) }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: fontSizes.md, fontWeight: '800', color: '#0F172A' }}>{isHindi ? 'क्वेरी की समीक्षा करें' : 'Review Query'}</Text>
                {actionModal.query && <Text style={{ fontSize: fontSizes.xs, color: '#64748B', marginTop: ms(2) }}>{actionModal.query.emp_name || actionModal.query.emp_code} • {actionModal.query.date}</Text>}
              </View>
              <TouchableOpacity onPress={() => setActionModal({ visible: false, query: null })}
                style={{ width: ms(30), height: ms(30), borderRadius: ms(15), backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={ms(16)} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Attendance status selector */}
            <Text style={{ fontSize: ms(12), fontWeight: '700', color: '#334155', marginBottom: ms(8) }}>{isHindi ? 'उपस्थिति स्थिति' : 'Mark Attendance As'}</Text>
            <View style={{ flexDirection: 'row', gap: ms(8), marginBottom: ms(14) }}>
              {ATTEND_OPTS.map((opt) => {
                const active = selectedAttend === opt.code;
                return (
                  <TouchableOpacity key={opt.code} onPress={() => setSelectedAttend(opt.code)} activeOpacity={0.8}
                    style={{ flex: 1, alignItems: 'center', paddingVertical: ms(10), borderRadius: ms(10), backgroundColor: active ? opt.bg : '#F8FAFC', borderWidth: 1.5, borderColor: active ? opt.color : '#E2E8F0' }}>
                    <Text style={{ fontSize: ms(13), fontWeight: '800', color: active ? opt.color : '#64748B' }}>{opt.code}</Text>
                    <Text style={{ fontSize: ms(10), fontWeight: '600', color: active ? opt.color : '#94A3B8', marginTop: ms(2) }}>{isHindi ? opt.labelHi : opt.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <AppTextInput label={isHindi ? 'एडमिन टिप्पणी (वैकल्पिक)' : 'Admin Remark (optional)'} placeholder={isHindi ? 'जैसे: ब्रांच मैनेजर से वेरीफाई किया' : 'e.g. Verified with branch manager'} value={adminRemark} onChangeText={setAdminRemark} iconLeft="ion:chatbubble-ellipses-outline" />

            {/* Accept / Reject buttons */}
            <View style={{ flexDirection: 'row', gap: ms(10), marginTop: ms(4) }}>
              <TouchableOpacity onPress={() => handleAction('reject')} disabled={actioning} activeOpacity={0.85}
                style={{ flex: 1, alignItems: 'center', paddingVertical: ms(13), borderRadius: ms(12), backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FECACA' }}>
                <Text style={{ fontSize: fontSizes.sm, fontWeight: '800', color: '#DC2626' }}>{isHindi ? 'अस्वीकार करें' : 'Reject'}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => handleAction('accept')} disabled={actioning} activeOpacity={0.85}
                style={{ flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ms(6), paddingVertical: ms(13), borderRadius: ms(12), backgroundColor: '#C62828', shadowColor: '#C62828', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4, opacity: actioning ? 0.7 : 1 }}>
                {actioning ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="checkmark-circle-outline" size={ms(16)} color="#FFFFFF" />}
                <Text style={{ fontSize: fontSizes.sm, fontWeight: '800', color: '#FFFFFF' }}>
                  {actioning ? (isHindi ? 'हो रहा है...' : 'Processing...') : (isHindi ? 'स्वीकृत करें' : 'Approve')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </AppScreenContainer>
  );
};
