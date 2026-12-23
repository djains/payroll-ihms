import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './LeaveApplyScreen.styles';
import { AppScreenContainer, AppHeader, AppButton, AppTextInput, CustomAlertModal, CustomAlertButton, DatePickerModal } from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { ms } from '../../../theme/responsive';
import { staffApi } from '../../../api';
import { useTranslation } from '../../../i18n';
import { parseFlexibleDate } from '../../../utils/dateUtils';

interface LeaveBalanceItem {
  abbreviation: string;
  leave_name: string;
  max_no_of_leave: string;
  balance_leave: string;
  carry_forward?: string;
}

interface LeaveHistoryItem {
  leave_id: number;
  leave_type: string;
  leave_reason: string;
  from_date: string;
  to_date: string;
  no_of_days: string;
  leave_status: string;
  leave_apply_date: string;
  reporing_to?: string;
  manager?: string;
}

const LEAVE_TYPES = [
  { label: 'Casual Leave', labelHi: 'आकस्मिक अवकाश', shortHi: 'आकस्मिक', code: 'CL', color: '#2563EB' },
  { label: 'Sick Leave', labelHi: 'बीमारी अवकाश', shortHi: 'बीमारी', code: 'SL', color: '#D97706' },
  { label: 'Paid Leave', labelHi: 'सवेतन अवकाश', shortHi: 'सवेतन', code: 'PL', color: '#16A34A' },
];

