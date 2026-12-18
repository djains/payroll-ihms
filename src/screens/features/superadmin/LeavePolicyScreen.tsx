import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './LeavePolicyScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import {
  superadminApi,
  BackendLeavePolicy,
  BackendLeaveTypeItem,
  BackendUnit,
} from '../../../api';
import { useAuthStore } from '../../../store/authStore';
import { useTenantStore } from '../../../store/tenantStore';
import { showToast } from '../../../store/toastStore';
import { useTranslation } from '../../../i18n';

interface EditableLeaveType {
  leave_name: string;
  abbreviation: string;
  gender: string;
  max_no_of_leave: string;
  carry_forward: boolean;
}

const DEFAULT_LEAVE_TYPES: EditableLeaveType[] = [
  {
    leave_name: 'Casual Leave',
    abbreviation: 'CL',
    gender: 'B',
    max_no_of_leave: '6',
    carry_forward: false,
  },
  {
    leave_name: 'Sick Leave',
    abbreviation: 'SL',
    gender: 'B',
    max_no_of_leave: '6',
    carry_forward: false,
  },
  {
    leave_name: 'Paid Leave',
    abbreviation: 'PL',
    gender: 'B',
    max_no_of_leave: '12',
    carry_forward: true,
  },
];

const getLeaveTheme = (abbr: string, name: string) => {
  const code = `${abbr || ''} ${name || ''}`.toUpperCase();
  if (code.includes('CL') || code.includes('CASUAL')) {
    return {
      bg: '#FCE8E8',
      border: '#F2C6C6',
      badgeBg: '#F2C6C6',
      badgeText: '#C62828',
      daysColor: '#C62828',
    };
  }
  if (code.includes('SL') || code.includes('SICK') || code.includes('MED')) {
    return {
      bg: '#F0F9FF',
      border: '#BAE6FD',
      badgeBg: '#E0F2FE',
      badgeText: '#0284C7',
      daysColor: '#0284C7',
    };
  }
  if (code.includes('PL') || code.includes('PAID') || code.includes('EL') || code.includes('EARNED')) {
    return {
      bg: '#FAF5FF',
      border: '#E9D5FF',
      badgeBg: '#F3E8FF',
      badgeText: '#7E22CE',
      daysColor: '#7E22CE',
    };
  }
  return {
    bg: '#F8FAFC',
    border: '#E2E8F0',
    badgeBg: '#F1F5F9',
    badgeText: '#475569',
    daysColor: '#334155',
  };
};

