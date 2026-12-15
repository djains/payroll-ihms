import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './RolePermissionsScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { superadminApi, apiClient } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { useTranslation } from '../../../i18n';

interface RoleItem {
  id: number;
  name: string;
  permissions?: Array<{ menu_id: number; permission: string }>;
}

interface FeatureModuleConfig {
  id: string;
  name: string;
  nameHi: string;
  icon: string;
  menuIds: number[];
  syncMenuIds?: number[];
  menuName: string;
  category: string;
  categoryHi: string;
}

const PERM_RANK: Record<string, number> = { I: 0, R: 1, U: 2, C: 3, D: 4 };

const MODULE_FEATURES: FeatureModuleConfig[] = [
  { id: 'attendance', name: 'Shift Attendance & Punch', nameHi: 'शिफ्ट उपस्थिति और पंच', icon: 'finger-print-outline', menuIds: [54, 48], menuName: 'Attendance Sheet', category: 'Core Operations', categoryHi: 'मुख्य संचालन' },
  { id: 'leave_apply', name: 'Leave Application (Apply Leave)', nameHi: 'अवकाश आवेदन (अवकाश लागू करें)', icon: 'time-outline', menuIds: [14], menuName: 'Leave Apply', category: 'Core Operations', categoryHi: 'मुख्य संचालन' },
  { id: 'leave_approval', name: 'Unit Leave Approvals (Leave List)', nameHi: 'यूनिट अवकाश स्वीकृति (अवकाश सूची)', icon: 'checkmark-circle-outline', menuIds: [22, 100], menuName: 'Leave Request', category: 'Supervisor & Quality', categoryHi: 'सुपरवाइज़र और गुणवत्ता' },
  { id: 'salary', name: 'Salary Slip & Compensation', nameHi: 'वेतन पर्ची और मुआवजा', icon: 'document-text-outline', menuIds: [90, 28], menuName: 'Staff Salary Details', category: 'Payroll & HR', categoryHi: 'वेतन और एचआर' },
  // kyc grants Employee Master (6) + Android Document (70) so worker can upload their own docs; sync strictly on Menu 6 so Document Verify stays separate
  { id: 'kyc', name: 'Aadhaar / PAN KYC Dossier & Documents', nameHi: 'आधार / पैन केवाईसी और दस्तावेज़', icon: 'shield-checkmark-outline', menuIds: [6, 70], syncMenuIds: [6], menuName: 'Employee Master', category: 'Payroll & HR', categoryHi: 'वेतन और एचआर' },
  { id: 'work_proof', name: 'Working Proof Photos', nameHi: 'कार्य प्रमाण फ़ोटो', icon: 'camera-outline', menuIds: [122], menuName: 'Branchwise image upload', category: 'Field Operations', categoryHi: 'फील्ड संचालन' },
  { id: 'site_audit', name: '6-Point Site Audit', nameHi: '6-बिंदु साइट ऑडिट', icon: 'clipboard-outline', menuIds: [73], menuName: 'Site Audit', category: 'Supervisor & Quality', categoryHi: 'सुपरवाइज़र और गुणवत्ता' },
  { id: 'chemicals', name: 'Housekeeping Materials / Stock', nameHi: 'हाउसकीपिंग सामग्री / स्टॉक', icon: 'flask-outline', menuIds: [65], menuName: 'Item Master', category: 'Field Operations', categoryHi: 'फील्ड संचालन' },
  { id: 'petty_cash', name: 'Petty Cash Claims', nameHi: 'खुदरा नकदी दावे', icon: 'cash-outline', menuIds: [135], menuName: 'Petty Cash Android', category: 'Finance & Claims', categoryHi: 'वित्त और दावे' },
  { id: 'travel', name: 'Conveyance & Travel Expense', nameHi: 'वाहन और यात्रा व्यय', icon: 'car-outline', menuIds: [37], menuName: 'Travel Expense', category: 'Finance & Claims', categoryHi: 'वित्त और दावे' },
  { id: 'recruitment', name: 'Spot Recruitment / Hiring', nameHi: 'त्वरित भर्ती / नियुक्ति', icon: 'person-add-outline', menuIds: [75], menuName: 'Employee Recruitment', category: 'Field Operations', categoryHi: 'फील्ड संचालन' },
  // doc_verify gates the Document Verify card on Menu 145 ('Document Verify') + grants Menu 70 for backend review PATCH
  { id: 'doc_verify', name: 'Document Verify (KYC Review & Approve)', nameHi: 'दस्तावेज़ सत्यापन (केवाईसी समीक्षा और स्वीकृति)', icon: 'id-card-outline', menuIds: [145, 70], syncMenuIds: [145], menuName: 'Document Verify', category: 'Payroll & HR', categoryHi: 'वेतन और एचआर' },
  { id: 'holiday_master', name: 'Holiday Master (Gazetted Holidays)', nameHi: 'अवकाश मास्टर (राजपत्रित अवकाश)', icon: 'calendar-outline', menuIds: [], menuName: 'Holiday Master', category: 'Core Operations', categoryHi: 'मुख्य संचालन' },
  { id: 'task_assign', name: 'Task Assignment (View & Update Tasks)', nameHi: 'कार्य आवंटन (कार्य देखें और अपडेट करें)', icon: 'checkbox-outline', menuIds: [], menuName: 'To Do List', category: 'Core Operations', categoryHi: 'मुख्य संचालन' },
];

