import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { AppHeader, AppScreenContainer, DatePickerModal } from '../../../components/common';
import { apiClient, API_ENDPOINTS } from '../../../api';
import {
  AssignedTaskItem,
  TaskAssignType,
  TaskPriority,
  TaskStatus,
  tasksApi,
} from '../../../api/tasks.api';
import { useNavigation } from '../../../navigation/navigationContext';
import { useAuthStore } from '../../../store/authStore';
import { showToast } from '../../../store/toastStore';
import { ms, spacing } from '../../../theme';
import { useResponsive } from '../../../theme/responsive';
import { useTranslation } from '../../../i18n';

interface OptionItem {
  code: string;
  label: string;
}

const PRIORITY_COLORS: Record<TaskPriority, { bg: string; text: string }> = {
  HIGH: { bg: '#FEE2E2', text: '#B91C1C' },
  MEDIUM: { bg: '#FEF3C7', text: '#B45309' },
  LOW: { bg: '#DCFCE7', text: '#15803D' },
};

const STATUS_COLORS: Record<TaskStatus, { bg: string; text: string }> = {
  PENDING: { bg: '#FEF3C7', text: '#B45309' },
  IN_PROGRESS: { bg: '#DBEAFE', text: '#1D4ED8' },
  COMPLETED: { bg: '#DCFCE7', text: '#15803D' },
};