export const LeaveApplyScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const [activeTab, setActiveTab] = useState<'APPLY' | 'HISTORY'>('APPLY');
  const [selectedType, setSelectedType] = useState<string>('CL');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  });
  const [endDate, setEndDate] = useState<string>(() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  });
  const [reportingOfficer, setReportingOfficer] = useState<string>('Company Admin');
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Custom Global Alert Card Modal State
  const [datePickerField, setDatePickerField] = useState<'start' | 'end' | null>(null);
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    title: string;
    message?: string;
    type?: 'info' | 'warning' | 'success' | 'danger';
    buttons?: CustomAlertButton[];
  }>({
    visible: false,
    title: '',
  });

  const showAlert = (
    title: string,
    message?: string,
    type: 'info' | 'warning' | 'success' | 'danger' = 'info',
    buttons?: CustomAlertButton[]
  ) => {
    setAlertConfig({
      visible: true,
      title,
      message,
      type,
      buttons: buttons || [
        {
          text: isHindi ? 'ठीक है' : 'OK',
          onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
        },
      ],
    });
  };

  // Leave balances from SQL
  const [leaveBalances, setLeaveBalances] = useState<Record<string, LeaveBalanceItem>>({});

  const [historyList, setHistoryList] = useState<LeaveHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const { goBack } = useNavigation();
  const brandColor = colors.primary; // app theme (crimson)

  // 1. Fetch live leave balances and allowed quota from SQL
  const fetchBalances = async () => {
    try {
      const res = await staffApi.getLeaveBalances();
      if (res.success && res.data) {
        const results = (res.data as any).results || res.data;
        if (Array.isArray(results)) {
          const mapped: Record<string, LeaveBalanceItem> = {};
          results.forEach((r: any) => {
            if (r.abbreviation) {
              mapped[r.abbreviation] = r;
            }
          });
          setLeaveBalances(mapped);
        } else {
          setLeaveBalances({});
        }
        const mgr = String((res.data as any).manager || '').trim();
        setReportingOfficer(mgr || 'Company Admin');
      }
    } catch (err) {
      console.warn('Could not load leave balances from backend:', err);
    }
  };

  // 2. Fetch employee's submitted leave applications history from SQL
  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await staffApi.getLeaveApplications();
      if (res.success && res.data) {
        const list = (res.data as any).results || res.data;
        if (Array.isArray(list)) {
          setHistoryList(list);
        }
      }
    } catch (err) {
      console.warn('Could not load leave history from backend:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchBalances();
    fetchHistory();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchBalances(), fetchHistory()]);
    setRefreshing(false);
  };

  // Calculate live breakdown & remaining days from SQL leave_transaction table
  const { summary, breakdown } = useMemo(() => {
    const isMatchingType = (historyType: string, targetCode: string) => {
      const t = (historyType || '').toUpperCase();
      if (targetCode === 'CL') return t.includes('CL') || t.includes('CASUAL');
      if (targetCode === 'SL') return t.includes('SL') || t.includes('SICK');
      if (targetCode === 'PL') return t.includes('PL') || t.includes('PAID');
      return false;
    };

    let totalQuota = 0;
    let totalApproved = 0;
    let totalPending = 0;

    const breakdownData: Record<string, { quota: number; approved: number; pending: number; remaining: number }> = {};

    ['CL', 'SL', 'PL'].forEach((code) => {
      const baseQuota = parseInt(leaveBalances[code]?.max_no_of_leave || '0', 10) || 0;

      const approvedForCode = historyList
        .filter((item) => (item.leave_status || '').toUpperCase() === 'APPROVED' && isMatchingType(item.leave_type, code))
        .reduce((sum, item) => sum + (parseFloat(item.no_of_days) || 1), 0);

      const pendingForCode = historyList
        .filter((item) => (item.leave_status || '').toUpperCase() === 'PENDING' && isMatchingType(item.leave_type, code))
        .reduce((sum, item) => sum + (parseFloat(item.no_of_days) || 1), 0);

      const remainingForCode = Math.max(0, baseQuota - approvedForCode);

      breakdownData[code] = {
        quota: baseQuota,
        approved: approvedForCode,
        pending: pendingForCode,
        remaining: remainingForCode,
      };

      totalQuota += baseQuota;
      totalApproved += approvedForCode;
      totalPending += pendingForCode;
    });

    const totalRemaining = Math.max(0, totalQuota - totalApproved);

    return {
      summary: {
        totalQuota,
        totalApproved,
        totalPending,
        totalRemaining,
      },
      breakdown: breakdownData,
    };
  }, [leaveBalances, historyList]);

  const currentSelection = breakdown[selectedType] || { quota: 0, approved: 0, pending: 0, remaining: 0 };
  const maxAllowed = currentSelection.quota;
  const balRemaining = currentSelection.remaining;

  const handleSubmitLeave = async () => {
    const parsedStart = parseFlexibleDate(startDate);
    const parsedEnd = parseFlexibleDate(endDate);
    if (!parsedStart || !parsedEnd) {
      showAlert(
        isHindi ? 'अमान्य तिथि' : 'Invalid Date',
        isHindi
          ? 'कृपया DD/MM/YYYY प्रारूप में मान्य प्रारंभ और समाप्ति तिथि दर्ज करें।'
          : 'Please enter valid Start and End dates (DD/MM/YYYY).',
        'warning'
      );
      return;
    }
    if (parsedEnd.getTime() < parsedStart.getTime()) {
      showAlert(
        isHindi ? 'तिथि सीमा त्रुटि' : 'Invalid Date Range',
        isHindi
          ? 'समाप्ति तिथि प्रारंभ तिथि से पहले नहीं हो सकती।'
          : 'End Date cannot be earlier than Start Date.',
        'warning'
      );
      return;
    }

    if (!reason.trim()) {
      showAlert(
        isHindi ? 'कारण आवश्यक है' : 'Reason Required',
        isHindi ? 'कृपया अपने अवकाश अनुरोध का कारण बताएं।' : 'Please provide a reason for your leave request.',
        'warning'
      );
      return;
    }

    const formatDate = (d: string) => {
      const parts = d.split('/');
      if (parts.length === 3) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
      return d;
    };

    setSubmitting(true);
    try {
      const res = await staffApi.applyLeave({
        leave_type: selectedType,
        from_date: formatDate(startDate),
        to_date: formatDate(endDate),
        leave_reason: reason.trim(),
      });

      if (res.success) {
        setReason('');
        // Refresh balance and history from SQL
        fetchBalances();
        fetchHistory();
        showAlert(
          isHindi ? 'अवकाश अनुरोध सबमिट किया गया' : 'Leave Request Submitted',
          isHindi
            ? `${selectedType} अनुरोध स्वीकृति के लिए सफलतापूर्वक सबमिट किया गया।`
            : `${selectedType} request submitted successfully for approval.`,
          'success',
          [
            {
              text: isHindi ? 'इतिहास देखें' : 'View History',
              onPress: () => {
                setAlertConfig((prev) => ({ ...prev, visible: false }));
                setActiveTab('HISTORY');
              },
            },
          ]
        );
      } else {
        showAlert(
          isHindi ? 'सबमिट विफल' : 'Submission Failed',
          res.error ||
            (isHindi
              ? 'अवकाश अनुरोध सबमिट नहीं हो सका। कृपया पुनः प्रयास करें।'
              : 'Could not submit leave request. Please try again.'),
          'danger',
          [
            {
              text: isHindi ? 'ठीक है' : 'OK',
              onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
            },
          ]
        );
      }
    } catch (e: any) {
      showAlert(
        isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        e?.message ||
          (isHindi
            ? 'सर्वर से संपर्क नहीं हो सका। कृपया इंटरनेट जांचें।'
            : 'Unable to reach server. Please check your connection and try again.'),
        'danger',
        [
          {
            text: isHindi ? 'ठीक है' : 'OK',
            onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
          },
        ]
      );
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusColor = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s.includes('APPROV')) return { bg: '#DCFCE7', text: '#15803D' };
    if (s.includes('REJECT') || s.includes('CANCEL')) return { bg: '#FEE2E2', text: '#B91C1C' };
    return { bg: '#FEF3C7', text: '#B45309' };
  };

  const getDisplayStatus = (status?: string) => {
    const s = (status || '').toUpperCase();
    if (s.includes('APPROV')) return isHindi ? 'स्वीकृत' : status || 'Approved';
    if (s.includes('REJECT')) return isHindi ? 'अस्वीकृत' : status || 'Rejected';
    if (s.includes('CANCEL')) return isHindi ? 'रद्द' : status || 'Cancelled';
    return isHindi ? 'लंबित' : status || 'Pending';
  };

  const selectedLeaveMeta = LEAVE_TYPES.find((t) => t.code === selectedType);

  return (
    <AppScreenContainer
      scrollable
      header={
        <AppHeader
          title={isHindi ? 'अवकाश शेष और आवेदन' : 'Leave Balance & Apply'}
          subtitle={isHindi ? 'वार्षिक कोटा और रिकॉर्ड' : 'Annual Quota & Records'}
          onBack={goBack}
        />
      }
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* Segmented Top Tabs */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'APPLY' && styles.tabBtnActive]}
          onPress={() => setActiveTab('APPLY')}
          activeOpacity={0.75}
        >
          <Text style={[styles.tabText, activeTab === 'APPLY' && styles.tabTextActive]}>
            {isHindi ? 'अवकाश आवेदन' : 'Apply Leave'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'HISTORY' && styles.tabBtnActive]}
          onPress={() => setActiveTab('HISTORY')}
          activeOpacity={0.75}
        >
          <Text style={[styles.tabText, activeTab === 'HISTORY' && styles.tabTextActive]}>
            {isHindi ? `इतिहास (${historyList.length})` : `History (${historyList.length})`}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Hero Summary Card: Exactly 5 Days Remaining out of 6 Annual Quota */}
      <View style={styles.heroCard}>
        <View style={styles.heroHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(8), flex: 1, marginRight: ms(8) }}>
            <View style={{ width: ms(32), height: ms(32), borderRadius: ms(10), backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: 'rgba(198,40,40,0.18)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Ionicons name="calendar-outline" size={ms(16)} color={colors.primary} />
            </View>
            <Text style={[styles.heroHeaderLabel, { flexShrink: 1 }]} numberOfLines={2}>
              {isHindi ? 'कुल शेष अवकाश' : 'Total Remaining Balance'}
            </Text>
          </View>
          <View style={[styles.heroBadge, { flexShrink: 0 }]}>
            <Text style={styles.heroBadgeText} numberOfLines={1}>
              {isHindi ? `वार्षिक कोटा: ${summary.totalQuota} दिन` : `Quota: ${summary.totalQuota} Days`}
            </Text>
          </View>
        </View>

        <View style={styles.heroMainRow}>
          <Text style={styles.heroDaysVal}>{summary.totalRemaining}</Text>
          <Text style={styles.heroDaysSub}>
            {isHindi ? 'आवेदन के लिए शेष दिन' : 'Days Left to Apply'}
          </Text>
        </View>
      </View>

      {/* 3-Column Quota Breakdown Cards (Casual, Sick, Paid) */}
      <View style={styles.quotaGrid}>
        <View style={styles.quotaCard}>
          <View style={{ width: ms(30), height: ms(30), borderRadius: ms(10), backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center', marginBottom: ms(6) }}>
            <Ionicons name="sunny-outline" size={ms(15)} color="#2563EB" />
          </View>
          <Text style={styles.quotaTitle} numberOfLines={1} adjustsFontSizeToFit>{isHindi ? 'आकस्मिक (CL)' : 'Casual (CL)'}</Text>
          <Text style={[styles.quotaVal, { color: '#2563EB' }]} numberOfLines={1} adjustsFontSizeToFit>
            {breakdown['CL']?.remaining ?? 0} / {breakdown['CL']?.quota ?? 0}
          </Text>
          <Text style={styles.quotaSub} numberOfLines={1}>{isHindi ? 'दिन शेष' : 'Days Left'}</Text>
        </View>

        <View style={styles.quotaCard}>
          <View style={{ width: ms(30), height: ms(30), borderRadius: ms(10), backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center', marginBottom: ms(6) }}>
            <Ionicons name="medkit-outline" size={ms(15)} color="#D97706" />
          </View>
          <Text style={styles.quotaTitle} numberOfLines={1} adjustsFontSizeToFit>{isHindi ? 'बीमारी (SL)' : 'Sick (SL)'}</Text>
          <Text style={[styles.quotaVal, { color: '#D97706' }]} numberOfLines={1} adjustsFontSizeToFit>
            {breakdown['SL']?.remaining ?? 0} / {breakdown['SL']?.quota ?? 0}
          </Text>
          <Text style={styles.quotaSub} numberOfLines={1}>{isHindi ? 'दिन शेष' : 'Days Left'}</Text>
        </View>

        <View style={styles.quotaCard}>
          <View style={{ width: ms(30), height: ms(30), borderRadius: ms(10), backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center', marginBottom: ms(6) }}>
            <Ionicons name="wallet-outline" size={ms(15)} color="#16A34A" />
          </View>
          <Text style={styles.quotaTitle} numberOfLines={1} adjustsFontSizeToFit>{isHindi ? 'सवेतन (PL)' : 'Paid (PL)'}</Text>
          <Text style={[styles.quotaVal, { color: '#16A34A' }]} numberOfLines={1} adjustsFontSizeToFit>
            {breakdown['PL']?.remaining ?? 0} / {breakdown['PL']?.quota ?? 0}
          </Text>
          <Text style={styles.quotaSub} numberOfLines={1}>{isHindi ? 'दिन शेष' : 'Days Left'}</Text>
        </View>
      </View>

      {activeTab === 'APPLY' ? (
        <View style={styles.card}>
          {/* Selected Leave Quota Context Banner */}
          <View style={styles.balanceBox}>
            <View style={{ flex: 1, marginRight: ms(8) }}>
              <Text style={styles.balanceLabel} numberOfLines={1} adjustsFontSizeToFit>
                {isHindi
                  ? `${selectedLeaveMeta?.labelHi || selectedType} कोटा`
                  : `${selectedLeaveMeta?.label || selectedType} Quota`}
              </Text>
              <Text style={styles.balanceSub} numberOfLines={2}>
                {isHindi
                  ? `इस वर्ष ${maxAllowed} में से ${balRemaining} दिन उपलब्ध`
                  : `${balRemaining} of ${maxAllowed} Days Available this Year`}
              </Text>
            </View>
            <View style={[styles.quotaBadge, { flexShrink: 0 }]}>
              <Text style={[styles.balanceVal, { color: brandColor }]} numberOfLines={1} adjustsFontSizeToFit>
                {isHindi ? `${balRemaining} दिन शेष` : `${balRemaining} Left`}
              </Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>{isHindi ? 'अवकाश प्रकार चुनें' : 'SELECT LEAVE TYPE'}</Text>
          <View style={styles.typeRow}>
            {LEAVE_TYPES.map((lt) => {
              const isSelected = selectedType === lt.code;
              const rem = breakdown[lt.code]?.remaining ?? 2;
              return (
                <TouchableOpacity
                  key={lt.code}
                  onPress={() => setSelectedType(lt.code)}
                  style={[styles.typeBtn, isSelected && { backgroundColor: brandColor, borderColor: brandColor }]}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[styles.typeText, isSelected && styles.typeTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {isHindi ? lt.shortHi : lt.label.split(' ')[0]} ({lt.code})
                  </Text>
                  <View style={[styles.typePill, isSelected && styles.typePillActive]}>
                    <Text
                      style={[styles.typePillText, isSelected && styles.typePillTextActive]}
                      numberOfLines={1}
                    >
                      {isHindi ? `${rem} शेष` : `${rem} left`}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          <AppTextInput
            label={isHindi ? 'रिपोर्टिंग अधिकारी' : 'Reporting Officer'}
            value={reportingOfficer}
            editable={false}
            iconLeft="ion:person-outline"
          />

          <View style={{ marginBottom: ms(12) }}>
            <Text style={{ fontSize: ms(12), fontWeight: '700', color: colors.textSecondary, marginBottom: ms(6) }}>
              {isHindi ? 'प्रारंभ तिथि' : 'Start Date'}
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setDatePickerField('start')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: ms(12),
                backgroundColor: colors.surface,
                paddingHorizontal: ms(12),
                height: ms(46),
                gap: ms(10),
              }}
            >
              <Ionicons name="calendar-outline" size={ms(18)} color={colors.textSecondary} />
              <Text style={{ flex: 1, fontSize: ms(14), color: startDate ? colors.textPrimary : colors.textMuted, fontWeight: '500' }}>
                {startDate || 'DD/MM/YYYY'}
              </Text>
              <Ionicons name="chevron-down" size={ms(16)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={{ marginBottom: ms(12) }}>
            <Text style={{ fontSize: ms(12), fontWeight: '700', color: colors.textSecondary, marginBottom: ms(6) }}>
              {isHindi ? 'समाप्ति तिथि' : 'End Date'}
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setDatePickerField('end')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: ms(12),
                backgroundColor: colors.surface,
                paddingHorizontal: ms(12),
                height: ms(46),
                gap: ms(10),
              }}
            >
              <Ionicons name="calendar-outline" size={ms(18)} color={colors.textSecondary} />
              <Text style={{ flex: 1, fontSize: ms(14), color: endDate ? colors.textPrimary : colors.textMuted, fontWeight: '500' }}>
                {endDate || 'DD/MM/YYYY'}
              </Text>
              <Ionicons name="chevron-down" size={ms(16)} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <DatePickerModal
            visible={datePickerField !== null}
            onClose={() => setDatePickerField(null)}
            initialDate={datePickerField === 'end' ? endDate : startDate}
            title={
              datePickerField === 'end'
                ? (isHindi ? 'समाप्ति तिथि चुनें' : 'Select End Date')
                : (isHindi ? 'प्रारंभ तिथि चुनें' : 'Select Start Date')
            }
            minYear={new Date().getFullYear() - 1}
            maxYear={new Date().getFullYear() + 2}
            onSelect={(_formatted, selectedDate) => {
              const ddmmyyyy = `${String(selectedDate.getDate()).padStart(2, '0')}/${String(selectedDate.getMonth() + 1).padStart(2, '0')}/${selectedDate.getFullYear()}`;
              if (datePickerField === 'start') {
                setStartDate(ddmmyyyy);
              } else if (datePickerField === 'end') {
                setEndDate(ddmmyyyy);
              }
              setDatePickerField(null);
            }}
          />

          <AppTextInput
            label={isHindi ? 'अवकाश का कारण' : 'Reason for Leave'}
            placeholder={isHindi ? 'उदा. गृहनगर में पारिवारिक समारोह में शामिल होना' : 'e.g. Attending family function in hometown'}
            value={reason}
            onChangeText={setReason}
            iconLeft="ion:document-text-outline"
            multiline
          />

          <AppButton
            title={
              submitting
                ? (isHindi ? 'सबमिट हो रहा है...' : 'Submitting...')
                : (isHindi ? 'अवकाश अनुरोध सबमिट करें' : 'Submit Leave Request')
            }
            onPress={handleSubmitLeave}
            iconLeft="ion:paper-plane-outline"
            style={styles.submitBtn}
            customColor={brandColor}
            disabled={submitting}
          />
        </View>
      ) : (
        /* Leave History Tab */
        <View style={styles.historyList}>
          {loadingHistory ? (
            <View style={{ paddingVertical: 40, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={{ marginTop: 8, fontSize: 12, color: colors.textSecondary }}>
                {isHindi ? 'अवकाश लेनदेन लोड हो रहे हैं...' : 'Loading leave transactions...'}
              </Text>
            </View>
          ) : historyList.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>📝</Text>
              <Text style={styles.emptyTitle}>
                {isHindi ? 'अभी तक कोई अवकाश आवेदन नहीं' : 'No Leave Applications Yet'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {isHindi
                  ? 'सबमिट किए गए अवकाश अनुरोध और स्वीकृतियां यहां दिखाई देंगी।'
                  : 'Submitted leave requests and approvals will appear here.'}
              </Text>
            </View>
          ) : (
            historyList.map((item) => {
              const stStyle = getStatusColor(item.leave_status);
              return (
                <View key={item.leave_id} style={styles.historyCard}>
                  <View style={styles.historyHeader}>
                    <View style={styles.historyTypeBadge}>
                      <Text style={styles.historyTypeText}>{item.leave_type}</Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: stStyle.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: stStyle.text }]}>
                        {getDisplayStatus(item.leave_status)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.historyDateRow}>
                    <Text style={styles.historyDatesText}>
                      {item.from_date} ➔ {item.to_date}
                    </Text>
                    <View style={styles.historyDaysPill}>
                      <Text style={styles.historyDaysText}>
                        {item.no_of_days} {isHindi ? 'दिन' : 'Day(s)'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.historyReasonText}>
                    💬 {isHindi ? 'कारण' : 'Reason'}: {item.leave_reason || (isHindi ? 'व्यक्तिगत कार्य' : 'Personal Work')}
                  </Text>

                  <View style={styles.historyFooter}>
                    <Text style={styles.historyFooterText}>
                      {isHindi ? 'भेजा गया' : 'Routed to'}: {item.reporing_to || item.manager || (isHindi ? 'प्रबंधक' : 'Manager')}
                    </Text>
                    <Text style={styles.historyFooterText}>
                      {isHindi ? 'आईडी' : 'ID'}: #{item.leave_id}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      )}

      {/* Global Custom Alert Modal Card */}
      <CustomAlertModal
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        type={alertConfig.type}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig((prev) => ({ ...prev, visible: false }))}
      />
    </AppScreenContainer>
  );
};
