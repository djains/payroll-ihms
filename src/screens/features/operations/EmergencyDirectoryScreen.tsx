import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { ms } from '../../../theme/responsive';
import { styles } from './EmergencyDirectoryScreen.styles';
import { AppScreenContainer } from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useAuthStore } from '../../../store/authStore';
import { useTenantStore } from '../../../store/tenantStore';
import { apiClient } from '../../../api/client';
import { API_ENDPOINTS } from '../../../api/config';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { useTranslation } from '../../../i18n';
import { brand, HEADING_FONT } from '../../../theme/brand';

const CRIMSON = brand.crimson;

// Clear icon per contact type
const CONTACT_ICONS: Record<string, string> = {
  police: 'police-badge-outline',
  medical: 'ambulance',
  fire: 'fire-truck',
  building: 'office-building-marker-outline',
  shield: 'shield-account-outline',
};
const contactIcon = (c: { icon: string; id: string; category: string }) => {
  if (c.category === 'FIELD_OFFICER') return 'account-hard-hat';
  if (c.id === 'unit-ops-head') return 'account-tie-outline';
  return CONTACT_ICONS[c.icon] || 'account-outline';
};

interface ContactItem {
  id: string;
  name: string;
  nameHi?: string;
  role: string;
  roleHi?: string;
  phone: string;
  email?: string;
  icon: string;
  category: 'SITE_HEAD' | 'FIELD_OFFICER' | 'EMERGENCY_HELPLINE';
  badgeBg?: string;
  badgeColor?: string;
}

const STATIC_EMERGENCY_SERVICES: ContactItem[] = [
  {
    id: 'emg-1',
    name: 'National Emergency Response (Police / PCR)',
    nameHi: 'राष्ट्रीय आपातकालीन प्रतिक्रिया (पुलिस / पीसीआर)',
    role: 'Central Emergency Control Desk',
    roleHi: 'केंद्रीय आपातकालीन नियंत्रण डेस्क',
    phone: '112',
    icon: 'police',
    category: 'EMERGENCY_HELPLINE',
    badgeBg: '#EFF6FF',
    badgeColor: '#1D4ED8',
  },
  {
    id: 'emg-2',
    name: 'Ambulance & Trauma Medical Care',
    nameHi: 'एम्बुलेंस और ट्रॉमा चिकित्सा सेवा',
    role: 'Emergency Medical Services (EMS)',
    roleHi: 'आपातकालीन चिकित्सा सेवाएं (EMS)',
    phone: '108',
    icon: 'medical',
    category: 'EMERGENCY_HELPLINE',
    badgeBg: '#FEF2F2',
    badgeColor: '#DC2626',
  },
  {
    id: 'emg-3',
    name: 'Fire Control Room & Disaster Rescue',
    nameHi: 'अग्निशमन नियंत्रण कक्ष और आपदा बचाव',
    role: 'Fire & Rescue Authority',
    roleHi: 'अग्निशमन एवं बचाव प्राधिकरण',
    phone: '101',
    icon: 'fire',
    category: 'EMERGENCY_HELPLINE',
    badgeBg: '#FFF7ED',
    badgeColor: '#EA580C',
  },
];

