import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, RefreshControl,
  ActivityIndicator, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {
  AppScreenContainer, AppHeader, AppTextInput, CustomAlertModal, DatePickerModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useAuthStore } from '../../../store/authStore';
import { staffApi } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { ms, spacing, borderRadius, fontSizes, shadows } from '../../../theme';
import { useTranslation } from '../../../i18n';

interface QueryRecord {
  id: number;
  date: string;
  in_time: string;
  out_time: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  approved_attendance_status?: string;
  admin_remark?: string;
  created_at: string;
}

const STATUS_COLOR: Record<string, { bg: string; text: string; icon: string }> = {
  Pending:  { bg: '#FEF3C7', text: '#B45309', icon: 'time-outline' },
  Approved: { bg: '#DCFCE7', text: '#15803D', icon: 'checkmark-circle-outline' },
  Rejected: { bg: '#FEE2E2', text: '#DC2626', icon: 'close-circle-outline' },
};

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

export const AttendanceQueryScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [tab, setTab] = useState<'submit' | 'history'>('submit');

  // Form state
  const [date, setDate]         = useState(todayISO());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [inTime, setInTime]     = useState('09:00');
  const [outTime, setOutTime]   = useState('18:00');
  const [reason, setReason]     = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors]     = useState<Record<string, string>>({});

  // History state
  const [history, setHistory]   = useState<QueryRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [alertConfig, setAlertConfig] = useState<{ visible: boolean; title: string; message: string; type: 'success'|'danger'|'info' }>({ visible: false, title: '', message: '', type: 'info' });

  const empCode = currentUser?.empCode || currentUser?.username || '';

  const fetchHistory = async (silent = false) => {
    if (!silent) setLoadingHistory(true);
    try {
      const res = await staffApi.getAttendanceQueries({ emp_code: empCode });
      if (res.success && res.data) {
        const list = Array.isArray((res.data as any).results) ? (res.data as any).results : Array.isArray(res.data) ? res.data : [];
        setHistory(list);
      }
    } catch {}
    finally { setLoadingHistory(false); setRefreshing(false); }
  };

  useEffect(() => { if (tab === 'history') fetchHistory(); }, [tab]);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!date.trim()) errs.date = isHindi ? 'दिनांक आवश्यक है' : 'Date is required';
    if (!inTime.trim()) errs.inTime = isHindi ? 'IN समय आवश्यक है' : 'In time required';
    if (!outTime.trim()) errs.outTime = isHindi ? 'OUT समय आवश्यक है' : 'Out time required';
    if (!reason.trim()) errs.reason = isHindi ? 'कारण आवश्यक है' : 'Reason is required';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setSubmitting(true);
    try {
      const res = await staffApi.submitAttendanceQuery({
        emp_code: empCode,
        date, in_time: inTime, out_time: outTime, reason,
        comp_code: currentUser?.companyId || '',
      });
      if (res.success) {
        showToast({ type: 'success', title: isHindi ? 'क्वेरी सबमिट हुई' : 'Query Submitted', message: isHindi ? 'आपकी अटेंडेंस क्वेरी एडमिन को भेज दी गई।' : 'Your attendance query has been sent to admin.' });
        setReason(''); setDate(todayISO()); setInTime('09:00'); setOutTime('18:00'); setErrors({});
        setTab('history'); fetchHistory(true);
      } else {
        const msg = typeof res.error === 'object' ? JSON.stringify(res.error) : res.error;
        setAlertConfig({ visible: true, title: isHindi ? 'सबमिट विफल' : 'Submit Failed', message: msg || 'Error', type: 'danger' });
      }
    } catch (e: any) {
      setAlertConfig({ visible: true, title: isHindi ? 'त्रुटि' : 'Error', message: e?.message || 'Network error', type: 'danger' });
    } finally { setSubmitting(false); }
  };

  return (
    <AppScreenContainer
      style={{ flex: 1, backgroundColor: '#F4F6F9' }}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'अटेंडेंस क्वेरी' : 'Attendance Query'}
          subtitle={isHindi ? 'अनुपस्थित पंच का अनुरोध करें' : 'Request for missed punch correction'}
          onBack={goBack}
        />
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); if (tab === 'history') fetchHistory(); else setRefreshing(false); }} colors={['#C62828']} tintColor="#C62828" />}
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: bottomInset + 40 }}
      >
        {/* Tab switcher */}
        <View style={{ flexDirection: 'row', backgroundColor: '#FFF5F5', borderWidth: 1, borderColor: 'rgba(198,40,40,0.16)', borderRadius: ms(14), padding: ms(3), marginBottom: ms(16) }}>
          {(['submit', 'history'] as const).map((t) => (
            <TouchableOpacity key={t} onPress={() => setTab(t)} activeOpacity={0.8}
              style={{ flex: 1, alignItems: 'center', paddingVertical: ms(8), borderRadius: ms(11), backgroundColor: tab === t ? '#C62828' : 'transparent' }}>
              <Text style={{ fontSize: ms(12.5), fontWeight: '700', color: tab === t ? '#FFFFFF' : '#4B5563' }}>
                {t === 'submit' ? (isHindi ? 'क्वेरी सबमिट करें' : 'Submit Query') : (isHindi ? 'मेरी क्वेरी' : 'My Queries')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── SUBMIT FORM ── */}
        {tab === 'submit' && (
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: ms(20), borderTopWidth: 3.5, borderTopColor: '#C62828', borderWidth: 1, borderColor: '#E2E8F0', padding: ms(16), shadowColor: '#0F172A', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.07, shadowRadius: 12, elevation: 3 }}>
            {/* Card header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(10), marginBottom: ms(16), paddingBottom: ms(12), borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
              <View style={{ width: ms(38), height: ms(38), borderRadius: ms(12), backgroundColor: '#FCE8E8', borderWidth: 1, borderColor: 'rgba(198,40,40,0.18)', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="calendar-outline" size={ms(18)} color="#C62828" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: fontSizes.sm, fontWeight: '800', color: '#0F172A' }}>{isHindi ? 'पंच सुधार अनुरोध' : 'Punch Correction Request'}</Text>
                <Text style={{ fontSize: fontSizes.xxs + 1, color: '#64748B', marginTop: ms(1) }}>{isHindi ? 'दिनांक, समय और कारण भरें' : 'Fill date, time and reason'}</Text>
              </View>
            </View>

            <View style={{ marginBottom: ms(12) }}>
              <Text style={{ fontSize: fontSizes.xs, fontWeight: '700', color: '#334155', marginBottom: ms(6) }}>
                {isHindi ? 'दिनांक *' : 'Date *'}
              </Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setShowDatePicker(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: errors.date ? '#EF4444' : '#E2E8F0',
                  borderRadius: ms(12),
                  backgroundColor: '#FFFFFF',
                  paddingHorizontal: ms(12),
                  height: ms(46),
                  gap: ms(10),
                }}
              >
                <Ionicons name="calendar-outline" size={ms(18)} color="#64748B" />
                <Text style={{ flex: 1, fontSize: fontSizes.sm, color: date ? '#0F172A' : '#94A3B8', fontWeight: '500' }}>
                  {date || 'YYYY-MM-DD'}
                </Text>
                <Ionicons name="chevron-down" size={ms(16)} color="#94A3B8" />
              </TouchableOpacity>
              {errors.date ? (
                <Text style={{ fontSize: fontSizes.xxs + 1, color: '#EF4444', marginTop: ms(4) }}>{errors.date}</Text>
              ) : null}
            </View>
            <DatePickerModal
              visible={showDatePicker}
              onClose={() => setShowDatePicker(false)}
              initialDate={date}
              title={isHindi ? 'दिनांक चुनें' : 'Select Date'}
              minYear={2020}
              maxYear={new Date().getFullYear() + 1}
              onSelect={(_formatted, selectedDate) => {
                const iso = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`;
                setDate(iso);
                if (errors.date) setErrors(p => ({ ...p, date: '' }));
                setShowDatePicker(false);
              }}
            />
            <View style={{ flexDirection: 'row', gap: ms(10) }}>
              <View style={{ flex: 1 }}>
                <AppTextInput label={isHindi ? 'IN समय (HH:MM) *' : 'In Time (HH:MM) *'} placeholder="09:00" value={inTime} onChangeText={(v) => { setInTime(v); if (errors.inTime) setErrors(p => ({ ...p, inTime: '' })); }} iconLeft="ion:log-in-outline" keyboardType="numbers-and-punctuation" error={errors.inTime} />
              </View>
              <View style={{ flex: 1 }}>
                <AppTextInput label={isHindi ? 'OUT समय (HH:MM) *' : 'Out Time (HH:MM) *'} placeholder="18:00" value={outTime} onChangeText={(v) => { setOutTime(v); if (errors.outTime) setErrors(p => ({ ...p, outTime: '' })); }} iconLeft="ion:log-out-outline" keyboardType="numbers-and-punctuation" error={errors.outTime} />
              </View>
            </View>
            <AppTextInput label={isHindi ? 'कारण *' : 'Reason *'} placeholder={isHindi ? 'जैसे: बैटरी खत्म हो गई थी' : 'e.g. Device battery was dead'} value={reason} onChangeText={(v) => { setReason(v); if (errors.reason) setErrors(p => ({ ...p, reason: '' })); }} iconLeft="ion:chatbubble-outline" error={errors.reason} multiline />

            <TouchableOpacity onPress={handleSubmit} disabled={submitting} activeOpacity={0.85}
              style={{ marginTop: ms(6), backgroundColor: '#C62828', borderRadius: ms(14), paddingVertical: ms(14), alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: ms(8), shadowColor: '#C62828', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4, opacity: submitting ? 0.7 : 1 }}>
              {submitting ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="send-outline" size={ms(16)} color="#FFFFFF" />}
              <Text style={{ color: '#FFFFFF', fontSize: fontSizes.sm, fontWeight: '800' }}>
                {submitting ? (isHindi ? 'भेज रहे हैं...' : 'Submitting...') : (isHindi ? 'क्वेरी भेजें' : 'Submit Query')}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── HISTORY ── */}
        {tab === 'history' && (
          <>
            {loadingHistory ? (
              <View style={{ paddingVertical: ms(60), alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#C62828" />
              </View>
            ) : history.length === 0 ? (
              <View style={{ paddingVertical: ms(60), alignItems: 'center' }}>
                <View style={{ width: ms(64), height: ms(64), borderRadius: ms(32), backgroundColor: '#FCE8E8', alignItems: 'center', justifyContent: 'center', marginBottom: ms(14) }}>
                  <Ionicons name="document-text-outline" size={ms(28)} color="#C62828" />
                </View>
                <Text style={{ fontSize: fontSizes.md, fontWeight: '800', color: '#0F172A', marginBottom: ms(4) }}>{isHindi ? 'कोई क्वेरी नहीं' : 'No Queries Yet'}</Text>
                <Text style={{ fontSize: fontSizes.xs, color: '#64748B', textAlign: 'center', paddingHorizontal: ms(30) }}>{isHindi ? 'पहली अटेंडेंस क्वेरी सबमिट करें।' : 'Submit your first attendance query.'}</Text>
              </View>
            ) : (
              history.map((item) => {
                const sc = STATUS_COLOR[item.status] || STATUS_COLOR.Pending;
                return (
                  <View key={item.id} style={{ backgroundColor: '#FFFFFF', borderRadius: ms(16), borderTopWidth: 3, borderTopColor: item.status === 'Approved' ? '#16A34A' : item.status === 'Rejected' ? '#DC2626' : '#F59E0B', borderWidth: 1, borderColor: '#E2E8F0', marginBottom: ms(10), overflow: 'hidden', ...shadows.sm }}>
                    {/* Top row */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: ms(14), paddingTop: ms(12), paddingBottom: ms(8), gap: ms(10) }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: fontSizes.sm, fontWeight: '800', color: '#0F172A' }}>{item.date}</Text>
                        <Text style={{ fontSize: fontSizes.xs, color: '#64748B', marginTop: ms(2) }}>{isHindi ? 'IN' : 'In'}: {item.in_time?.slice(0,5)} → {isHindi ? 'OUT' : 'Out'}: {item.out_time?.slice(0,5)}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(4), backgroundColor: sc.bg, paddingHorizontal: ms(8), paddingVertical: ms(3), borderRadius: ms(8) }}>
                        <Ionicons name={sc.icon} size={ms(12)} color={sc.text} />
                        <Text style={{ fontSize: fontSizes.xxs, fontWeight: '700', color: sc.text }}>{item.status}</Text>
                      </View>
                    </View>
                    {/* Info rows */}
                    <View style={{ backgroundColor: '#F8FAFC', marginHorizontal: ms(10), marginBottom: ms(10), borderRadius: ms(10), borderWidth: 1, borderColor: '#EDF2F7', overflow: 'hidden' }}>
                      <View style={{ flexDirection: 'row', paddingHorizontal: ms(12), paddingVertical: ms(7) }}>
                        <Text style={{ fontSize: fontSizes.xs, color: '#64748B', flex: 1 }}>{isHindi ? 'कारण' : 'Reason'}</Text>
                        <Text style={{ fontSize: fontSizes.xs, color: '#0F172A', fontWeight: '600', maxWidth: '65%', textAlign: 'right' }} numberOfLines={2}>{item.reason}</Text>
                      </View>
                      {item.approved_attendance_status ? (
                        <View style={{ flexDirection: 'row', paddingHorizontal: ms(12), paddingVertical: ms(7), borderTopWidth: 1, borderTopColor: '#EDF2F7' }}>
                          <Text style={{ fontSize: fontSizes.xs, color: '#64748B', flex: 1 }}>{isHindi ? 'स्वीकृत स्थिति' : 'Approved As'}</Text>
                          <Text style={{ fontSize: fontSizes.xs, color: '#16A34A', fontWeight: '700' }}>{item.approved_attendance_status}</Text>
                        </View>
                      ) : null}
                      {item.admin_remark ? (
                        <View style={{ flexDirection: 'row', paddingHorizontal: ms(12), paddingVertical: ms(7), borderTopWidth: 1, borderTopColor: '#EDF2F7' }}>
                          <Text style={{ fontSize: fontSizes.xs, color: '#64748B', flex: 1 }}>{isHindi ? 'एडमिन टिप्पणी' : 'Admin Remark'}</Text>
                          <Text style={{ fontSize: fontSizes.xs, color: '#0F172A', fontWeight: '600', maxWidth: '60%', textAlign: 'right' }} numberOfLines={2}>{item.admin_remark}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={[{ text: 'OK', style: 'default', onPress: () => setAlertConfig(p => ({ ...p, visible: false })) }]}
        onClose={() => setAlertConfig(p => ({ ...p, visible: false }))}
      />
    </AppScreenContainer>
  );
};