export const AssignedTasksScreen: React.FC = () => {
  const { goBack } = useNavigation();
  const { currentUser } = useAuthStore();
  const { isHindi } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isTablet, maxContentWidth } = useResponsive();
  const { height: winHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const isAdmin = Boolean(
    currentUser &&
      (currentUser.role === 'COMPANY_ADMIN' ||
        currentUser.role === 'SUPER_ADMIN' ||
        currentUser.role === 'ADMIN')
  );

  const [tasks, setTasks] = useState<AssignedTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskStatus>('ALL');

  // Admin Assign Task Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [assignType, setAssignType] = useState<TaskAssignType>('EMPLOYEE');
  const [employees, setEmployees] = useState<OptionItem[]>([]);
  const [units, setUnits] = useState<OptionItem[]>([]);
  const [targetSearch, setTargetSearch] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<OptionItem | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [dueDate, setDueDate] = useState('');
  const [dueDatePickerOpen, setDueDatePickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Employee Remark Modal
  const [remarkTask, setRemarkTask] = useState<AssignedTaskItem | null>(null);
  const [remarkNextStatus, setRemarkNextStatus] = useState<TaskStatus>('COMPLETED');
  const [remarkText, setRemarkText] = useState('');
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const fetchTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await tasksApi.listTasks();
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : res.data.results || [];
        setTasks(list);
      } else {
        setTasks([]);
      }
    } catch {
      setTasks([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const fetchTargets = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [empRes, unitRes] = await Promise.all([
        apiClient.get<any>(`${API_ENDPOINTS.EMPLOYEES}?page_size=250`),
        apiClient.get<any>(`${API_ENDPOINTS.UNITS}?page_size=250`),
      ]);
      if (empRes.success && empRes.data) {
        const raw = Array.isArray(empRes.data) ? empRes.data : empRes.data.results || [];
        setEmployees(
          raw
            .map((e: any) => ({
              code: String(e.emp_code || e.EMP_CODE || '').trim(),
              label: `${e.emp_name || e.EMP_NAME || e.emp_code} (${e.emp_code || e.EMP_CODE})`,
            }))
            .filter((x: OptionItem) => Boolean(x.code))
        );
      }
      if (unitRes.success && unitRes.data) {
        const raw = Array.isArray(unitRes.data) ? unitRes.data : unitRes.data.results || [];
        setUnits(
          raw
            .map((u: any) => ({
              code: String(u.unit_code || u.UNIT_CODE || '').trim(),
              label: `${u.unit_name || u.UNIT_NAME || u.unit_code} (${u.unit_code || u.UNIT_CODE})`,
            }))
            .filter((x: OptionItem) => Boolean(x.code))
        );
      }
    } catch {
      // ignore
    }
  }, [isAdmin]);

  useEffect(() => {
    fetchTasks();
    fetchTargets();
  }, [fetchTasks, fetchTargets]);

  const handleCreateTask = async () => {
    if (!title.trim()) {
      showToast({ type: 'warning', title: 'Required', message: 'Please enter a task title.' });
      return;
    }
    if (!selectedTarget) {
      showToast({
        type: 'warning',
        title: 'Required',
        message: assignType === 'EMPLOYEE' ? 'Please select an employee.' : 'Please select a unit.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await tasksApi.createTask({
        assign_type: assignType,
        ...(assignType === 'EMPLOYEE'
          ? { target_emp_code: selectedTarget.code, target_emp_name: selectedTarget.label }
          : { target_unit_code: selectedTarget.code, target_unit_name: selectedTarget.label }),
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        due_date: dueDate.trim() || undefined,
      });
      if (res.success) {
        showToast({ type: 'success', title: 'Assigned', message: 'Task assigned successfully.' });
        setModalVisible(false);
        setTitle('');
        setDescription('');
        setDueDate('');
        setSelectedTarget(null);
        setTargetSearch('');
        setDropdownOpen(false);
        fetchTasks(true);
      } else {
        showToast({ type: 'error', title: 'Failed', message: res.error || 'Could not assign task.' });
      }
    } catch {
      showToast({ type: 'error', title: 'Error', message: 'Network error while assigning task.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (task: AssignedTaskItem, nextStatus: TaskStatus, remark?: string) => {
    setUpdatingId(task.id);
    try {
      const res = await tasksApi.updateStatus(task.id, nextStatus, remark);
      if (res.success) {
        showToast({ type: 'success', title: 'Updated', message: 'Task status updated.' });
        setRemarkTask(null);
        setRemarkText('');
        fetchTasks(true);
      } else {
        showToast({ type: 'error', title: 'Failed', message: res.error || 'Could not update status.' });
      }
    } catch {
      showToast({ type: 'error', title: 'Error', message: 'Network error.' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    setUpdatingId(taskId);
    try {
      const res = await tasksApi.deleteTask(taskId);
      if (res.success) {
        showToast({ type: 'info', title: 'Deleted', message: 'Task deleted.' });
        setTasks((prev) => prev.filter((t) => t.id !== taskId));
      } else {
        showToast({ type: 'error', title: 'Failed', message: res.error || 'Could not delete task.' });
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredTasks =
    statusFilter === 'ALL' ? tasks : tasks.filter((t) => t.status === statusFilter);

  const totalCount = tasks.length;
  const completedCount = tasks.filter((t) => t.status === 'COMPLETED').length;
  const inProgressCount = tasks.filter((t) => t.status === 'IN_PROGRESS').length;
  const pendingCount = tasks.filter((t) => t.status === 'PENDING').length;
  const completionPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const RING_SIZE = ms(94);
  const RING_BORDER = ms(10);
  const HALF_RING = RING_SIZE / 2;
  const rightDeg = Math.min(completionPct, 50) * 3.6;
  const leftDeg = Math.max(0, completionPct - 50) * 3.6;
  const ringColor =
    completionPct >= 70 ? '#16A34A' : completionPct >= 30 ? '#0284C7' : '#D97706';

  const activeOptions = (assignType === 'EMPLOYEE' ? employees : units).filter((item) =>
    item.label.toLowerCase().includes(targetSearch.trim().toLowerCase())
  );

  return (
    <AppScreenContainer
      backgroundColor="#FAF8F2"
      edges={['top']}
      header={
        <AppHeader
          title={isAdmin ? (isHindi ? 'कार्य आवंटन' : 'Assign Tasks') : isHindi ? 'मेरे कार्य' : 'My Tasks'}
          subtitle={
            isAdmin
              ? isHindi
                ? 'कर्मचारी या यूनिट को कार्य दें'
                : 'Assign tasks to employee or unit'
              : isHindi
              ? 'सौंपे गए कार्य देखें और अपडेट करें'
              : 'View & update assigned tasks'
          }
          onBack={goBack}
          rightComponent={
            isAdmin ? (
              <TouchableOpacity
                style={styles.addBtn}
                onPress={() => setModalVisible(true)}
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={ms(15)} color="#FFFFFF" />
                <Text style={styles.addBtnText}>{isHindi ? 'नया कार्य' : 'New Task'}</Text>
              </TouchableOpacity>
            ) : undefined
          }
        />
      }
    >
      <View style={[styles.responsiveWrap, isTablet && { maxWidth: maxContentWidth, alignSelf: 'center', width: '100%' }]}>
        {/* Theme Filter Bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
          style={styles.filterBar}
        >
          {(['ALL', 'PENDING', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => {
            const active = statusFilter === st;
            const label =
              st === 'ALL'
                ? isHindi
                  ? 'सभी'
                  : 'All'
                : st === 'PENDING'
                ? isHindi
                  ? 'लंबित'
                  : 'Pending'
                : st === 'IN_PROGRESS'
                ? isHindi
                  ? 'प्रगति पर'
                  : 'In Progress'
                : isHindi
                ? 'पूर्ण'
                : 'Completed';
            return (
              <TouchableOpacity
                key={st}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setStatusFilter(st)}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomInset + ms(32) }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchTasks(true);
              }}
              colors={['#C62828']}
              tintColor="#C62828"
            />
          }
        >
          {!loading ? (
            <View style={styles.progressCard}>
              {/* Top Overview Header */}
              <View style={styles.progressHeaderRow}>
                <View style={styles.progressHeaderLeft}>
                  <View style={styles.progressHeaderIconBox}>
                    <Ionicons name="pie-chart-outline" size={ms(14)} color="#C62828" />
                  </View>
                  <Text style={styles.progressHeaderLabel}>
                    {isHindi ? 'कार्य सारांश' : 'TASK OVERVIEW'}
                  </Text>
                </View>
                <View style={styles.progressTotalBadge}>
                  <Text style={styles.progressTotalBadgeText}>
                    {isHindi ? `कुल: ${totalCount}` : `Total: ${totalCount}`}
                  </Text>
                </View>
              </View>

              {/* Body: Circular Donut Ring + Breakdown Bars */}
              <View style={styles.progressBodyRow}>
                {/* Circular Completion Ring */}
                <View
                  style={{
                    width: RING_SIZE,
                    height: RING_SIZE,
                    borderRadius: HALF_RING,
                    backgroundColor: '#F1F5F9',
                    borderWidth: 1,
                    borderColor: '#E2E8F0',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                >
                  {/* Right Half (0% -> 50%) */}
                  {completionPct > 0 ? (
                    <View
                      style={{
                        position: 'absolute',
                        top: -1,
                        right: -1,
                        width: HALF_RING,
                        height: RING_SIZE,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          width: RING_SIZE,
                          height: RING_SIZE,
                          borderRadius: HALF_RING,
                          borderWidth: RING_BORDER,
                          borderColor: ringColor,
                          borderLeftColor: 'transparent',
                          borderBottomColor: 'transparent',
                          position: 'absolute',
                          right: 0,
                          transform: [{ rotate: `${-135 + rightDeg}deg` }],
                        }}
                      />
                    </View>
                  ) : null}

                  {/* Left Half (50% -> 100%) */}
                  {completionPct > 50 ? (
                    <View
                      style={{
                        position: 'absolute',
                        top: -1,
                        left: -1,
                        width: HALF_RING,
                        height: RING_SIZE,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          width: RING_SIZE,
                          height: RING_SIZE,
                          borderRadius: HALF_RING,
                          borderWidth: RING_BORDER,
                          borderColor: ringColor,
                          borderRightColor: 'transparent',
                          borderTopColor: 'transparent',
                          position: 'absolute',
                          left: 0,
                          transform: [{ rotate: `${-135 + leftDeg}deg` }],
                        }}
                      />
                    </View>
                  ) : null}

                  {/* Inner Donut Center */}
                  <View
                    style={{
                      width: RING_SIZE - RING_BORDER * 2,
                      height: RING_SIZE - RING_BORDER * 2,
                      borderRadius: (RING_SIZE - RING_BORDER * 2) / 2,
                      backgroundColor: '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                      shadowColor: '#0F172A',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.08,
                      shadowRadius: 4,
                      elevation: 2,
                    }}
                  >
                    <Text style={[styles.progressPctText, { color: ringColor }]}>
                      {completionPct}%
                    </Text>
                    <Text style={styles.progressPctSub}>
                      {isHindi ? 'पूर्ण' : 'DONE'}
                    </Text>
                  </View>
                </View>

                {/* Right Breakdown with Progress Bars */}
                <View style={styles.progressInfoWrap}>
                  {[
                    {
                      label: isHindi ? 'पूर्ण कार्य' : 'Completed',
                      count: completedCount,
                      color: '#16A34A',
                      trackBg: '#DCFCE7',
                    },
                    {
                      label: isHindi ? 'प्रगति पर' : 'In Progress',
                      count: inProgressCount,
                      color: '#2563EB',
                      trackBg: '#DBEAFE',
                    },
                    {
                      label: isHindi ? 'लंबित' : 'Pending',
                      count: pendingCount,
                      color: '#D97706',
                      trackBg: '#FEF3C7',
                    },
                  ].map((row) => {
                    const rowPct = totalCount > 0 ? Math.round((row.count / totalCount) * 100) : 0;
                    return (
                      <View key={row.label} style={styles.progressBarItem}>
                        <View style={styles.progressBarLabelRow}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(5) }}>
                            <View style={[styles.progressDot, { backgroundColor: row.color }]} />
                            <Text style={styles.progressBarLabel}>{row.label}</Text>
                          </View>
                          <Text style={styles.progressBarCount}>
                            {row.count} <Text style={styles.progressBarPct}>({rowPct}%)</Text>
                          </Text>
                        </View>
                        <View style={[styles.progressBarTrack, { backgroundColor: row.trackBg }]}>
                          <View
                            style={[
                              styles.progressBarFill,
                              { width: `${rowPct}%`, backgroundColor: row.color },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color="#C62828" />
            </View>
          ) : filteredTasks.length === 0 ? (
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="checkbox-outline" size={ms(28)} color="#C62828" />
              </View>
              <Text style={styles.emptyTitle}>
                {isHindi ? 'कोई कार्य नहीं मिला' : 'No Tasks Found'}
              </Text>
              <Text style={styles.emptySub}>
                {isAdmin
                  ? isHindi
                    ? 'कर्मचारी या यूनिट को कार्य देने के लिए "नया कार्य" दबाएं।'
                    : 'Tap "New Task" above to assign a task.'
                  : isHindi
                  ? 'अभी आपको या आपकी यूनिट को कोई कार्य नहीं सौंपा गया है।'
                  : 'No tasks assigned to you or your unit yet.'}
              </Text>
            </View>
          ) : (
            filteredTasks.map((task) => {
              const pStyle = PRIORITY_COLORS[task.priority] || PRIORITY_COLORS.MEDIUM;
              const sStyle = STATUS_COLORS[task.status] || STATUS_COLORS.PENDING;
              const targetLabel =
                task.assign_type === 'UNIT'
                  ? `${isHindi ? 'यूनिट' : 'Unit'}: ${task.target_unit_name || task.target_unit_code}`
                  : `${isHindi ? 'कर्मचारी' : 'Employee'}: ${task.target_emp_name || task.target_emp_code}`;
              return (
                <View key={task.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>{task.title}</Text>
                    <View style={[styles.badge, { backgroundColor: sStyle.bg }]}>
                      <Text style={[styles.badgeText, { color: sStyle.text }]}>{task.status}</Text>
                    </View>
                  </View>

                  {task.description ? <Text style={styles.cardDesc}>{task.description}</Text> : null}

                  <View style={styles.metaRow}>
                    <View style={[styles.badge, { backgroundColor: pStyle.bg }]}>
                      <Text style={[styles.badgeText, { color: pStyle.text }]}>{task.priority}</Text>
                    </View>
                    <Text style={styles.metaText} numberOfLines={1}>
                      {targetLabel}
                    </Text>
                  </View>

                  {task.due_date ? (
                    <Text style={styles.dueText}>
                      {isHindi ? 'अंतिम तिथि:' : 'Due:'} {task.due_date}
                    </Text>
                  ) : null}

                  {task.emp_remark ? (
                    <Text style={styles.remarkText}>
                      {isHindi ? 'टिप्पणी:' : 'Remark:'} {task.emp_remark}
                    </Text>
                  ) : null}

                  <View style={styles.actionsRow}>
                    {task.status !== 'IN_PROGRESS' && task.status !== 'COMPLETED' ? (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.startBtn]}
                        disabled={updatingId === task.id}
                        onPress={() => handleUpdateStatus(task, 'IN_PROGRESS')}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.actionBtnText}>{isHindi ? 'शुरू करें' : 'Start'}</Text>
                      </TouchableOpacity>
                    ) : null}
                    {task.status !== 'COMPLETED' ? (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.completeBtn]}
                        disabled={updatingId === task.id}
                        onPress={() => {
                          setRemarkTask(task);
                          setRemarkNextStatus('COMPLETED');
                          setRemarkText(task.emp_remark || '');
                        }}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.actionBtnText}>
                          {isHindi ? 'पूर्ण करें' : 'Complete'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    {isAdmin ? (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.deleteBtn]}
                        disabled={updatingId === task.id}
                        onPress={() => handleDeleteTask(task.id)}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.deleteBtnText}>{isHindi ? 'हटाएं' : 'Delete'}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      </View>

      {/* Admin Assign Task Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[
            styles.modalOverlay,
            {
              paddingTop: Math.max(insets.top, ms(12)),
              paddingBottom: keyboardHeight > 0 ? keyboardHeight + ms(8) : bottomInset,
            },
          ]}
        >
          <View
            style={[
              styles.modalBox,
              {
                maxHeight: Math.max(
                  260,
                  winHeight - keyboardHeight - insets.top - (keyboardHeight > 0 ? ms(24) : bottomInset + ms(24))
                ),
              },
              isTablet && { maxWidth: Math.min(maxContentWidth, 560), alignSelf: 'center', width: '100%' },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{isHindi ? 'नया कार्य सौंपें' : 'Assign New Task'}</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={ms(20)} color="#475569" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: ms(16) }}
            >
              {/* Assign Type Toggle */}
              <View style={styles.toggleRow}>
                {(['EMPLOYEE', 'UNIT'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.toggleBtn, assignType === t && styles.toggleBtnActive]}
                    onPress={() => {
                      setAssignType(t);
                      setSelectedTarget(null);
                      setTargetSearch('');
                      setDropdownOpen(false);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.toggleText, assignType === t && styles.toggleTextActive]}>
                      {t === 'EMPLOYEE'
                        ? isHindi
                          ? 'कर्मचारी'
                          : 'Employee'
                        : isHindi
                        ? 'पूरी यूनिट'
                        : 'Entire Unit'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>
                {assignType === 'EMPLOYEE'
                  ? isHindi
                    ? 'कर्मचारी चुनें *'
                    : 'Select Employee *'
                  : isHindi
                  ? 'यूनिट चुनें *'
                  : 'Select Unit *'}
              </Text>
              <TouchableOpacity
                style={styles.dropdownTrigger}
                onPress={() => setDropdownOpen((prev) => !prev)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.dropdownTriggerText,
                    !selectedTarget && { color: '#94A3B8' },
                  ]}
                  numberOfLines={1}
                >
                  {selectedTarget
                    ? selectedTarget.label
                    : assignType === 'EMPLOYEE'
                    ? isHindi
                      ? 'कर्मचारी चुनने के लिए टैप करें...'
                      : 'Tap to select employee...'
                    : isHindi
                    ? 'यूनिट चुनने के लिए टैप करें...'
                    : 'Tap to select unit...'}
                </Text>
                <Ionicons
                  name={dropdownOpen ? 'chevron-up' : 'chevron-down'}
                  size={ms(16)}
                  color="#475569"
                />
              </TouchableOpacity>

              {dropdownOpen ? (
                <View style={styles.dropdownPanel}>
                  <TextInput
                    style={styles.dropdownSearchInput}
                    placeholder={isHindi ? 'नाम या कोड खोजें...' : 'Search name or code...'}
                    placeholderTextColor="#94A3B8"
                    value={targetSearch}
                    onChangeText={setTargetSearch}
                    autoFocus
                  />
                  <ScrollView style={styles.dropdownBox} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                    {activeOptions.length === 0 ? (
                      <Text style={styles.dropdownEmptyText}>
                        {isHindi ? 'कोई परिणाम नहीं मिला' : 'No matching records'}
                      </Text>
                    ) : (
                      activeOptions.slice(0, 40).map((opt) => {
                        const isSel = selectedTarget?.code === opt.code;
                        return (
                          <TouchableOpacity
                            key={opt.code}
                            style={[styles.dropdownItem, isSel && styles.dropdownItemActive]}
                            onPress={() => {
                              setSelectedTarget(opt);
                              setDropdownOpen(false);
                              setTargetSearch('');
                            }}
                          >
                            <Text style={[styles.dropdownText, isSel && { color: '#C62828', fontWeight: '700' }]}>
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </ScrollView>
                </View>
              ) : null}

              <Text style={styles.label}>{isHindi ? 'कार्य का शीर्षक *' : 'Task Title *'}</Text>
              <TextInput
                style={styles.input}
                placeholder={isHindi ? 'जैसे: साइट निरीक्षण रिपोर्ट भेजें' : 'e.g. Submit site inspection'}
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={setTitle}
              />

              <Text style={styles.label}>{isHindi ? 'विवरण' : 'Description'}</Text>
              <TextInput
                style={[styles.input, { minHeight: ms(70), textAlignVertical: 'top' }]}
                multiline
                placeholder={isHindi ? 'कार्य का विवरण लिखें...' : 'Task details...'}
                placeholderTextColor="#94A3B8"
                value={description}
                onChangeText={setDescription}
              />

              <Text style={styles.label}>{isHindi ? 'प्राथमिकता' : 'Priority'}</Text>
              <View style={styles.toggleRow}>
                {(['LOW', 'MEDIUM', 'HIGH'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.toggleBtn, priority === p && styles.toggleBtnActive]}
                    onPress={() => setPriority(p)}
                  >
                    <Text style={[styles.toggleText, priority === p && styles.toggleTextActive]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>{isHindi ? 'अंतिम तिथि' : 'Due Date'}</Text>
              <TouchableOpacity
                style={styles.dropdownTrigger}
                onPress={() => {
                  Keyboard.dismiss();
                  setDueDatePickerOpen(true);
                }}
                activeOpacity={0.8}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(8), flex: 1 }}>
                  <Ionicons name="calendar-outline" size={ms(16)} color="#C62828" />
                  <Text
                    style={[
                      styles.dropdownTriggerText,
                      !dueDate && { color: '#94A3B8' },
                    ]}
                    numberOfLines={1}
                  >
                    {dueDate || (isHindi ? 'कैलेंडर से तिथि चुनें...' : 'Tap to pick date from calendar...')}
                  </Text>
                </View>
                {dueDate ? (
                  <TouchableOpacity
                    onPress={() => setDueDate('')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close-circle" size={ms(17)} color="#94A3B8" />
                  </TouchableOpacity>
                ) : (
                  <Ionicons name="chevron-down" size={ms(16)} color="#475569" />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
                onPress={handleCreateTask}
                disabled={submitting}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>{isHindi ? 'कार्य सौंपें' : 'Assign Task'}</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Complete Remark Modal */}
      <Modal
        visible={Boolean(remarkTask)}
        transparent
        animationType="fade"
        onRequestClose={() => setRemarkTask(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[
            styles.modalOverlay,
            {
              paddingTop: Math.max(insets.top, ms(16)),
              paddingBottom: keyboardHeight > 0 ? keyboardHeight + ms(8) : bottomInset,
            },
          ]}
        >
          <View
            style={[
              styles.modalBox,
              isTablet && { maxWidth: Math.min(maxContentWidth, 480), alignSelf: 'center', width: '100%' },
            ]}
          >
            <Text style={styles.modalTitle}>{isHindi ? 'कार्य पूर्ण करें' : 'Complete Task'}</Text>
            <Text style={[styles.label, { marginTop: ms(10) }]}>
              {isHindi ? 'टिप्पणी (वैकल्पिक)' : 'Completion Remark (Optional)'}
            </Text>
            <TextInput
              style={[styles.input, { minHeight: ms(70), textAlignVertical: 'top' }]}
              multiline
              placeholder={isHindi ? 'कार्य के बारे में लिखें...' : 'Add completion note...'}
              placeholderTextColor="#94A3B8"
              value={remarkText}
              onChangeText={setRemarkText}
            />
            <View style={{ flexDirection: 'row', gap: ms(10), marginTop: ms(12) }}>
              <TouchableOpacity
                style={[styles.toggleBtn, { flex: 1 }]}
                onPress={() => setRemarkTask(null)}
              >
                <Text style={styles.toggleText}>{isHindi ? 'रद्द करें' : 'Cancel'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitBtn, { flex: 1, marginTop: 0 }]}
                onPress={() => remarkTask && handleUpdateStatus(remarkTask, remarkNextStatus, remarkText)}
              >
                <Text style={styles.submitBtnText}>{isHindi ? 'पुष्टि करें' : 'Confirm'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Global Monthly Calendar Date Picker for Due Date */}
      <DatePickerModal
        visible={dueDatePickerOpen}
        onClose={() => setDueDatePickerOpen(false)}
        initialDate={dueDate}
        title={isHindi ? 'अंतिम तिथि चुनें' : 'Select Due Date'}
        minYear={new Date().getFullYear()}
        maxYear={new Date().getFullYear() + 5}
        onSelect={(_, dateObj) => {
          const y = dateObj.getFullYear();
          const m = String(dateObj.getMonth() + 1).padStart(2, '0');
          const d = String(dateObj.getDate()).padStart(2, '0');
          setDueDate(`${y}-${m}-${d}`);
        }}
      />
    </AppScreenContainer>
  );
};

const styles = StyleSheet.create({
  responsiveWrap: { flex: 1 },
  progressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(18),
    borderTopWidth: 3.5,
    borderTopColor: '#C62828',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: ms(14),
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  progressHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: ms(10),
    marginBottom: ms(12),
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  progressHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(7),
  },
  progressHeaderIconBox: {
    width: ms(24),
    height: ms(24),
    borderRadius: ms(7),
    backgroundColor: '#FCE8E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressHeaderLabel: {
    fontSize: ms(11),
    fontWeight: '800',
    color: '#C62828',
    letterSpacing: 0.6,
  },
  progressTotalBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: ms(9),
    paddingVertical: ms(3),
    borderRadius: ms(10),
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  progressTotalBadgeText: {
    fontSize: ms(11),
    fontWeight: '800',
    color: '#334155',
  },
  progressBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(14),
  },
  progressPctText: {
    fontSize: ms(20),
    fontWeight: '800',
    fontFamily: Platform.select({ ios: 'AvenirNext-Bold', android: 'sans-serif-condensed' }),
    color: '#0F172A',
    lineHeight: ms(22),
  },
  progressPctSub: {
    fontSize: ms(8.5),
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
    marginTop: ms(1),
  },
  progressInfoWrap: {
    flex: 1,
    minWidth: 0,
    gap: ms(8),
  },
  progressBarItem: {
    gap: ms(4),
  },
  progressBarLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressDot: {
    width: ms(7),
    height: ms(7),
    borderRadius: ms(3.5),
  },
  progressBarLabel: {
    fontSize: ms(11.5),
    fontWeight: '700',
    color: '#334155',
  },
  progressBarCount: {
    fontSize: ms(12),
    fontWeight: '800',
    color: '#0F172A',
  },
  progressBarPct: {
    fontSize: ms(10.5),
    fontWeight: '600',
    color: '#64748B',
  },
  progressBarTrack: {
    height: ms(5),
    borderRadius: ms(3),
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: ms(3),
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(4),
    backgroundColor: '#C62828',
    paddingHorizontal: ms(10),
    paddingVertical: ms(6),
    borderRadius: ms(8),
  },
  addBtnText: { color: '#FFFFFF', fontSize: ms(12), fontWeight: '700' },
  filterBar: {
    flexGrow: 0,
    backgroundColor: '#FFF5F5',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(198,40,40,0.14)',
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: ms(10),
    gap: ms(8),
  },
  filterPill: {
    paddingHorizontal: ms(12),
    paddingVertical: ms(6),
    borderRadius: ms(16),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: { backgroundColor: '#C62828', borderColor: '#C62828' },
  filterText: { fontSize: ms(12), fontWeight: '700', color: '#475569' },
  filterTextActive: { color: '#FFFFFF' },
  listContent: { padding: spacing.md, gap: ms(12) },
  centerBox: { paddingVertical: ms(60), alignItems: 'center' },
  emptyBox: { paddingVertical: ms(60), alignItems: 'center', gap: ms(8) },
  emptyIconCircle: {
    width: ms(64),
    height: ms(64),
    borderRadius: ms(32),
    backgroundColor: '#FCE8E8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(6),
  },
  emptyTitle: { fontSize: ms(15), fontWeight: '800', color: '#0F172A' },
  emptySub: { fontSize: ms(12), color: '#64748B', textAlign: 'center', paddingHorizontal: ms(28) },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(16),
    borderTopWidth: 3,
    borderTopColor: '#C62828',
    padding: ms(14),
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: ms(6),
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: ms(8) },
  cardTitle: { flex: 1, fontSize: ms(15), fontWeight: '800', color: '#0F172A' },
  cardDesc: { fontSize: ms(13), color: '#475569', lineHeight: ms(18) },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: ms(8), marginTop: ms(2) },
  metaText: { flex: 1, fontSize: ms(12), color: '#475569', fontWeight: '600' },
  badge: { paddingHorizontal: ms(8), paddingVertical: ms(3), borderRadius: ms(6) },
  badgeText: { fontSize: ms(10), fontWeight: '800' },
  dueText: { fontSize: ms(11.5), color: '#64748B', fontWeight: '600' },
  remarkText: { fontSize: ms(12), color: '#0F766E', fontStyle: 'italic' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: ms(8), marginTop: ms(6) },
  actionBtn: { paddingHorizontal: ms(12), paddingVertical: ms(7), borderRadius: ms(8) },
  startBtn: { backgroundColor: '#1D4ED8' },
  completeBtn: { backgroundColor: '#15803D' },
  deleteBtn: { backgroundColor: '#FEE2E2' },
  actionBtnText: { color: '#FFFFFF', fontSize: ms(12), fontWeight: '700' },
  deleteBtnText: { color: '#B91C1C', fontSize: ms(12), fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    paddingHorizontal: ms(16),
  },
  modalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(18),
    borderTopWidth: 3.5,
    borderTopColor: '#C62828',
    padding: ms(16),
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: ms(12),
    paddingBottom: ms(10),
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: { fontSize: ms(16), fontWeight: '800', color: '#0F172A' },
  toggleRow: { flexDirection: 'row', gap: ms(8), marginBottom: ms(10) },
  toggleBtn: {
    flex: 1,
    paddingVertical: ms(8),
    borderRadius: ms(8),
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  toggleBtnActive: { backgroundColor: '#C62828' },
  toggleText: { fontSize: ms(12), fontWeight: '700', color: '#475569' },
  toggleTextActive: { color: '#FFFFFF' },
  label: { fontSize: ms(12), fontWeight: '700', color: '#334155', marginBottom: ms(4), marginTop: ms(6) },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: ms(10),
    paddingHorizontal: ms(10),
    paddingVertical: ms(8),
    fontSize: ms(13),
    color: '#0F172A',
    backgroundColor: '#FAF8F2',
    marginBottom: ms(6),
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: ms(10),
    paddingHorizontal: ms(12),
    paddingVertical: ms(10),
    backgroundColor: '#FAF8F2',
    marginBottom: ms(6),
    gap: ms(8),
  },
  dropdownTriggerText: { flex: 1, fontSize: ms(13), fontWeight: '600', color: '#0F172A' },
  dropdownPanel: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: ms(10),
    backgroundColor: '#FFFFFF',
    marginBottom: ms(8),
    overflow: 'hidden',
  },
  dropdownSearchInput: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: ms(10),
    paddingVertical: ms(8),
    fontSize: ms(12.5),
    color: '#0F172A',
    backgroundColor: '#FAF8F2',
  },
  dropdownBox: {
    maxHeight: ms(150),
  },
  dropdownEmptyText: {
    padding: ms(12),
    fontSize: ms(12),
    color: '#64748B',
    textAlign: 'center',
  },
  dropdownItem: {
    paddingHorizontal: ms(10),
    paddingVertical: ms(9),
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownItemActive: { backgroundColor: '#FFF5F5' },
  dropdownText: { fontSize: ms(12.5), color: '#1E293B' },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: ms(10),
    paddingVertical: ms(8),
    borderRadius: ms(10),
    marginBottom: ms(8),
  },
  selectedChipText: { fontSize: ms(12.5), fontWeight: '700', color: '#15803D', flex: 1 },
  submitBtn: {
    backgroundColor: '#C62828',
    borderRadius: ms(12),
    paddingVertical: ms(12),
    alignItems: 'center',
    marginTop: ms(12),
  },
  submitBtnText: { color: '#FFFFFF', fontSize: ms(14), fontWeight: '800' },
});