export const LeavePolicyScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { goBack } = useNavigation();
  const { currentCompany } = useTenantStore();
  const { currentUser } = useAuthStore();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [policies, setPolicies] = useState<BackendLeavePolicy[]>([]);
  const [units, setUnits] = useState<BackendUnit[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('ALL');
  const [unitDropdownOpen, setUnitDropdownOpen] = useState<boolean>(false);
  const [unitDropdownSearch, setUnitDropdownSearch] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  // Policy Modal state (Create & Edit)
  const [modalVisible, setModalVisible] = useState<boolean>(false);
  const [editingPolicyId, setEditingPolicyId] = useState<number | null>(null);
  const [creating, setCreating] = useState<boolean>(false);
  const [policyName, setPolicyName] = useState<string>('');
  const [targetUnit, setTargetUnit] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>(`${new Date().getFullYear()}-01-01`);
  const [endDate, setEndDate] = useState<string>(`${new Date().getFullYear()}-12-31`);
  const [leaveTypes, setLeaveTypes] = useState<EditableLeaveType[]>(DEFAULT_LEAVE_TYPES);

  // Unit Assign Drawer state
  const [assignModalVisible, setAssignModalVisible] = useState<boolean>(false);
  const [policyToAssign, setPolicyToAssign] = useState<BackendLeavePolicy | null>(null);
  const [assigningUnitCode, setAssigningUnitCode] = useState<string>('');
  const [savingAssignment, setSavingAssignment] = useState<boolean>(false);

  const compCode = currentCompany?.code || currentUser?.companyId || '';

  const loadData = useCallback(async () => {
    try {
      const [policiesRes, unitsRes, assignRes] = await Promise.all([
        superadminApi.getLeavePolicies(),
        superadminApi.getUnits(),
        superadminApi.getLeaveAssignments(),
      ]);

      if (policiesRes.success && policiesRes.data) {
        const list = Array.isArray(policiesRes.data)
          ? policiesRes.data
          : (policiesRes.data as any).results || [];
        setPolicies(list);
      } else {
        setPolicies([]);
      }

      if (unitsRes.success && unitsRes.data) {
        const uList = Array.isArray(unitsRes.data)
          ? unitsRes.data
          : (unitsRes.data as any).results || [];
        setUnits(uList);
      }

      if (assignRes.success && assignRes.data) {
        const aList = Array.isArray(assignRes.data)
          ? assignRes.data
          : (assignRes.data as any).results || [];
        setAssignments(aList);
      }
    } catch {
      setPolicies([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  // Map each policy to assigned unit codes
  const policyUnitMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    assignments.forEach((a: any) => {
      const pName = a.policy_name;
      const uCode = a.unit_code;
      if (pName && uCode) {
        if (!map[pName]) map[pName] = [];
        if (!map[pName].includes(uCode)) {
          map[pName].push(uCode);
        }
      }
    });
    return map;
  }, [assignments]);

  // Filtered policies based on selected unit
  const filteredPolicies = useMemo(() => {
    if (selectedUnitFilter === 'ALL') {
      return policies;
    }
    return policies.filter((p) => {
      const assignedUnits = policyUnitMap[p.policy_name] || [];
      return assignedUnits.includes(selectedUnitFilter) || assignedUnits.length === 0;
    });
  }, [policies, selectedUnitFilter, policyUnitMap]);

  const handleOpenCreateModal = () => {
    setEditingPolicyId(null);
    setPolicyName(`Workforce Policy ${new Date().getFullYear()}`);
    setTargetUnit(selectedUnitFilter);
    setStartDate(`${new Date().getFullYear()}-01-01`);
    setEndDate(`${new Date().getFullYear()}-12-31`);
    setLeaveTypes([...DEFAULT_LEAVE_TYPES]);
    setModalVisible(true);
  };

  const handleOpenEditModal = (policy: BackendLeavePolicy) => {
    setEditingPolicyId(policy.id);
    setPolicyName(policy.policy_name || '');
    setStartDate(policy.start_date || `${new Date().getFullYear()}-01-01`);
    setEndDate(policy.end_date || `${new Date().getFullYear()}-12-31`);

    const assigned = policyUnitMap[policy.policy_name];
    if (assigned && assigned.length > 0) {
      setTargetUnit(assigned[0]);
    } else {
      setTargetUnit(selectedUnitFilter !== 'ALL' ? selectedUnitFilter : 'ALL');
    }

    if (policy.leave_types && policy.leave_types.length > 0) {
      setLeaveTypes(
        policy.leave_types.map((lt) => ({
          leave_name: lt.leave_name || 'Leave',
          abbreviation: lt.abbreviation || (lt.leave_name ? lt.leave_name.substring(0, 3).toUpperCase() : 'LV'),
          gender: lt.gender || 'B',
          max_no_of_leave: String(lt.max_no_of_leave ?? '0'),
          carry_forward:
            lt.carry_forward === '1' ||
            lt.carry_forward === true ||
            String(lt.carry_forward).toLowerCase() === 'true',
        }))
      );
    } else {
      setLeaveTypes([...DEFAULT_LEAVE_TYPES]);
    }

    setModalVisible(true);
  };

  const handleAddCustomLeaveType = () => {
    setLeaveTypes((prev) => [
      ...prev,
      {
        leave_name: 'Custom Leave',
        abbreviation: 'CLV',
        gender: 'B',
        max_no_of_leave: '5',
        carry_forward: false,
      },
    ]);
  };

  const handleRemoveLeaveType = (index: number) => {
    if (leaveTypes.length <= 1) {
      showToast({
        message: isHindi
          ? 'नीति में कम से कम एक अवकाश प्रकार होना चाहिए।'
          : 'Policy must have at least one leave type.',
        type: 'warning',
      });
      return;
    }
    setLeaveTypes((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateLeaveType = (index: number, field: keyof EditableLeaveType, value: any) => {
    setLeaveTypes((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleSavePolicy = async (activateImmediately: boolean = false) => {
    if (!policyName.trim()) {
      showToast({
        message: isHindi ? 'कृपया नीति का नाम दर्ज करें।' : 'Please enter a policy name.',
        type: 'warning',
      });
      return;
    }
    if (leaveTypes.length === 0) {
      showToast({
        message: isHindi ? 'कृपया कम से कम एक अवकाश प्रकार जोड़ें।' : 'Please add at least one leave type.',
        type: 'warning',
      });
      return;
    }

    setCreating(true);
    try {
      const payload = {
        policy_name: policyName.trim(),
        start_date: startDate.trim() || undefined,
        end_date: endDate.trim() || undefined,
        leave_types: leaveTypes.map((lt) => ({
          leave_name: lt.leave_name.trim(),
          abbreviation: lt.abbreviation.trim().toUpperCase(),
          gender: lt.gender.trim().toUpperCase() || 'B',
          max_no_of_leave: lt.max_no_of_leave.trim() || '0',
          carry_forward: lt.carry_forward ? '1' : '0',
        })),
        holidays: [],
      };

      let savedPolicyId = editingPolicyId;
      let pName = policyName.trim();

      if (editingPolicyId) {
        // UPDATE EXISTING POLICY (PUT /api/leave/policies/{id}/)
        const res = await superadminApi.updateLeavePolicy(editingPolicyId, payload);
        if (res.success && res.data) {
          if (res.data.id) savedPolicyId = res.data.id;
          if (res.data.policy_name) pName = res.data.policy_name;
        } else {
          const rawErr = (res as any).error;
          const msg =
            rawErr?.data?.policy_name?.[0] ||
            rawErr?.data?.non_field_errors?.[0] ||
            rawErr?.data?.detail ||
            rawErr?.message ||
            (isHindi ? 'अवकाश नीति अपडेट करने में विफल।' : 'Failed to update leave policy.');
          showToast({ message: String(msg), type: 'error' });
          setCreating(false);
          return;
        }
      } else {
        // CREATE NEW POLICY (POST /api/leave/policies/)
        const res = await superadminApi.createLeavePolicy(payload);
        if (res.success && res.data) {
          if (res.data.id) savedPolicyId = res.data.id;
          if (res.data.policy_name) pName = res.data.policy_name;
        } else {
          const rawErr = (res as any).error;
          const msg =
            rawErr?.data?.policy_name?.[0] ||
            rawErr?.data?.non_field_errors?.[0] ||
            rawErr?.data?.detail ||
            rawErr?.message ||
            (isHindi ? 'अवकाश नीति बनाने में विफल।' : 'Failed to create leave policy.');
          showToast({ message: String(msg), type: 'error' });
          setCreating(false);
          return;
        }
      }

      // If target unit selected, assign policy to that unit
      if (targetUnit !== 'ALL') {
        const assignRes = await superadminApi.assignPolicyToUnits({
          policy_name: pName,
          unit_codes: [targetUnit],
        });
        if (!assignRes.success) {
          showToast({
            message:
              (assignRes as any).error ||
              (isHindi
                ? 'नीति सहेजी गई, लेकिन यूनिट असाइनमेंट विफल रहा।'
                : 'Policy saved, but unit assignment failed.'),
            type: 'warning',
          });
        }
      }

      if (activateImmediately && savedPolicyId) {
        const submitRes = await superadminApi.submitLeavePolicy(savedPolicyId);
        if (submitRes.success && submitRes.data) {
          showToast({
            message: isHindi
              ? `कोटा सिंक हो गया! ${submitRes.data.employees_considered || 0} कर्मचारियों के लिए अपडेट किया गया।`
              : `Quotas Synced! Updated for ${submitRes.data.employees_considered || 0} staff.`,
            type: 'success',
          });
        } else {
          showToast({
            message:
              (submitRes as any).error ||
              (isHindi
                ? 'नीति सहेजी गई, लेकिन कोटा सिंक विफल रहा।'
                : 'Policy saved, but quota sync failed.'),
            type: 'warning',
          });
        }
      } else {
        showToast({
          message: editingPolicyId
            ? isHindi
              ? 'नीति सफलतापूर्वक अपडेट हो गई।'
              : 'Policy updated successfully.'
            : isHindi
              ? 'अवकाश नीति सफलतापूर्वक बनाई गई।'
              : 'Leave policy created successfully.',
          type: 'success',
        });
      }

      setModalVisible(false);
      setEditingPolicyId(null);
      loadData();
    } catch (e: any) {
      showToast({
        message: e?.message || (isHindi ? 'नीति सहेजने में त्रुटि' : 'Error saving policy'),
        type: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleActivatePolicy = async (policy: BackendLeavePolicy) => {
    setSubmittingId(policy.id);
    try {
      const res = await superadminApi.submitLeavePolicy(policy.id);
      if (res.success && res.data) {
        showToast({
          message: isHindi
            ? `सक्रिय! ${res.data.employees_considered} कर्मचारियों के लिए लागू किया गया।`
            : `Activated! Provisioned for ${res.data.employees_considered} staff.`,
          type: 'success',
        });
        loadData();
      } else {
        const err =
          (res as any).error?.message ||
          (isHindi ? 'नीति सक्रिय करने में विफल।' : 'Failed to activate policy.');
        showToast({ message: err, type: 'error' });
      }
    } catch (e: any) {
      showToast({
        message: e?.message || (isHindi ? 'नीति सक्रिय करते समय नेटवर्क त्रुटि' : 'Network error activating policy'),
        type: 'error',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleOpenAssignModal = (policy: BackendLeavePolicy) => {
    setPolicyToAssign(policy);
    setAssigningUnitCode(selectedUnitFilter !== 'ALL' ? selectedUnitFilter : units[0]?.unit_code || '');
    setAssignModalVisible(true);
  };

  const handleSaveUnitAssignment = async () => {
    if (!policyToAssign || !assigningUnitCode) {
      showToast({
        message: isHindi ? 'कृपया एक यूनिट चुनें।' : 'Please select a unit.',
        type: 'warning',
      });
      return;
    }

    setSavingAssignment(true);
    try {
      const res = await superadminApi.assignPolicyToUnits({
        policy_name: policyToAssign.policy_name,
        unit_codes: [assigningUnitCode],
      });

      if (res.success) {
        showToast({
          message: isHindi
            ? `यूनिट ${assigningUnitCode} को असाइन किया गया!`
            : `Assigned to Unit ${assigningUnitCode}!`,
          type: 'success',
        });
        setAssignModalVisible(false);
        loadData();
      } else {
        showToast({
          message: isHindi ? 'यूनिट को नीति असाइन करने में विफल।' : 'Failed to assign policy to unit.',
          type: 'error',
        });
      }
    } catch (e: any) {
      showToast({
        message: e?.message || (isHindi ? 'नीति असाइन करने में त्रुटि' : 'Error assigning policy'),
        type: 'error',
      });
    } finally {
      setSavingAssignment(false);
    }
  };

  const handleDeletePolicy = (policy: BackendLeavePolicy) => {
    Alert.alert(
      isHindi ? 'नीति हटाएं' : 'Delete Policy',
      isHindi ? `"${policy.policy_name}" को हटाएं?` : `Delete "${policy.policy_name}"?`,
      [
        { text: isHindi ? 'रद्द करें' : 'Cancel', style: 'cancel' },
        {
          text: isHindi ? 'हटाएं' : 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await superadminApi.deleteLeavePolicy(policy.id);
              if (res.success) {
                showToast({
                  message: isHindi ? 'नीति सफलतापूर्वक हटाई गई।' : 'Policy deleted successfully.',
                  type: 'info',
                });
                loadData();
              } else {
                showToast({
                  message: isHindi ? 'नीति हटाने में विफल।' : 'Failed to delete policy.',
                  type: 'error',
                });
              }
            } catch (e: any) {
              showToast({
                message: e?.message || (isHindi ? 'नीति हटाने में त्रुटि' : 'Error deleting policy'),
                type: 'error',
              });
            }
          },
        },
      ]
    );
  };

  const renderPolicyCard = ({ item }: { item: BackendLeavePolicy }) => {
    const isSubmitted = Boolean(item.submitted);
    const lTypes = item.leave_types || [];
    const isSubmittingThis = submittingId === item.id;
    const assignedUnits = policyUnitMap[item.policy_name] || [];
    const totalDays = lTypes.reduce((sum, lt) => sum + (Number(lt.max_no_of_leave) || 0), 0);

    return (
      <View style={styles.policyCard}>
        {/* Top Header: Icon + Full-Width Policy Title & Validity */}
        <View style={styles.policyHeader}>
          <View style={styles.cardIconBox}>
            <Ionicons name="calendar-outline" size={19} color="#C62828" />
          </View>

          <View style={styles.policyTitleWrap}>
            <Text style={styles.policyName} numberOfLines={2}>
              {item.policy_name}
            </Text>
            <View style={styles.policyDatesRow}>
              <Ionicons name="time-outline" size={11} color="#64748B" />
              <Text style={styles.policyDates} numberOfLines={1}>
                {isHindi ? 'वैधता' : 'Validity'}: {item.start_date || (isHindi ? 'वार्षिक' : 'Annual')} — {item.end_date || (isHindi ? 'वर्ष अंत' : 'Year End')}
              </Text>
            </View>
          </View>
        </View>

        {/* Scope Bar: Unit Assignment & Total Quota Badge */}
        <View style={styles.cardScopeBar}>
          <View style={styles.scopeLeft}>
            <Ionicons name="business-outline" size={12} color="#C62828" />
            <Text style={styles.unitScopeText} numberOfLines={1}>
              {assignedUnits.length > 0
                ? `${isHindi ? 'यूनिट' : 'Unit'}: ${assignedUnits.join(', ')}`
                : isHindi
                  ? 'सभी यूनिट्स (कंपनी स्तर)'
                  : 'All Units (Company Wide)'}
            </Text>
          </View>

          <View style={styles.totalDaysBadge}>
            <Ionicons name="calendar-outline" size={11} color="#C62828" />
            <Text style={styles.totalDaysText} numberOfLines={1}>
              {isHindi ? `${totalDays} दिन / वर्ष` : `${totalDays} Days / Yr`}
            </Text>
          </View>
        </View>

        {/* Quota Section Header */}
        <View style={styles.quotaSectionTitleRow}>
          <Text style={styles.quotaSectionTitle}>
            {isHindi ? 'दिनों का कोटा और नियम' : 'Day Quotas & Rules'}
          </Text>
          <Text style={styles.quotaCountText}>
            {isHindi
              ? `${lTypes.length} प्रकार कॉन्फ़िगर किए गए`
              : `${lTypes.length} ${lTypes.length === 1 ? 'type' : 'types'} configured`}
          </Text>
        </View>

        {/* Full-Width Leave Quotas List */}
        <View style={styles.leaveTypesList}>
          {lTypes.length > 0 ? (
            lTypes.map((lt, idx) => {
              const theme = getLeaveTheme(lt.abbreviation, lt.leave_name);
              const isCf =
                lt.carry_forward === '1' ||
                lt.carry_forward === true ||
                String(lt.carry_forward).toLowerCase() === 'true';

              return (
                <View
                  key={idx}
                  style={[
                    styles.leaveTypeCardFull,
                    { backgroundColor: theme.bg, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.leaveCardLeft}>
                    <View
                      style={[
                        styles.leaveCardAbbrPill,
                        { backgroundColor: theme.badgeBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.leaveCardAbbrText,
                          { color: theme.badgeText },
                        ]}
                        numberOfLines={1}
                      >
                        {lt.abbreviation || 'LV'}
                      </Text>
                    </View>

                    <View style={styles.leaveCardInfo}>
                      <Text style={styles.leaveCardName} numberOfLines={1}>
                        {lt.leave_name}
                      </Text>
                      <Text style={styles.leaveCardSub} numberOfLines={1}>
                        {isHindi ? 'वार्षिक भत्ता' : 'Annual Allowance'} •{' '}
                        {lt.gender === 'F'
                          ? isHindi
                            ? 'केवल महिला'
                            : 'Female Only'
                          : lt.gender === 'M'
                            ? isHindi
                              ? 'केवल पुरुष'
                              : 'Male Only'
                            : isHindi
                              ? 'सभी स्टाफ'
                              : 'All Staff'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.leaveCardRight}>
                    <View style={styles.leaveCardMid}>
                      <Text
                        style={[styles.leaveDaysNum, { color: theme.daysColor }]}
                        numberOfLines={1}
                      >
                        {lt.max_no_of_leave}
                      </Text>
                      <Text style={styles.leaveDaysUnit}>{isHindi ? 'दिन' : 'Days'}</Text>
                    </View>

                    <View
                      style={[
                        styles.cfChip,
                        isCf ? styles.cfChipActive : styles.cfChipInactive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.cfChipText,
                          isCf ? styles.cfChipTextActive : styles.cfChipTextInactive,
                        ]}
                        numberOfLines={1}
                      >
                        {isCf
                          ? isHindi
                            ? '✓ कैरी फॉरवर्ड'
                            : '✓ Carry Fwd'
                          : isHindi
                            ? '✗ कोई CF नहीं'
                            : '✗ No CF'}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })
          ) : (
            <Text style={styles.leaveTypeMeta}>
              {isHindi ? 'कोई कोटा कॉन्फ़िगर नहीं है।' : 'No quotas configured.'}
            </Text>
          )}
        </View>

        {/* Action Buttons: Spacious 2-Row Full-Width Grid */}
        <View style={styles.cardActionGrid}>
          {/* Row 1: Edit Policy + Assign Unit */}
          <View style={styles.cardActionRow}>
            <TouchableOpacity
              style={styles.editBtn}
              onPress={() => handleOpenEditModal(item)}
              activeOpacity={0.8}
            >
              <Ionicons name="create-outline" size={15} color="#4338CA" />
              <Text style={styles.editBtnText} numberOfLines={1}>
                {isHindi ? 'नीति संपादित करें' : 'Edit Policy'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.unitAssignBtn}
              onPress={() => handleOpenAssignModal(item)}
              activeOpacity={0.8}
            >
              <Ionicons name="business-outline" size={15} color="#0369A1" />
              <Text style={styles.unitAssignBtnText} numberOfLines={1}>
                {isHindi ? 'यूनिट असाइन करें' : 'Assign Unit'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Row 2: Delete + Sync / Activate */}
          <View style={styles.cardActionRow}>
            <TouchableOpacity
              style={styles.deleteBtn}
              onPress={() => handleDeletePolicy(item)}
              activeOpacity={0.7}
            >
              <Ionicons name="trash-outline" size={15} color="#DC2626" />
              <Text style={styles.deleteBtnText} numberOfLines={1}>
                {isHindi ? 'हटाएं' : 'Delete'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.activateBtn}
              onPress={() => handleActivatePolicy(item)}
              disabled={isSubmittingThis}
              activeOpacity={0.8}
            >
              {isSubmittingThis ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name={isSubmitted ? 'sync-outline' : 'checkmark-circle-outline'} size={15} color="#FFFFFF" />
                  <Text style={styles.activateBtnText} numberOfLines={1}>
                    {isSubmitted
                      ? isHindi
                        ? 'कोटा सिंक करें'
                        : 'Sync Quotas'
                      : isHindi
                        ? 'नीति सक्रिय करें'
                        : 'Activate Policy'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderEmptyState = () => {
    if (loading) return null;
    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconWrap}>
          <Ionicons name="calendar-outline" size={28} color="#C62828" />
        </View>
        <Text style={styles.emptyTitle}>
          {isHindi ? 'कोई अवकाश नीति कॉन्फ़िगर नहीं' : 'No Leave Policy Configured'}
        </Text>
        <Text style={styles.emptySubtitle}>
          {selectedUnitFilter !== 'ALL'
            ? isHindi
              ? `यूनिट ${selectedUnitFilter} के लिए कोई अवकाश नीति असाइन नहीं है।`
              : `No leave policy assigned for Unit ${selectedUnitFilter}.`
            : isHindi
              ? 'कर्मचारियों के पास 0 अवकाश शेष है क्योंकि कोई नीति सक्रिय नहीं है।'
              : 'Workers have 0 leave balance because no policy is active.'}
        </Text>
        <TouchableOpacity
          style={styles.emptyCtaBtn}
          onPress={handleOpenCreateModal}
          activeOpacity={0.85}
        >
          <Ionicons name="add-circle-outline" size={15} color="#FFFFFF" />
          <Text style={styles.emptyCtaText}>
            {isHindi ? 'मानक नीति बनाएं' : 'Create Standard Policy'}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <AppScreenContainer
      style={styles.container}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'अवकाश नीति' : 'Leave Policy'}
          subtitle={isHindi ? 'यूनिट कोटा और नियम' : 'Unit Quotas & Rules'}
          onBack={goBack}
          rightComponent={
            <TouchableOpacity
              style={styles.headerActionBtn}
              onPress={handleOpenCreateModal}
              activeOpacity={0.8}
            >
              <Ionicons name="add-circle-outline" size={14} color="#FFFFFF" />
              <Text style={styles.headerActionText}>
                {isHindi ? 'नई नीति' : 'New Policy'}
              </Text>
            </TouchableOpacity>
          }
        />
      }
    >
      {/* Top Banner with Company Code & Policy Count */}
      <View style={styles.topSummaryBanner}>
        <View style={styles.summaryLeft}>
          <View style={styles.companyBadge}>
            <Text style={styles.companyBadgeText}>
              {isHindi ? 'कंपनी' : 'Company'}: {compCode || (isHindi ? 'वर्तमान' : 'Current')}
            </Text>
          </View>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countBadgeText}>
            {isHindi ? `${filteredPolicies.length} सक्रिय` : `${filteredPolicies.length} Active`}
          </Text>
        </View>
      </View>

      {/* Searchable Unit Filter Dropdown */}
      {(() => {
        const selectedUnitObj = units.find((u) => u.unit_code === selectedUnitFilter);
        const activeLabel =
          selectedUnitFilter === 'ALL'
            ? isHindi
              ? 'सभी यूनिट्स'
              : 'All Units'
            : selectedUnitObj
            ? `${selectedUnitObj.unit_code} - ${selectedUnitObj.unit_name}`
            : selectedUnitFilter;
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
                    <Text style={styles.unitDropdownCountText}>{filteredPolicies.length}</Text>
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
                        {isHindi ? 'सभी यूनिट्स' : 'All Units'}
                      </Text>
                      {selectedUnitFilter === 'ALL' ? (
                        <Ionicons name="checkmark" size={16} color="#C62828" />
                      ) : null}
                    </TouchableOpacity>

                    {filteredUnitsList.map((u) => {
                      const isSel = selectedUnitFilter === u.unit_code;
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
                          {isSel ? <Ionicons name="checkmark" size={16} color="#C62828" /> : null}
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

      {/* Main Policies List */}
      {loading && !refreshing ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#C62828" />
        </View>
      ) : (
        <FlatList
          data={filteredPolicies}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderPolicyCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#C62828']}
              tintColor="#C62828"
            />
          }
          ListEmptyComponent={renderEmptyState}
        />
      )}

      {/* CREATE / EDIT LEAVE POLICY MODAL */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => {
          setModalVisible(false);
          setEditingPolicyId(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: bottomInset + 10 }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {editingPolicyId
                    ? isHindi
                      ? 'अवकाश नीति संपादित करें'
                      : 'Edit Leave Policy'
                    : isHindi
                      ? 'नई अवकाश नीति'
                      : 'New Leave Policy'}
                </Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {editingPolicyId
                    ? isHindi
                      ? 'दिनों का कोटा, तिथियां और यूनिट असाइनमेंट अपडेट करें'
                      : 'Update day quotas, dates & unit assignments'
                    : isHindi
                      ? 'दिनों का कोटा तय करें और यूनिट कार्यबल को प्रदान करें'
                      : 'Set day quotas & provision to unit workforce'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => {
                  setModalVisible(false);
                  setEditingPolicyId(null);
                }}
              >
                <Ionicons name="close" size={17} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.formScroll}
              contentContainerStyle={styles.formScrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <Text style={styles.fieldLabel}>
                {isHindi ? 'नीति का नाम' : 'Policy Name'}
              </Text>
              <TextInput
                style={styles.textInput}
                placeholder={isHindi ? 'उदा. कार्यबल नीति 2026' : 'e.g. Workforce Policy 2026'}
                placeholderTextColor="#94A3B8"
                value={policyName}
                onChangeText={setPolicyName}
              />

              {/* Target Unit Scope Selector Chips */}
              <Text style={styles.fieldLabel}>
                {isHindi ? 'लक्षित यूनिट क्षेत्र' : 'Target Unit Scope'}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.modalUnitRow}>
                <TouchableOpacity
                  style={[
                    styles.modalUnitChip,
                    targetUnit === 'ALL' && styles.modalUnitChipActive,
                  ]}
                  onPress={() => setTargetUnit('ALL')}
                >
                  <Text
                    style={[
                      styles.modalUnitChipText,
                      targetUnit === 'ALL' && styles.modalUnitChipTextActive,
                    ]}
                  >
                    {isHindi ? 'सभी यूनिट्स (कंपनी स्तर)' : 'All Units (Company Wide)'}
                  </Text>
                </TouchableOpacity>

                {units.map((u) => {
                  const isSel = targetUnit === u.unit_code;
                  return (
                    <TouchableOpacity
                      key={u.unit_code}
                      style={[styles.modalUnitChip, isSel && styles.modalUnitChipActive]}
                      onPress={() => setTargetUnit(u.unit_code)}
                    >
                      <Text
                        style={[
                          styles.modalUnitChipText,
                          isSel && styles.modalUnitChipTextActive,
                        ]}
                      >
                        {u.unit_code} - {u.unit_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.dateRow}>
                <View style={styles.dateCol}>
                  <Text style={styles.fieldLabel}>{isHindi ? 'प्रारंभ तिथि' : 'Start Date'}</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#94A3B8"
                    value={startDate}
                    onChangeText={setStartDate}
                  />
                </View>
                <View style={styles.dateCol}>
                  <Text style={styles.fieldLabel}>{isHindi ? 'समाप्ति तिथि' : 'End Date'}</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#94A3B8"
                    value={endDate}
                    onChangeText={setEndDate}
                  />
                </View>
              </View>

              <View style={styles.sectionDivider}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionTitle}>
                    {isHindi ? 'अवकाश प्रकार और दिन कोटा' : 'Leave Types & Day Quotas'}
                  </Text>
                  <TouchableOpacity
                    style={styles.addTypeBtn}
                    onPress={handleAddCustomLeaveType}
                  >
                    <Ionicons name="add" size={13} color="#0369A1" />
                    <Text style={styles.addTypeText}>
                      {isHindi ? 'प्रकार जोड़ें' : 'Add Type'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {leaveTypes.map((lt, idx) => (
                  <View key={idx} style={styles.leaveTypeRow}>
                    <View style={styles.leaveTypeRowHeader}>
                      <TextInput
                        style={styles.typeNameInput}
                        value={lt.leave_name}
                        placeholder={isHindi ? 'अवकाश का नाम (उदा. Casual Leave)' : 'Leave Name (e.g. Casual Leave)'}
                        placeholderTextColor="#94A3B8"
                        onChangeText={(v) => handleUpdateLeaveType(idx, 'leave_name', v)}
                      />
                      {leaveTypes.length > 1 && (
                        <TouchableOpacity
                          style={styles.removeTypeBtn}
                          onPress={() => handleRemoveLeaveType(idx)}
                        >
                          <Ionicons name="trash-outline" size={14} color="#EF4444" />
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={styles.typeInputsRow}>
                      <View style={[styles.typeInputWrap, { flex: 1 }]}>
                        <Text style={styles.typeInputLabel}>{isHindi ? 'कोड' : 'Code'}</Text>
                        <TextInput
                          style={styles.typeInput}
                          value={lt.abbreviation}
                          onChangeText={(v) => handleUpdateLeaveType(idx, 'abbreviation', v)}
                          maxLength={6}
                        />
                      </View>
                      <View style={[styles.typeInputWrap, { flex: 1.3 }]}>
                        <Text style={styles.typeInputLabel}>
                          {isHindi ? 'अनुमत दिन' : 'Days Allowed'}
                        </Text>
                        <TextInput
                          style={styles.typeInput}
                          value={lt.max_no_of_leave}
                          keyboardType="numeric"
                          onChangeText={(v) => handleUpdateLeaveType(idx, 'max_no_of_leave', v)}
                        />
                      </View>
                      <View style={[styles.typeInputWrap, { flex: 1.1 }]}>
                        <Text style={styles.typeInputLabel}>
                          {isHindi ? 'कैरी फॉरवर्ड' : 'Carry Fwd'}
                        </Text>
                        <TouchableOpacity
                          style={[
                            styles.toggleCfBtn,
                            lt.carry_forward && styles.toggleCfBtnActive,
                          ]}
                          onPress={() =>
                            handleUpdateLeaveType(idx, 'carry_forward', !lt.carry_forward)
                          }
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.toggleCfText,
                              lt.carry_forward && styles.toggleCfTextActive,
                            ]}
                          >
                            {lt.carry_forward ? (isHindi ? 'हाँ' : 'YES') : isHindi ? 'नहीं' : 'NO'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ))}
              </View>

              {/* ACTION BUTTONS DIRECTLY INSIDE SCROLLVIEW - 100% VISIBLE & NEVER CUT OFF */}
              <View style={styles.footerButtonRow}>
                <TouchableOpacity
                  style={styles.draftBtn}
                  onPress={() => handleSavePolicy(false)}
                  disabled={creating}
                  activeOpacity={0.8}
                >
                  <Text style={styles.draftBtnText} numberOfLines={1} adjustsFontSizeToFit>
                    {editingPolicyId
                      ? isHindi
                        ? 'बदलाव सहेजें'
                        : 'Save Changes'
                      : isHindi
                        ? 'ड्राफ्ट के रूप में सहेजें'
                        : 'Save as Draft'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={() => handleSavePolicy(true)}
                  disabled={creating}
                  activeOpacity={0.85}
                >
                  {creating ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.saveBtnText} numberOfLines={1} adjustsFontSizeToFit>
                      {editingPolicyId
                        ? isHindi
                          ? 'सहेजें और कोटा सिंक करें 🚀'
                          : 'Save & Sync Quotas 🚀'
                        : isHindi
                          ? 'सहेजें और सक्रिय करें 🚀'
                          : 'Save & Activate 🚀'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ASSIGN POLICY TO UNIT MODAL */}
      <Modal
        visible={assignModalVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setAssignModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: '75%', minHeight: '45%', paddingBottom: bottomInset + 10 }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {isHindi ? 'यूनिट को नीति असाइन करें' : 'Assign Policy to Unit'}
                </Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {isHindi ? 'नीति' : 'Policy'}: {policyToAssign?.policy_name}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setAssignModalVisible(false)}
              >
                <Ionicons name="close" size={17} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.formScroll}
              contentContainerStyle={styles.formScrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.fieldLabel}>
                {isHindi ? 'इस नीति को लागू करने के लिए यूनिट चुनें:' : 'Select Unit to Apply This Policy:'}
              </Text>
              {units.map((u) => {
                const isSelected = assigningUnitCode === u.unit_code;
                return (
                  <TouchableOpacity
                    key={u.unit_code}
                    style={[
                      styles.leaveTypeRow,
                      isSelected && { borderColor: '#C62828', backgroundColor: '#FCE8E8' },
                    ]}
                    onPress={() => setAssigningUnitCode(u.unit_code)}
                  >
                    <View style={styles.leaveTypeRowHeader}>
                      <Text
                        style={[
                          styles.leaveTypeRowTitle,
                          isSelected && { color: '#C62828', fontWeight: '800' },
                        ]}
                        numberOfLines={1}
                      >
                        {isHindi ? 'यूनिट' : 'Unit'}: {u.unit_code} — {u.unit_name}
                      </Text>
                      {isSelected && (
                        <Ionicons name="checkmark" size={16} color="#C62828" />
                      )}
                    </View>
                    <Text style={styles.leaveTypeMeta} numberOfLines={1}>
                      {isHindi ? 'शहर' : 'City'}: {u.unit_city || 'N/A'} • {u.unit_add1 || ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              <View style={{ marginTop: 14 }}>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleSaveUnitAssignment}
                  disabled={savingAssignment}
                  activeOpacity={0.85}
                >
                  {savingAssignment ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.saveBtnText} numberOfLines={1}>
                      {isHindi ? 'यूनिट को असाइनमेंट की पुष्टि करें' : 'Confirm Assignment to Unit'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </AppScreenContainer>
  );
};
