import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Modal,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './LeaveApprovalScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  CustomAlertModal,
  CustomAlertButton,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { staffApi, superadminApi, BackendUnit, apiClient, API_ENDPOINTS } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { useTranslation } from '../../../i18n';

interface LeaveApplicationItem {
  leave_id: number;
  comp_code?: string;
  emp_code: string;
  emp_name?: string;
  leave_type: string;
  leave_reason?: string;
  from_date: string;
  to_date: string;
  no_of_days: string | number;
  max_no_of_leave?: string;
  leave_status: string; // 'Pending' | 'Approved' | 'Rejected'
  status_comment?: string;
  leave_apply_date?: string;
  leave_approved_date?: string;
  reporing_to?: string;
  manager?: string;
  unit_code?: string;
}

export const LeaveApprovalScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { goBack } = useNavigation();

  const [applications, setApplications] = useState<LeaveApplicationItem[]>([]);
  const [units, setUnits] = useState<BackendUnit[]>([]);
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('ALL');
  const [empUnitMap, setEmpUnitMap] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');

  // Action states
  const [actionInProgressId, setActionInProgressId] = useState<number | null>(null);

  // Custom Global Alert State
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

  // Reject Modal State
  const [rejectModalVisible, setRejectModalVisible] = useState<boolean>(false);
  const [rejectingItem, setRejectingItem] = useState<LeaveApplicationItem | null>(null);
  const [rejectComment, setRejectComment] = useState<string>('');
  const [unitDropdownOpen, setUnitDropdownOpen] = useState<boolean>(false);
  const [unitDropdownSearch, setUnitDropdownSearch] = useState<string>('');

  const fetchLeaveRequests = async () => {
    try {
      const [leaveRes, unitsRes, empRes] = await Promise.all([
        staffApi.getManageLeaveApplications(),
        superadminApi.getUnits().catch(() => ({ success: false, data: [] })),
        apiClient.get<any>(`${API_ENDPOINTS.EMPLOYEES}?page=1&page_size=all`).catch(() => ({ success: false, data: [] })),
      ]);

      if (leaveRes.success && leaveRes.data) {
        const raw = leaveRes.data;
        const list: LeaveApplicationItem[] = Array.isArray(raw)
          ? raw
          : Array.isArray(raw.results)
          ? raw.results
          : [];
        setApplications(list);
      } else {
        setApplications([]);
      }

      if (unitsRes.success && unitsRes.data) {
        const uList: BackendUnit[] = Array.isArray(unitsRes.data)
          ? unitsRes.data
          : unitsRes.data.results || [];
        setUnits(uList);
      }

      if (empRes.success && empRes.data) {
        const eList = Array.isArray(empRes.data)
          ? empRes.data
          : empRes.data.results || [];
        const uMap: Record<string, string> = {};
        eList.forEach((e: any) => {
          if (e.emp_code && e.unit_code) {
            uMap[e.emp_code] = e.unit_code;
          }
        });
        setEmpUnitMap(uMap);
      }
    } catch (e: any) {
      console.warn('[LeaveApprovalScreen] Fetch error:', e);
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message: isHindi ? 'बैकएंड से अवकाश अनुरोध लोड नहीं हो सके।' : 'Could not load leave requests from backend.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLeaveRequests();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchLeaveRequests();
  };

  const handleApprove = (item: LeaveApplicationItem) => {
    setAlertConfig({
      visible: true,
      title: isHindi ? 'अवकाश अनुरोध स्वीकृत करें ✅' : 'Approve Leave Request ✅',
      message: isHindi
        ? `क्या ${item.emp_name || item.emp_code} के लिए ${item.no_of_days} दिन का ${item.leave_type} अवकाश स्वीकृत करें?\n\nयह उनके अवकाश शेष से स्वचालित रूप से ${item.no_of_days} दिन घटा देगा।`
        : `Approve ${item.no_of_days} day(s) ${item.leave_type} leave for ${item.emp_name || item.emp_code}?\n\nThis will automatically deduct ${item.no_of_days} day(s) from their leave balance.`,
      type: 'warning',
      buttons: [
        {
          text: isHindi ? 'रद्द करें' : 'Cancel',
          style: 'cancel',
          onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
        },
        {
          text: isHindi ? 'स्वीकृत करें ✅' : 'Approve ✅',
          style: 'default',
          onPress: async () => {
            setAlertConfig((prev) => ({ ...prev, visible: false }));
            setActionInProgressId(item.leave_id);
            try {
              const res = await staffApi.approveLeaveApplication(item.leave_id);
              if (res.success) {
                setAlertConfig({
                  visible: true,
                  title: isHindi ? 'अवकाश स्वीकृत ✅' : 'Leave Approved ✅',
                  message: isHindi
                    ? `${item.emp_name || item.emp_code} का अवकाश अनुरोध सफलतापूर्वक स्वीकृत हो गया है।`
                    : `Leave request for ${item.emp_name || item.emp_code} has been approved successfully.`,
                  type: 'success',
                  buttons: [
                    {
                      text: isHindi ? 'ठीक है' : 'OK',
                      onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                    },
                  ],
                });
                fetchLeaveRequests();
              } else {
                setAlertConfig({
                  visible: true,
                  title: isHindi ? 'स्वीकृति विफल' : 'Approval Failed',
                  message: res.error || (isHindi ? 'अवकाश स्वीकृत नहीं हो सका।' : 'Could not approve leave.'),
                  type: 'danger',
                  buttons: [
                    {
                      text: isHindi ? 'ठीक है' : 'OK',
                      onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                    },
                  ],
                });
              }
            } catch (err: any) {
              setAlertConfig({
                visible: true,
                title: isHindi ? 'त्रुटि' : 'Error',
                message: err?.message || (isHindi ? 'स्वीकृति के दौरान सर्वर त्रुटि हुई।' : 'Server error occurred during approval.'),
                type: 'danger',
                buttons: [
                  {
                    text: isHindi ? 'ठीक है' : 'OK',
                    onPress: () => setAlertConfig((prev) => ({ ...prev, visible: false })),
                  },
                ],
              });
            } finally {
              setActionInProgressId(null);
            }
          },
        },
      ],
    });
  };

  const handleOpenRejectModal = (item: LeaveApplicationItem) => {
    setRejectingItem(item);
    setRejectComment('');
    setRejectModalVisible(true);
  };

  const handleConfirmReject = async () => {
    if (!rejectingItem) return;
    if (!rejectComment.trim()) {
      showToast({
        type: 'warning',
        title: isHindi ? 'टिप्पणी आवश्यक है' : 'Comment Required',
        message: isHindi
          ? 'कृपया अस्वीकृति का कारण या अगली उपलब्धता दर्ज करें।'
          : 'Please enter a reason or next availability for rejection.',
      });
      return;
    }

    const leaveId = rejectingItem.leave_id;
    setActionInProgressId(leaveId);
    setRejectModalVisible(false);

    try {
      const res = await staffApi.rejectLeaveApplication(leaveId, rejectComment.trim());
      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'अवकाश अस्वीकृत' : 'Leave Rejected',
          message: isHindi ? 'अवकाश अनुरोध अस्वीकृत कर दिया गया है।' : 'Leave request has been rejected.',
        });
        fetchLeaveRequests();
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'अस्वीकृति विफल' : 'Rejection Failed',
          message: res.error || (isHindi ? 'अवकाश अस्वीकृत नहीं हो सका।' : 'Could not reject leave.'),
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'त्रुटि' : 'Error',
        message: err?.message || (isHindi ? 'अस्वीकृति के दौरान सर्वर त्रुटि हुई।' : 'Server error occurred during rejection.'),
      });
    } finally {
      setActionInProgressId(null);
      setRejectingItem(null);
    }
  };

  // Applications filtered by selected unit
  const unitApplications = useMemo(() => {
    if (selectedUnitFilter === 'ALL') return applications;
    return applications.filter((app) => {
      const u = (app.unit_code || empUnitMap[app.emp_code] || '').trim();
      return u.toLowerCase() === selectedUnitFilter.trim().toLowerCase();
    });
  }, [applications, selectedUnitFilter, empUnitMap]);

  // Counts for tabs based on current unit selection
  const tabCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    unitApplications.forEach((app) => {
      const st = (app.leave_status || '').toLowerCase();
      if (st === 'approved') approved++;
      else if (st === 'rejected') rejected++;
      else pending++;
    });
    return {
      pending,
      approved,
      rejected,
      all: unitApplications.length,
    };
  }, [unitApplications]);

  // Filtered List based on unit + tab + search
  const filteredApplications = useMemo(() => {
    return unitApplications.filter((app) => {
      const st = (app.leave_status || '').toLowerCase();
      let matchTab = true;
      if (activeTab === 'PENDING') {
        matchTab = st !== 'approved' && st !== 'rejected';
      } else if (activeTab === 'APPROVED') {
        matchTab = st === 'approved';
      } else if (activeTab === 'REJECTED') {
        matchTab = st === 'rejected';
      }

      if (!matchTab) return false;

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;

      const u = (app.unit_code || empUnitMap[app.emp_code] || '').toLowerCase();
      return (
        (app.emp_name && app.emp_name.toLowerCase().includes(q)) ||
        (app.emp_code && app.emp_code.toLowerCase().includes(q)) ||
        (app.leave_type && app.leave_type.toLowerCase().includes(q)) ||
        (app.leave_reason && app.leave_reason.toLowerCase().includes(q)) ||
        u.includes(q)
      );
    });
  }, [unitApplications, activeTab, searchQuery, empUnitMap]);

  const renderLeaveCard = ({ item }: { item: LeaveApplicationItem }) => {
    const isPending = (item.leave_status || '').toLowerCase() === 'pending';
    const isApproved = (item.leave_status || '').toLowerCase() === 'approved';
    const isRejected = (item.leave_status || '').toLowerCase() === 'rejected';
    const initial = (item.emp_name || item.emp_code || 'W').charAt(0).toUpperCase();
    const isBusy = actionInProgressId === item.leave_id;
    const workerUnit = (item.unit_code || empUnitMap[item.emp_code] || '').trim();

    return (
      <View style={styles.leaveCard}>
        {/* Top Header */}
        <View style={styles.cardTopRow}>
          <View style={styles.workerAvatar}>
            <Text style={styles.workerAvatarText}>{initial}</Text>
          </View>
          <View style={styles.workerMeta}>
            <Text style={styles.workerName}>{item.emp_name || (isHindi ? 'कर्मचारी' : 'Worker')}</Text>
            <Text style={styles.workerSubText}>
              {isHindi ? 'आईडी' : 'ID'}: {item.emp_code} • {isHindi ? 'प्रकार' : 'Type'}: {item.leave_type}
            </Text>
            <View style={styles.unitBadgeRow}>
              <Ionicons name="business-outline" size={11} color="#C62828" />
              <Text style={styles.unitBadgeRowText} numberOfLines={1}>
                {isHindi ? 'यूनिट' : 'Unit'}: {workerUnit || (isHindi ? 'सामान्य साइट' : 'General Site')}
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.statusBadge,
              isApproved
                ? styles.statusBadgeApproved
                : isRejected
                ? styles.statusBadgeRejected
                : styles.statusBadgePending,
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                isApproved
                  ? styles.statusTextApproved
                  : isRejected
                  ? styles.statusTextRejected
                  : styles.statusTextPending,
              ]}
            >
              {isApproved
                ? (isHindi ? 'स्वीकृत' : item.leave_status || 'Approved')
                : isRejected
                ? (isHindi ? 'अस्वीकृत' : item.leave_status || 'Rejected')
                : (isHindi ? 'लंबित' : item.leave_status || 'Pending')}
            </Text>
          </View>
        </View>

        {/* Details Box */}
        <View style={styles.detailsBox}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{isHindi ? 'अवधि' : 'Duration'}</Text>
            <Text style={styles.detailVal}>
              {item.from_date} ➔ {item.to_date}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{isHindi ? 'अनुरोधित दिन' : 'Requested Days'}</Text>
            <Text style={styles.detailVal}>
              {item.no_of_days} {isHindi ? 'दिन' : 'Day(s)'}
            </Text>
          </View>
          {item.leave_apply_date ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{isHindi ? 'आवेदन तिथि' : 'Applied On'}</Text>
              <Text style={styles.detailVal}>
                {String(item.leave_apply_date).split('T')[0]}
              </Text>
            </View>
          ) : null}

          {/* Reason */}
          {item.leave_reason ? (
            <View style={styles.reasonBox}>
              <Text style={styles.reasonLabel}>{isHindi ? 'अवकाश का कारण:' : 'Reason for Leave:'}</Text>
              <Text style={styles.reasonText}>"{item.leave_reason}"</Text>
            </View>
          ) : null}

          {/* Rejection comment if rejected */}
          {isRejected && item.status_comment ? (
            <Text style={styles.statusCommentText}>
              {isHindi ? 'सुपरवाइज़र टिप्पणी:' : 'Supervisor Comment:'} {item.status_comment}
            </Text>
          ) : null}
        </View>

        {/* Pending Action Buttons */}
        {isPending ? (
          <View style={styles.actionsRow}>
            {isBusy ? (
              <ActivityIndicator size="small" color="#C62828" style={{ flex: 1, paddingVertical: 8 }} />
            ) : (
              <>
                <TouchableOpacity
                  style={styles.approveBtn}
                  onPress={() => handleApprove(item)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="checkmark-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.approveBtnText}>{isHindi ? 'स्वीकृत करें' : 'Approve'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.rejectBtn}
                  onPress={() => handleOpenRejectModal(item)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="close-outline" size={15} color="#DC2626" />
                  <Text style={styles.rejectBtnText}>{isHindi ? 'अस्वीकृत करें' : 'Reject'}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <AppScreenContainer
      style={styles.container}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'अवकाश स्वीकृतियाँ' : 'Leave Approvals'}
          subtitle={isHindi ? 'यूनिट अवकाश आवेदनों की समीक्षा करें' : 'Review Unit Leave Applications'}
          onBack={goBack}
        />
      }
    >
      {/* 1. Searchable Unit Filter Dropdown */}
      {(() => {
        const selectedUnitObj = units.find((u) => u.unit_code === selectedUnitFilter);
        const activeLabel =
          selectedUnitFilter === 'ALL'
            ? isHindi
              ? 'सभी यूनिट'
              : 'All Units'
            : selectedUnitObj
            ? `${selectedUnitObj.unit_code} - ${selectedUnitObj.unit_name}`
            : selectedUnitFilter;
        const activeCount =
          selectedUnitFilter === 'ALL'
            ? applications.length
            : applications.filter(
                (a) =>
                  (a.unit_code || empUnitMap[a.emp_code] || '').trim() ===
                  selectedUnitFilter.trim()
              ).length;
        const filteredUnitsList = unitDropdownSearch.trim()
          ? units.filter((u) => {
              const q = unitDropdownSearch.trim().toLowerCase();
              return (
                u.unit_code.toLowerCase().includes(q) ||
                u.unit_name.toLowerCase().includes(q)
              );
            })
          : units;
        return (
          <>
            <View style={styles.unitDropdownWrap}>
              <TouchableOpacity
                style={styles.unitDropdownTrigger}
                onPress={() => setUnitDropdownOpen(true)}
                activeOpacity={0.8}
              >
                <View style={styles.unitDropdownLeft}>
                  <View style={styles.unitDropdownIconBox}>
                    <Ionicons
                      name={selectedUnitFilter === 'ALL' ? 'people-outline' : 'business-outline'}
                      size={15}
                      color="#C62828"
                    />
                  </View>
                  <Text style={styles.unitDropdownText} numberOfLines={1}>
                    {activeLabel}
                  </Text>
                </View>
                <View style={styles.unitDropdownRight}>
                  <View style={styles.unitDropdownCountPill}>
                    <Text style={styles.unitDropdownCountText}>{activeCount}</Text>
                  </View>
                  <Ionicons name="chevron-down" size={16} color="#64748B" />
                </View>
              </TouchableOpacity>
            </View>

            <Modal
              visible={unitDropdownOpen}
              transparent
              animationType="fade"
              onRequestClose={() => setUnitDropdownOpen(false)}
            >
              <TouchableOpacity
                style={styles.unitModalOverlay}
                activeOpacity={1}
                onPress={() => setUnitDropdownOpen(false)}
              >
                <TouchableOpacity
                  style={styles.unitModalCard}
                  activeOpacity={1}
                  onPress={() => {}}
                >
                  <View style={styles.unitModalHeader}>
                    <Text style={styles.unitModalTitle}>
                      {isHindi ? 'यूनिट चुनें' : 'Select Unit'}
                    </Text>
                    <TouchableOpacity onPress={() => setUnitDropdownOpen(false)}>
                      <Ionicons name="close" size={20} color="#64748B" />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.unitModalSearchWrap}>
                    <Ionicons name="search" size={15} color="#64748B" />
                    <TextInput
                      style={styles.unitModalSearchInput}
                      placeholder={isHindi ? 'यूनिट खोजें...' : 'Search unit...'}
                      placeholderTextColor="#94A3B8"
                      value={unitDropdownSearch}
                      onChangeText={setUnitDropdownSearch}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    {unitDropdownSearch ? (
                      <TouchableOpacity onPress={() => setUnitDropdownSearch('')}>
                        <Ionicons name="close-circle" size={16} color="#94A3B8" />
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <ScrollView style={{ paddingHorizontal: 12, marginBottom: 12 }} keyboardShouldPersistTaps="handled">
                    <TouchableOpacity
                      style={[styles.unitModalOption, selectedUnitFilter === 'ALL' && styles.unitModalOptionActive]}
                      onPress={() => {
                        setSelectedUnitFilter('ALL');
                        setUnitDropdownOpen(false);
                      }}
                      activeOpacity={0.75}
                    >
                      <Text
                        style={[styles.unitModalOptionText, selectedUnitFilter === 'ALL' && styles.unitModalOptionTextActive]}
                        numberOfLines={1}
                      >
                        {isHindi ? 'सभी यूनिट' : 'All Units'}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={styles.unitDropdownCountPill}>
                          <Text style={styles.unitDropdownCountText}>{applications.length}</Text>
                        </View>
                        {selectedUnitFilter === 'ALL' ? (
                          <Ionicons name="checkmark" size={16} color="#C62828" />
                        ) : null}
                      </View>
                    </TouchableOpacity>

                    {filteredUnitsList.map((u) => {
                      const isSel = selectedUnitFilter === u.unit_code;
                      const uCount = applications.filter(
                        (a) => (a.unit_code || empUnitMap[a.emp_code] || '').trim() === u.unit_code.trim()
                      ).length;
                      return (
                        <TouchableOpacity
                          key={u.unit_code}
                          style={[styles.unitModalOption, isSel && styles.unitModalOptionActive]}
                          onPress={() => {
                            setSelectedUnitFilter(u.unit_code);
                            setUnitDropdownOpen(false);
                          }}
                          activeOpacity={0.75}
                        >
                          <Text
                            style={[styles.unitModalOptionText, isSel && styles.unitModalOptionTextActive]}
                            numberOfLines={1}
                          >
                            {u.unit_code} - {u.unit_name}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            {uCount > 0 ? (
                              <View style={styles.unitDropdownCountPill}>
                                <Text style={styles.unitDropdownCountText}>{uCount}</Text>
                              </View>
                            ) : null}
                            {isSel ? <Ionicons name="checkmark" size={16} color="#C62828" /> : null}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </TouchableOpacity>
              </TouchableOpacity>
            </Modal>
          </>
        );
      })()}

      {/* 2. Search Bar */}
      <View style={styles.searchSection}>
        <View style={styles.searchInputWrap}>
          <Ionicons name="search-outline" size={16} color="#C62828" />
          <TextInput
            placeholder={isHindi ? 'कर्मचारी का नाम, आईडी, प्रकार या कारण से खोजें...' : 'Search by worker name, ID, type or reason...'}
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn}>
              <Ionicons name="close-circle" size={16} color="#64748B" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Filter Tabs */}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabScroll}>
          <TouchableOpacity
            style={[styles.tabChip, activeTab === 'PENDING' && styles.tabChipActive]}
            onPress={() => setActiveTab('PENDING')}
            activeOpacity={0.75}
          >
            <Text style={[styles.tabChipText, activeTab === 'PENDING' && styles.tabChipTextActive]}>
              {isHindi ? 'लंबित' : 'Pending'}
            </Text>
            <View style={[styles.tabBadge, activeTab === 'PENDING' && styles.tabBadgeActive]}>
              <Text style={[styles.tabBadgeText, activeTab === 'PENDING' && styles.tabBadgeTextActive]}>
                {tabCounts.pending}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabChip, activeTab === 'APPROVED' && styles.tabChipActive]}
            onPress={() => setActiveTab('APPROVED')}
            activeOpacity={0.75}
          >
            <Text style={[styles.tabChipText, activeTab === 'APPROVED' && styles.tabChipTextActive]}>
              {isHindi ? 'स्वीकृत' : 'Approved'}
            </Text>
            <View style={[styles.tabBadge, activeTab === 'APPROVED' && styles.tabBadgeActive]}>
              <Text style={[styles.tabBadgeText, activeTab === 'APPROVED' && styles.tabBadgeTextActive]}>
                {tabCounts.approved}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabChip, activeTab === 'REJECTED' && styles.tabChipActive]}
            onPress={() => setActiveTab('REJECTED')}
            activeOpacity={0.75}
          >
            <Text style={[styles.tabChipText, activeTab === 'REJECTED' && styles.tabChipTextActive]}>
              {isHindi ? 'अस्वीकृत' : 'Rejected'}
            </Text>
            <View style={[styles.tabBadge, activeTab === 'REJECTED' && styles.tabBadgeActive]}>
              <Text style={[styles.tabBadgeText, activeTab === 'REJECTED' && styles.tabBadgeTextActive]}>
                {tabCounts.rejected}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabChip, activeTab === 'ALL' && styles.tabChipActive]}
            onPress={() => setActiveTab('ALL')}
            activeOpacity={0.75}
          >
            <Text style={[styles.tabChipText, activeTab === 'ALL' && styles.tabChipTextActive]}>
              {isHindi ? 'सभी' : 'All'}
            </Text>
            <View style={[styles.tabBadge, activeTab === 'ALL' && styles.tabBadgeActive]}>
              <Text style={[styles.tabBadgeText, activeTab === 'ALL' && styles.tabBadgeTextActive]}>
                {tabCounts.all}
              </Text>
            </View>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Main List */}
      {loading ? (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="large" color="#C62828" />
          <Text style={styles.emptySubtitle}>
            {isHindi ? 'यूनिट अवकाश अनुरोध लोड हो रहे हैं...' : 'Loading unit leave requests...'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredApplications}
          keyExtractor={(item) => String(item.leave_id)}
          renderItem={renderLeaveCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#C62828']} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="calendar-outline" size={48} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>
                {activeTab === 'PENDING'
                  ? (isHindi ? 'कोई लंबित अनुरोध नहीं' : 'No Pending Requests')
                  : isHindi
                  ? activeTab === 'APPROVED'
                    ? 'कोई स्वीकृत अनुरोध नहीं'
                    : activeTab === 'REJECTED'
                    ? 'कोई अस्वीकृत अनुरोध नहीं'
                    : 'कोई अनुरोध नहीं'
                  : `No ${activeTab.toLowerCase()} requests`}
              </Text>
              <Text style={styles.emptySubtitle}>
                {selectedUnitFilter !== 'ALL'
                  ? (isHindi
                    ? `यूनिट ${selectedUnitFilter} के लिए कोई अवकाश आवेदन नहीं मिला।`
                    : `No leave applications found for Unit ${selectedUnitFilter}.`)
                  : searchQuery
                  ? (isHindi ? 'आपकी खोज से कोई आवेदन मेल नहीं खाता।' : 'No applications match your search query.')
                  : activeTab === 'PENDING'
                  ? (isHindi ? 'बहुत बढ़िया! सभी अवकाश आवेदनों की समीक्षा हो चुकी है।' : 'Great job! All leave applications have been reviewed.')
                  : (isHindi ? 'इस फ़िल्टर से मेल खाने वाले कोई अवकाश आवेदन नहीं हैं।' : 'There are no leave applications matching this filter.')}
              </Text>
            </View>
          }
        />
      )}

      {/* Reject Reason Modal */}
      <Modal
        visible={rejectModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {isHindi ? 'अवकाश अनुरोध अस्वीकृत करें' : 'Reject Leave Request'}
            </Text>
            <Text style={styles.modalSubtitle}>
              {isHindi
                ? `कृपया ${rejectingItem?.emp_name || rejectingItem?.emp_code} के अवकाश अनुरोध को अस्वीकृत करने का कारण लिखें।`
                : `Please provide the reason for rejecting ${rejectingItem?.emp_name || rejectingItem?.emp_code}'s leave request.`}
            </Text>

            <TextInput
              style={styles.commentInput}
              placeholder={
                isHindi
                  ? 'उदा. साइट पर महत्वपूर्ण कार्य है, कृपया अगले सप्ताह पुनः आवेदन करें।'
                  : 'e.g. Critical deployment on site, please re-apply next week.'
              }
              placeholderTextColor="#94A3B8"
              value={rejectComment}
              onChangeText={setRejectComment}
              multiline
              numberOfLines={3}
              autoFocus
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setRejectModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modalCancelText}>{isHindi ? 'रद्द करें' : 'Cancel'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalConfirmRejectBtn}
                onPress={handleConfirmReject}
                activeOpacity={0.8}
              >
                <Text style={styles.modalConfirmRejectText}>
                  {isHindi ? 'अस्वीकृति की पुष्टि करें' : 'Confirm Reject'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Global Custom Alert Modal */}
      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type || 'info'}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onClose={() => setAlertConfig((prev) => ({ ...prev, visible: false }))}
      />
    </AppScreenContainer>
  );
};