export const EmergencyDirectoryScreen: React.FC = () => {
  const { goBack } = useNavigation();
  const { currentUser } = useAuthStore();
  const { currentCompany } = useTenantStore();
  const { isHindi } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [siteContacts, setSiteContacts] = useState<ContactItem[]>([]);
  const [fieldOfficers, setFieldOfficers] = useState<ContactItem[]>([]);

  const unitCode =
    currentUser?.branchOrUnit ||
    (currentUser as any)?.scope?.unit_code ||
    (currentUser as any)?.unitCode ||
    '';

  const unitName =
    (currentUser as any)?.scope?.unit_name ||
    currentUser?.branchOrUnit ||
    (isHindi ? 'आवंटित साइट' : 'Assigned Site');

  const fetchDirectoryFromSQL = useCallback(async () => {
    try {
      // 1. Fetch live Unit Master details (Location Head, Operations Head, Admin Head from master_unit / pay_unit_master)
      // 2. Fetch live Field Officers & Supervisors deployed at this unit from pay_employee_master
      const [unitRes, empRes] = await Promise.allSettled([
        apiClient.get<any>(`/api/masters/units/?unit_code=${encodeURIComponent(unitCode)}`),
        apiClient.get<any>(`${API_ENDPOINTS.EMPLOYEES}?unit_code=${encodeURIComponent(unitCode)}&active=1`),
      ]);

      const headsList: ContactItem[] = [];

      // Parse Live Unit Master
      if (unitRes.status === 'fulfilled' && unitRes.value.success && unitRes.value.data) {
        const rawData = unitRes.value.data;
        const uList = Array.isArray(rawData) ? rawData : rawData.results || [rawData];
        const u = uList.find((item: any) => String(item.unit_code || '').trim() === unitCode) || uList[0];

        if (u) {
          // Location Head
          if (u.location_head_name || u.LocationHead_Name) {
            const name = (u.location_head_name || u.LocationHead_Name || '').trim();
            const phone = (u.location_head_mobile || u.LocationHead_mobileno || '').trim();
            const email = (u.location_head_email || u.LocationHead_Emailid || '').trim();
            if (phone) {
              headsList.push({
                id: 'unit-loc-head',
                name: `${u.location_head_title || 'Mr.'} ${name}`.trim(),
                role: 'Site Location Head (Incharge)',
                roleHi: 'साइट लोकेशन प्रमुख (प्रभारी)',
                phone,
                email,
                icon: 'building',
                category: 'SITE_HEAD',
                badgeBg: '#DCFCE7',
                badgeColor: '#15803D',
              });
            }
          }

          // Operations Head
          if (u.operation_head_name || u.OperationHead_Name) {
            const name = (u.operation_head_name || u.OperationHead_Name || '').trim();
            const phone = (u.operation_head_mobile || u.OperationHead_Mobileno || '').trim();
            const email = (u.operation_head_email || u.OperationHead_EmailId || '').trim();
            if (phone) {
              headsList.push({
                id: 'unit-ops-head',
                name: `${u.operation_head_title || 'Mr.'} ${name}`.trim(),
                role: 'Operations Head (Territory Lead)',
                roleHi: 'संचालन प्रमुख (क्षेत्रीय प्रमुख)',
                phone,
                email,
                icon: 'person',
                category: 'SITE_HEAD',
                badgeBg: '#FEF3C7',
                badgeColor: '#B45309',
              });
            }
          }

          // Admin Head
          if (u.admin_head_name || u.adminhead_name) {
            const name = (u.admin_head_name || u.adminhead_name || '').trim();
            const phone = (u.admin_head_mobile || u.adminhead_mobile || '').trim();
            if (phone) {
              headsList.push({
                id: 'unit-adm-head',
                name,
                role: 'Facility & Admin Head',
                roleHi: 'सुविधा एवं प्रशासन प्रमुख',
                phone,
                icon: 'shield',
                category: 'SITE_HEAD',
                badgeBg: '#EDE9FE',
                badgeColor: '#7C3AED',
              });
            }
          }
        }
      }

      setSiteContacts(headsList);

      // Parse Live Duty Officers & Supervisors from pay_employee_master
      const officersList: ContactItem[] = [];
      if (empRes.status === 'fulfilled' && empRes.value.success && empRes.value.data) {
        const rawEmp = empRes.value.data;
        const eList = Array.isArray(rawEmp) ? rawEmp : rawEmp.results || [];

        eList.forEach((emp: any) => {
          const desig = String(emp.designation || emp.DESIGNATION_CODE || emp.grade_code || '').toUpperCase();
          const phone = String(emp.emp_mobile_no || emp.EMP_MOBILE_NO || emp.mobile || '').trim();
          const name = String(emp.emp_name || emp.EMP_NAME || '').trim();

          // Select Supervisory / Officer staff with a valid phone number
          const isOfficer =
            /\bSO\b/.test(desig) ||
            desig.includes('SUPERVISOR') ||
            desig.includes('OFFICER') ||
            desig.includes('JSO') ||
            desig.includes('HEAD') ||
            desig.includes('MANAGER') ||
            desig === '0' ||
            desig === '9';

          if (isOfficer && phone && phone.length >= 10 && officersList.length < 8) {
            officersList.push({
              id: `emp-${emp.emp_code || emp.EMP_CODE || officersList.length}`,
              name,
              role: desig.includes('JSO')
                ? 'Junior Site Officer (JSO)'
                : /\bSO\b/.test(desig) || desig === '0'
                  ? 'Site Operations Officer (SO)'
                  : 'Duty Supervisor',
              roleHi: desig.includes('JSO')
                ? 'जूनियर साइट ऑफिसर (JSO)'
                : /\bSO\b/.test(desig) || desig === '0'
                  ? 'साइट संचालन अधिकारी (SO)'
                  : 'ड्यूटी पर्यवेक्षक',
              phone,
              icon: 'person',
              category: 'FIELD_OFFICER',
              badgeBg: '#F1F5F9',
              badgeColor: '#334155',
            });
          }
        });
      }

      setFieldOfficers(officersList);
    } catch {
      // Keep static graceful items if network offline
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [unitCode]);

  useEffect(() => {
    fetchDirectoryFromSQL();
  }, [fetchDirectoryFromSQL]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchDirectoryFromSQL();
  };

  // Tap-to-call
  const callNumber = (phone: string) => {
    const num = String(phone || '').replace(/[^\d+]/g, '');
    if (!num) return;
    Linking.openURL(`tel:${num}`).catch(() => {
      showToast({
        type: 'error',
        title: isHindi ? 'कॉल नहीं हो सकी' : 'Unable to call',
        message: isHindi ? `कृपया ${phone} पर मैन्युअल कॉल करें।` : `Please dial ${phone} manually.`,
      });
    });
  };

  const renderContactCard = (c: ContactItem, isLast: boolean) => {
    const tint = c.badgeColor || CRIMSON;
    return (
      <View key={c.id} style={[styles.contactItem, isLast && { borderBottomWidth: 0 }]}>
        <View style={[styles.iconBox, { backgroundColor: c.badgeBg || '#FCE8E8' }]}>
          <MaterialCommunityIcons name={contactIcon(c)} size={ms(21)} color={tint} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.contactName} numberOfLines={1}>{isHindi && c.nameHi ? c.nameHi : c.name}</Text>
          <Text style={styles.contactRole} numberOfLines={1}>{isHindi && c.roleHi ? c.roleHi : c.role}</Text>
          <View style={styles.phoneRow}>
            <Ionicons name="call-outline" size={ms(11)} color="#6B7280" />
            <Text style={styles.phoneText} numberOfLines={1}>{c.phone}</Text>
          </View>
        </View>
        <TouchableOpacity
          style={styles.callBtn}
          activeOpacity={0.8}
          onPress={() => callNumber(c.phone)}
          accessibilityLabel={`${isHindi ? 'कॉल करें' : 'Call'} ${c.phone}`}
        >
          <Ionicons name="call" size={ms(16)} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    );
  };

  const SOS_COLORS: Record<string, string> = { 'emg-1': '#1D4ED8', 'emg-2': '#DC2626', 'emg-3': '#EA580C' };
  const SOS_LABELS: Record<string, [string, string]> = {
    'emg-1': ['Police', 'पुलिस'],
    'emg-2': ['Ambulance', 'एम्बुलेंस'],
    'emg-3': ['Fire', 'अग्निशमन'],
  };

  const renderSection = (
    icon: string,
    title: string,
    items: ContactItem[],
    emptyText?: string,
  ) => (
    <View style={styles.section}>
      <View style={styles.sectionTitleRow}>
        <View style={styles.sectionIcon}>
          <MaterialCommunityIcons name={icon} size={ms(14)} color={CRIMSON} />
        </View>
        <Text style={styles.sectionTitle} numberOfLines={1}>{title}</Text>
        <View style={styles.countPill}>
          <Text style={styles.countPillText}>{items.length}</Text>
        </View>
      </View>
      <View style={styles.card}>
        {items.length > 0 ? (
          items.map((c, i) => renderContactCard(c, i === items.length - 1))
        ) : (
          <View style={styles.emptyBox}>
            <MaterialCommunityIcons name="account-search-outline" size={ms(26)} color="#C4C9D2" />
            <Text style={styles.emptyText}>{emptyText}</Text>
          </View>
        )}
      </View>
    </View>
  );

  return (
    <AppScreenContainer
      scrollable
      backgroundColor={colors.background}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[CRIMSON]} tintColor={CRIMSON} />}
    >
      {/* ── Clean top header (same as Attendance screens) ── */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={goBack} activeOpacity={0.75} accessibilityLabel="Back" style={styles.backBtn}>
          <Ionicons name="chevron-back" size={ms(20)} color={CRIMSON} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {isHindi ? 'आपातकालीन एवं साइट निर्देशिका' : 'Emergency & Site Directory'}
          </Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {isHindi ? 'साइट संपर्क और 24x7 हेल्पलाइन' : 'Site contacts & 24x7 helplines'}
          </Text>
        </View>
      </View>

      {/* ── Assigned site card with illustration ── */}
      <View style={styles.heroCard}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.heroLabel}>{isHindi ? 'आवंटित साइट' : 'Assigned Site'}</Text>
          <Text style={styles.heroTitle} numberOfLines={1}>{unitName}</Text>
          <View style={styles.heroChipsRow}>
            {unitCode ? (
              <View style={styles.heroChip}>
                <Ionicons name="business-outline" size={ms(11)} color={CRIMSON} />
                <Text style={styles.heroChipText} numberOfLines={1}>{isHindi ? `यूनिट ${unitCode}` : `Unit ${unitCode}`}</Text>
              </View>
            ) : null}
            {(currentCompany?.code || currentUser?.companyId) ? (
              <View style={styles.heroChip}>
                <Ionicons name="briefcase-outline" size={ms(11)} color={CRIMSON} />
                <Text style={styles.heroChipText} numberOfLines={1}>
                  {currentCompany?.code || currentUser?.companyId}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.heroSub} numberOfLines={2}>
            {isHindi ? 'किसी भी आपात स्थिति में नीचे दिए नंबर पर तुरंत कॉल करें।' : 'In any emergency, tap a number below to call instantly.'}
          </Text>
        </View>
        <View style={styles.illoWrap} pointerEvents="none">
          <View style={styles.illoHalo} />
          <View style={styles.illoBubbleA} />
          <View style={styles.illoBubbleB} />
          <View style={styles.illoPhone}>
            <MaterialCommunityIcons name="card-account-phone-outline" size={ms(30)} color={CRIMSON} />
          </View>
          <View style={styles.illoSiren}>
            <MaterialCommunityIcons name="alarm-light-outline" size={ms(15)} color="#FFFFFF" />
          </View>
        </View>
      </View>

      {/* ── Quick SOS tiles (always available, no network needed) ── */}
      <View style={styles.sosHeader}>
        <Text style={styles.sosTitle}>{isHindi ? 'तुरंत सहायता' : 'Quick SOS'}</Text>
        <Text style={styles.sosHint}>{isHindi ? 'टैप करके कॉल करें' : 'Tap to call'}</Text>
      </View>
      <View style={styles.sosRow}>
        {STATIC_EMERGENCY_SERVICES.map((c) => {
          const col = SOS_COLORS[c.id] || CRIMSON;
          const lbl = SOS_LABELS[c.id];
          return (
            <TouchableOpacity
              key={`sos-${c.id}`}
              style={[styles.sosTile, { borderColor: `${col}33` }]}
              activeOpacity={0.85}
              onPress={() => callNumber(c.phone)}
              accessibilityLabel={`${lbl ? lbl[0] : c.name} ${c.phone}`}
            >
              <View style={[styles.sosIcon, { backgroundColor: col }]}>
                <MaterialCommunityIcons name={contactIcon(c)} size={ms(22)} color="#FFFFFF" />
              </View>
              <Text style={[styles.sosNumber, { color: col, fontFamily: HEADING_FONT }]}>{c.phone}</Text>
              <Text style={styles.sosLabel} numberOfLines={1}>{lbl ? (isHindi ? lbl[1] : lbl[0]) : c.name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && !refreshing ? (
        <View style={{ paddingVertical: ms(36), alignItems: 'center' }}>
          <ActivityIndicator size="small" color={CRIMSON} />
          <Text style={{ marginTop: ms(10), color: colors.textSecondary, fontSize: ms(13) }}>
            {isHindi ? 'लाइव संपर्क लोड हो रहे हैं...' : 'Loading live contacts...'}
          </Text>
        </View>
      ) : (
        <>
          {renderSection(
            'office-building-marker-outline',
            isHindi ? 'आवंटित साइट प्रमुख' : 'Assigned Site Heads',
            siteContacts,
            isHindi ? 'इस साइट के लिए कोई प्रमुख संपर्क नहीं मिला।' : 'No site head contacts found for this unit.',
          )}

          {fieldOfficers.length > 0 &&
            renderSection(
              'account-group-outline',
              isHindi ? 'साइट ड्यूटी अधिकारी' : 'Site Duty Officers',
              fieldOfficers,
            )}

          {renderSection(
            'alarm-light-outline',
            isHindi ? '24x7 आपातकालीन प्रथम उत्तरदाता' : '24x7 Emergency First Responders',
            STATIC_EMERGENCY_SERVICES,
          )}
        </>
      )}
    </AppScreenContainer>
  );
};