export const RolePermissionsScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { goBack } = useNavigation();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [loadingRoles, setLoadingRoles] = useState(true);
  const [saving, setSaving] = useState(false);
  const [shiftReadMenuIds, setShiftReadMenuIds] = useState<number[]>([42, 43]);
  const [moduleFeatures, setModuleFeatures] = useState(MODULE_FEATURES);
  // name -> id map built from live menu tree (used at save time)
  const menuNameToIdRef = useRef<Record<string, number>>({});

  // Matrix: { [moduleId]: { r: boolean, c: boolean, u: boolean, d: boolean } }
  const [permissionsMatrix, setPermissionsMatrix] = useState<
    Record<string, { r: boolean; c: boolean; u: boolean; d: boolean }>
  >({});


  // Calculate enabled count
  const enabledCount = useMemo(() => {
    let count = 0;
    moduleFeatures.forEach((m) => {
      const p = permissionsMatrix[m.id];
      if (p && (p.r || p.c || p.u || p.d)) {
        count += 1;
      }
    });
    return count;
  }, [permissionsMatrix, moduleFeatures]);

  // Apply matrix for a given role directly from its database permissions
  const syncMatrixForRole = (roleItem?: RoleItem) => {
    if (!roleItem) return;

    const initMat: Record<string, { r: boolean; c: boolean; u: boolean; d: boolean }> = {};
    const rolePermMap = new Map<number, string>();
    if (roleItem.permissions && Array.isArray(roleItem.permissions)) {
      roleItem.permissions.forEach((p: any) => {
        const mId = p.menu_id || p.menu?.id;
        const permVal = String(p.permission || '').toUpperCase();
        const isInFeatures = moduleFeatures.some(
          (mod) => (mod.syncMenuIds || mod.menuIds).includes(mId)
        );
        if (mId && permVal && permVal !== 'I' && (permVal !== 'D' || isInFeatures)) {
          rolePermMap.set(mId, permVal);
        }
      });
    }

    moduleFeatures.forEach((m) => {
      let maxLvl = '';
      const targetIds = m.syncMenuIds || m.menuIds;
      targetIds.forEach((id) => {
        const l = rolePermMap.get(id);
        if (l && (PERM_RANK[l] || 0) >= (PERM_RANK[maxLvl] || 0)) {
          maxLvl = l;
        }
      });
      initMat[m.id] = {
        r: maxLvl === 'R' || maxLvl === 'U' || maxLvl === 'C' || maxLvl === 'D',
        u: maxLvl === 'U' || maxLvl === 'C' || maxLvl === 'D', // In backend RBAC, C (Level 3) includes Update + View
        c: maxLvl === 'C' || maxLvl === 'D',
        d: maxLvl === 'D',
      };
    });

    setPermissionsMatrix(initMat);
  };

  useEffect(() => {
    // Dynamically resolve Shift Calendar, Shift Creation, Document Verify & Holiday Master IDs
    // Query both /api/menu/ (tree) and /api/auth/menus/?page_size=all (MenuItemCrudViewSet)
    Promise.all([
      superadminApi.getMenuTree().catch(() => null),
      apiClient.get<any>('/api/auth/menus/?page_size=all').catch(() => null),
    ]).then(([mRes, allMenusRes]) => {
      const shiftIds: number[] = [];
      let docVerifyId: number | null = null;
      let exactHolidayId: number | null = null;
      const fallbackHolidayIds: number[] = [];
      let exactTaskId: number | null = null;
      const fallbackTaskIds: number[] = [];
      const walk = (nodes: any[]) => {
        nodes.forEach((n) => {
          const nm = String(n.name || n.menu || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const desc = String(n.description || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const clickEvt = String(n.click_evt || '').trim().toLowerCase();
          const idVal = Number(n.id);
          if (idVal && nm) {
            menuNameToIdRef.current[nm] = idVal;
          }
          if (nm === 'shift calendar' || nm === 'shift creation') {
            if (idVal && !shiftIds.includes(idVal)) shiftIds.push(idVal);
          }
          if (nm === 'document verify') {
            if (idVal) docVerifyId = idVal;
          }
          if (nm === 'holiday master' || desc === 'holiday master') {
            if (idVal) exactHolidayId = idVal;
          } else if (nm.includes('holiday') || desc.includes('holiday') || clickEvt.includes('holiday')) {
            if (idVal && !fallbackHolidayIds.includes(idVal)) fallbackHolidayIds.push(idVal);
          }
          if (nm === 'to do list' || desc === 'to do list' || nm === 'todo list') {
            if (idVal) exactTaskId = idVal;
          } else if (
            nm.includes('to do') ||
            nm.includes('todo') ||
            nm.includes('assigned task') ||
            desc.includes('to do') ||
            clickEvt.includes('todo') ||
            clickEvt.includes('task')
          ) {
            if (idVal && !fallbackTaskIds.includes(idVal)) fallbackTaskIds.push(idVal);
          }
          if (Array.isArray(n.children)) walk(n.children);
        });
      };

      if (mRes?.success && mRes.data) {
        const items: any[] = Array.isArray(mRes.data) ? mRes.data : mRes.data.results || [];
        walk(items);
      }
      if (allMenusRes?.success && allMenusRes.data) {
        const allItems: any[] = Array.isArray(allMenusRes.data) ? allMenusRes.data : allMenusRes.data.results || [];
        walk(allItems);
      }

      const resolvedHolidayIds = exactHolidayId ? [exactHolidayId] : fallbackHolidayIds;
      const resolvedTaskIds = exactTaskId ? [exactTaskId] : fallbackTaskIds;
      if (shiftIds.length > 0) setShiftReadMenuIds(shiftIds);
      if (docVerifyId || resolvedHolidayIds.length > 0 || resolvedTaskIds.length > 0) {
        setModuleFeatures((prev) =>
          prev.map((m) => {
            if (m.id === 'doc_verify' && docVerifyId) {
              return { ...m, menuIds: [docVerifyId, 70], syncMenuIds: [docVerifyId] };
            }
            if (m.id === 'holiday_master' && resolvedHolidayIds.length > 0) {
              return { ...m, menuIds: resolvedHolidayIds, syncMenuIds: resolvedHolidayIds };
            }
            if (m.id === 'task_assign' && resolvedTaskIds.length > 0) {
              return { ...m, menuIds: resolvedTaskIds, syncMenuIds: resolvedTaskIds };
            }
            return m;
          })
        );
      }
    }).catch(() => {});

    superadminApi.getRoles().then((res) => {
      if (res.success && res.data) {
        const list: any[] = Array.isArray(res.data)
          ? res.data
          : (res.data as any).results || [];

        const employeeRoles = list.filter((r) => {
          const n = (r.name || '').toLowerCase();
          return !n.startsWith('company admin') && n !== 'admin' && n !== 'superadmin';
        });

        setRoles(employeeRoles);
        if (employeeRoles.length > 0) {
          setSelectedRoleId(employeeRoles[0].id);
          syncMatrixForRole(employeeRoles[0]);
        }
      }
      setLoadingRoles(false);
    }).catch(() => setLoadingRoles(false));
  }, []);

  // Re-sync matrix whenever dynamic moduleFeatures, roles, or selectedRoleId updates (avoids stale closure on mount)
  useEffect(() => {
    if (!selectedRoleId) return;
    const roleItem = roles.find((r) => r.id === selectedRoleId);
    if (roleItem) {
      syncMatrixForRole(roleItem);
    }
  }, [moduleFeatures, roles, selectedRoleId]);

  const handleSelectRole = (role: RoleItem) => {
    setSelectedRoleId(role.id);
    syncMatrixForRole(role);
  };

  const togglePermission = (moduleId: string, action: 'r' | 'c' | 'u' | 'd') => {
    setPermissionsMatrix((prev) => {
      const current = prev[moduleId] || { r: false, c: false, u: false, d: false };
      const next = { ...current };

      if (action === 'd') {
        const turnOn = !current.d;
        next.d = turnOn;
        if (turnOn) {
          next.c = true;
          next.u = true;
          next.r = true;
        }
      } else if (action === 'c') {
        const turnOn = !current.c;
        next.c = turnOn;
        if (turnOn) {
          next.u = true;
          next.r = true;
        } else {
          next.d = false; // Cannot have Delete without Create
        }
      } else if (action === 'u') {
        const turnOn = !current.u;
        next.u = turnOn;
        if (turnOn) {
          next.r = true;
        } else {
          // Disabling Update also disables Create & Delete because in backend RBAC,
          // Level C (Create) and Level D (Delete) inherently grant Update permission.
          next.c = false;
          next.d = false;
        }
      } else if (action === 'r') {
        const turnOn = !current.r;
        next.r = turnOn;
        if (!turnOn) {
          // Disabling Read turns off all permissions
          next.u = false;
          next.c = false;
          next.d = false;
        }
      }

      return {
        ...prev,
        [moduleId]: next,
      };
    });
  };

  // Quick Presets
  const applyPreset = (preset: 'standard' | 'view_only' | 'clear') => {
    const newMat: Record<string, { r: boolean; c: boolean; u: boolean; d: boolean }> = {};
    moduleFeatures.forEach((m) => {
      if (preset === 'standard') {
        newMat[m.id] = { r: true, c: true, u: true, d: false };
      } else if (preset === 'view_only') {
        newMat[m.id] = { r: true, c: false, u: false, d: false };
      } else {
        newMat[m.id] = { r: false, c: false, u: false, d: false };
      }
    });
    setPermissionsMatrix(newMat);
    showToast({
      type: 'info',
      title: isHindi ? 'प्रीसेट लागू किया गया' : 'Preset Applied',
      message:
        preset === 'standard'
          ? isHindi
            ? 'सभी सुविधाओं के लिए पढ़ें, बनाएं और अपडेट करें सक्षम किया गया।'
            : 'Read, Create & Update enabled for all features.'
          : preset === 'view_only'
            ? isHindi
              ? 'सभी सुविधाओं के लिए केवल-पढ़ने की अनुमति सेट की गई।'
              : 'Read-only access set for all features.'
            : isHindi
              ? 'सभी अनुमतियां हटा दी गईं।'
              : 'All permissions cleared.',
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedRoleId) return;
    setSaving(true);
    const selectedRole = roles.find((r) => r.id === selectedRoleId);
    if (!selectedRole) return;

    // Convert matrix state into deduplicated backend menu permissions (highest rank wins per menu_id)
    const permByMenuId = new Map<number, string>();
    const addPerm = (mId: number, lvl: string) => {
      if (mId <= 0 || !lvl) return;
      const prev = permByMenuId.get(mId);
      if (!prev || (PERM_RANK[lvl] || 0) > (PERM_RANK[prev] || 0)) {
        permByMenuId.set(mId, lvl);
      }
    };

    moduleFeatures.forEach((mod) => {
      const p = permissionsMatrix[mod.id];
      if (!p) return;
      let permLevel = '';
      if (p.d) permLevel = 'D';
      else if (p.c) permLevel = 'C';
      else if (p.u) permLevel = 'U';
      else if (p.r) permLevel = 'R';

      if (permLevel) {
        const resolvedIds =
          mod.menuIds.length > 0
            ? mod.menuIds
            : menuNameToIdRef.current[mod.menuName.toLowerCase()]
              ? [menuNameToIdRef.current[mod.menuName.toLowerCase()]]
              : [];
        resolvedIds.forEach((mId) => addPerm(mId, permLevel));
        // Grant Read-only ('R') on Shift Calendar & Shift Creation when Shift Attendance & Punch is enabled
        if (mod.id === 'attendance') {
          shiftReadMenuIds.forEach((sId) => addPerm(sId, 'R'));
        }
      }
    });

    const permissionsPayload: Array<{ menu_id: number; permission: string }> = Array.from(
      permByMenuId.entries()
    ).map(([menu_id, permission]) => ({ menu_id, permission }));

    try {
      // Live patch to backend database
      const res = await superadminApi.updateRolePermissions(selectedRoleId, {
        name: selectedRole.name,
        permissions: permissionsPayload,
      });

      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'सहेजा गया!' : 'Saved!',
          message: isHindi
            ? `${selectedRole.name} की अनुमतियां डेटाबेस में सफलतापूर्वक अपडेट की गईं।`
            : `${selectedRole.name} permissions updated successfully in database.`,
        });

        // Re-fetch fresh live roles directly from the database
        try {
          const freshRes = await superadminApi.getRoles();
          if (freshRes.success && freshRes.data) {
            const list: any[] = Array.isArray(freshRes.data)
              ? freshRes.data
              : (freshRes.data as any).results || [];

            const employeeRoles = list.filter((r) => {
              const n = (r.name || '').toLowerCase();
              return !n.startsWith('company admin') && n !== 'admin' && n !== 'superadmin';
            });

            setRoles(employeeRoles);
            const updatedRole = employeeRoles.find((r) => r.id === selectedRoleId);
            if (updatedRole) {
              syncMatrixForRole(updatedRole);
            }
          }
        } catch (_) {
          // If immediate refetch has latency, keep state updated with saved permissions
          setRoles((prev) =>
            prev.map((r) =>
              r.id === selectedRoleId
                ? { ...r, permissions: permissionsPayload }
                : r
            )
          );
        }
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'त्रुटि' : 'Error',
          message: res.error || (isHindi ? 'अनुमतियां अपडेट करने में विफल।' : 'Failed to update permissions.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'नेटवर्क त्रुटि' : 'Network Error',
        message: e?.message || (isHindi ? 'बैकएंड से कनेक्ट करने में विफल।' : 'Failed to connect to backend.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const selectedRoleName =
    roles.find((r) => r.id === selectedRoleId)?.name ||
    (isHindi ? 'कार्यबल भूमिका' : 'Workforce Role');

  return (
    <AppScreenContainer
      style={styles.container}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'भूमिका RBAC' : 'Role RBAC'}
          subtitle={isHindi ? 'स्टाफ सुविधा पहुंच कॉन्फ़िगर करें' : 'Configure Staff Feature Access'}
          onBack={goBack}
          rightComponent={
            <TouchableOpacity
              style={styles.saveBtn}
              activeOpacity={0.8}
              onPress={handleSavePermissions}
              disabled={saving}
            >
              <Ionicons name="save-outline" size={14} color="#FFFFFF" />
              <Text style={styles.saveBtnText}>
                {saving
                  ? isHindi
                    ? 'सहेजा जा रहा है...'
                    : 'Saving...'
                  : isHindi
                    ? 'मैट्रिक्स सहेजें'
                    : 'Save Matrix'}
              </Text>
            </TouchableOpacity>
          }
        />
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.contentWrap, { paddingBottom: bottomInset + 40 }]}
      >
        {/* Role Horizontal Selector Card */}
        <View style={styles.roleSelectorCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Ionicons name="people-outline" size={15} color="#C62828" />
            <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
              {isHindi ? 'कार्यबल भूमिका चुनें' : 'Select Workforce Role'}
            </Text>
          </View>

          {loadingRoles ? (
            <ActivityIndicator size="small" color="#C62828" style={{ paddingVertical: 10 }} />
          ) : roles.length === 0 ? (
            <Text style={{ fontSize: 12, color: '#EF4444', fontStyle: 'italic', paddingVertical: 4 }}>
              {isHindi
                ? 'कोई कर्मचारी भूमिका नहीं मिली। कृपया पहले भूमिका बनाएं में एक भूमिका बनाएं।'
                : 'No employee roles found. Please create a role in Create Role first.'}
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roleScroll}>
              {roles.map((r) => {
                const isSel = selectedRoleId === r.id;
                return (
                  <TouchableOpacity
                    key={r.id}
                    style={[styles.roleChip, isSel && styles.roleChipActive]}
                    onPress={() => handleSelectRole(r)}
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name="person-outline"
                      size={13}
                      color={isSel ? '#FFFFFF' : '#C62828'}
                    />
                    <Text style={[styles.roleChipText, isSel && styles.roleChipTextActive]}>
                      {r.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Responsive Stats & Presets Card */}
        <View style={styles.statsCard}>
          <View style={styles.statsRow}>
            <View style={styles.statsBadge}>
              <Ionicons name="shield-checkmark-outline" size={13} color="#C62828" />
              <Text style={styles.statsBadgeText}>
                {enabledCount} / {moduleFeatures.length} {isHindi ? 'सक्रिय' : 'Active'}
              </Text>
            </View>
            <Text style={styles.roleLabelText} numberOfLines={1}>
              {isHindi ? 'भूमिका' : 'Role'}: <Text style={{ color: '#C62828', fontWeight: '800' }}>{selectedRoleName}</Text>
            </Text>
          </View>

          <View style={styles.presetsRow}>
            <TouchableOpacity
              style={styles.presetBtn}
              onPress={() => applyPreset('standard')}
              activeOpacity={0.75}
            >
              <Text style={styles.presetBtnText}>
                {isHindi ? 'मानक (R+C)' : 'Standard (R+C)'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetBtn}
              onPress={() => applyPreset('view_only')}
              activeOpacity={0.75}
            >
              <Text style={styles.presetBtnText}>
                {isHindi ? 'केवल देखें (R)' : 'View Only (R)'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetBtn}
              onPress={() => applyPreset('clear')}
              activeOpacity={0.75}
            >
              <Text style={[styles.presetBtnText, { color: '#EF4444' }]}>
                {isHindi ? 'हटाएं' : 'Clear'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Section Header with Legend */}
        <View style={styles.matrixHeader}>
          <Text style={styles.matrixHeaderTitle}>
            {isHindi ? 'सुविधा मैट्रिक्स' : 'Features Matrix'}
          </Text>
          <View style={styles.matrixLegendRow}>
            <Text style={[styles.legendItem, { color: '#2563EB' }]}>
              {isHindi ? 'R:पढ़ें' : 'R:Read'}
            </Text>
            <Text style={[styles.legendItem, { color: '#059669' }]}>
              {isHindi ? 'C:बनाएं' : 'C:Create'}
            </Text>
            <Text style={[styles.legendItem, { color: '#D97706' }]}>
              {isHindi ? 'U:अपडेट' : 'U:Update'}
            </Text>
            <Text style={[styles.legendItem, { color: '#DC2626' }]}>
              {isHindi ? 'D:हटाएं' : 'D:Delete'}
            </Text>
          </View>
        </View>

        {/* Feature Permissions Matrix Cards */}
        {moduleFeatures.map((mod) => {
          const perms = permissionsMatrix[mod.id] || {
            r: false,
            c: false,
            u: false,
            d: false,
          };

          return (
            <View key={mod.id} style={styles.moduleCard}>
              <View style={styles.moduleHeader}>
                <View style={styles.moduleIconWrap}>
                  <Ionicons name={mod.icon} size={17} color="#C62828" />
                </View>
                <View style={styles.moduleTitleWrap}>
                  <Text style={styles.moduleName} numberOfLines={1} ellipsizeMode="tail">
                    {isHindi ? mod.nameHi : mod.name}
                  </Text>
                  <View style={styles.categoryBadge}>
                    <Text style={styles.moduleCategory}>
                      {isHindi ? mod.categoryHi : mod.category}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 4-Column High-Contrast Responsive CRUD Pills */}
              <View style={styles.crudGrid}>
                {/* READ */}
                <TouchableOpacity
                  style={[styles.crudPill, perms.r && styles.crudPillActiveR]}
                  onPress={() => togglePermission(mod.id, 'r')}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.crudLetter, perms.r && styles.crudLetterActiveR]}>
                    R
                  </Text>
                  <Text style={[styles.crudSubLabel, perms.r && styles.crudSubLabelActiveR]}>
                    {isHindi ? 'पढ़ें' : 'READ'}
                  </Text>
                </TouchableOpacity>

                {/* CREATE */}
                <TouchableOpacity
                  style={[styles.crudPill, perms.c && styles.crudPillActiveC]}
                  onPress={() => togglePermission(mod.id, 'c')}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.crudLetter, perms.c && styles.crudLetterActiveC]}>
                    C
                  </Text>
                  <Text style={[styles.crudSubLabel, perms.c && styles.crudSubLabelActiveC]}>
                    {isHindi ? 'बनाएं' : 'CREATE'}
                  </Text>
                </TouchableOpacity>

                {/* UPDATE */}
                <TouchableOpacity
                  style={[styles.crudPill, perms.u && styles.crudPillActiveU]}
                  onPress={() => togglePermission(mod.id, 'u')}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.crudLetter, perms.u && styles.crudLetterActiveU]}>
                    U
                  </Text>
                  <Text style={[styles.crudSubLabel, perms.u && styles.crudSubLabelActiveU]}>
                    {isHindi ? 'अपडेट' : 'UPDATE'}
                  </Text>
                </TouchableOpacity>

                {/* DELETE */}
                <TouchableOpacity
                  style={[styles.crudPill, perms.d && styles.crudPillActiveD]}
                  onPress={() => togglePermission(mod.id, 'd')}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.crudLetter, perms.d && styles.crudLetterActiveD]}>
                    D
                  </Text>
                  <Text style={[styles.crudSubLabel, perms.d && styles.crudSubLabelActiveD]}>
                    {isHindi ? 'हटाएं' : 'DELETE'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
      </ScrollView>

    </AppScreenContainer>
  );
};
