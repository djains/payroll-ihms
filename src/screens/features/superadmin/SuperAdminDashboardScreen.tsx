import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Platform,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './SuperAdminDashboardScreen.styles';
import {
  AppScreenContainer,
  AppIcon,
  CustomAlertModal,
} from '../../../components/common';
import { useAuthStore } from '../../../store/authStore';
import { useNavigation } from '../../../navigation/navigationContext';
import { superadminApi } from '../../../api';
import { ms, spacing } from '../../../theme';
import { useTranslation } from '../../../i18n';

// Module-level in-memory cache — eliminates blank loading screen
let cachedAdminCounts: {
  cacheKey: string;
  companiesCount: number;
  rolesCount: number;
  usersCount: number;
  unitsCount: number;
  timestamp: number;
} | null = null;

export const SuperAdminDashboardScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentUser, logout } = useAuthStore();
  const { navigate } = useNavigation();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);
  const { width: winWidth } = useWindowDimensions();

  // Show exactly 3 tiles + 30% peek of 4th — tile is square
  const KPI_GAP = ms(8);
  const TILE_W = Math.floor((winWidth - spacing.md * 2 - KPI_GAP * 2) / 3.3);
  const ICON_CIRCLE = Math.round(TILE_W * 0.36);
  const ICON_SIZE   = Math.round(ICON_CIRCLE * 0.56);

  const userCacheKey = `${currentUser?.companyId || ''}_${currentUser?.username || ''}`;
  const hasCache = Boolean(cachedAdminCounts && cachedAdminCounts.cacheKey === userCacheKey);

  const [loading, setLoading]               = useState<boolean>(!hasCache);
  const [refreshing, setRefreshing]         = useState<boolean>(false);
  const [logoutModalVisible, setLogoutModalVisible] = useState<boolean>(false);

  const [companiesCount, setCompaniesCount] = useState<number>(hasCache ? cachedAdminCounts!.companiesCount : 0);
  const [rolesCount, setRolesCount]         = useState<number>(hasCache ? cachedAdminCounts!.rolesCount : 0);
  const [usersCount, setUsersCount]         = useState<number>(hasCache ? cachedAdminCounts!.usersCount : 0);
  const [unitsCount, setUnitsCount]         = useState<number>(hasCache ? cachedAdminCounts!.unitsCount : 0);

  // Scroll position for KPI indicator dot
  const [kpiScrollX, setKpiScrollX]         = useState(0);
  const [kpiContentW, setKpiContentW]       = useState(1);
  const [kpiLayoutW, setKpiLayoutW]         = useState(1);

  const fetchLiveCounts = async (isManualRefresh = false) => {
    if (
      !isManualRefresh &&
      cachedAdminCounts &&
      cachedAdminCounts.cacheKey === userCacheKey &&
      Date.now() - cachedAdminCounts.timestamp < 15000
    ) {
      setLoading(false);
      return;
    }
    try {
      const [compRes, usersRes, unitsRes, rolesRes] = await Promise.allSettled([
        superadminApi.getCompanies(undefined, 1, 1),
        superadminApi.getUsers(undefined, undefined, 1),
        superadminApi.getUnits(undefined, 1, 1),
        superadminApi.getRoles(1, 1),
      ]);

      let cCount = hasCache ? companiesCount : 0;
      let rCount = hasCache ? rolesCount : 0;
      let uCount = hasCache ? usersCount : 0;
      let unCount = hasCache ? unitsCount : 0;

      if (compRes.status === 'fulfilled' && compRes.value.success && compRes.value.data) {
        const d = compRes.value.data;
        cCount = typeof d.count === 'number' ? d.count : Array.isArray(d) ? d.length : Array.isArray(d.results) ? d.results.length : cCount;
        setCompaniesCount(cCount);
      }
      if (usersRes.status === 'fulfilled' && usersRes.value.success && usersRes.value.data) {
        const d = usersRes.value.data;
        uCount = typeof d.count === 'number' ? d.count : Array.isArray(d) ? d.length : Array.isArray(d.results) ? d.results.length : uCount;
        setUsersCount(uCount);
      }
      if (unitsRes.status === 'fulfilled' && unitsRes.value.success && unitsRes.value.data) {
        const d = unitsRes.value.data;
        unCount = typeof d.count === 'number' ? d.count : Array.isArray(d) ? d.length : Array.isArray(d.results) ? d.results.length : unCount;
        setUnitsCount(unCount);
      }
      if (rolesRes.status === 'fulfilled' && rolesRes.value.success && rolesRes.value.data) {
        const d = rolesRes.value.data;
        rCount = typeof d.count === 'number' ? d.count : Array.isArray(d) ? d.length : Array.isArray(d.results) ? d.results.length : rCount;
        setRolesCount(rCount);
      }

      cachedAdminCounts = {
        cacheKey: userCacheKey,
        companiesCount: cCount,
        rolesCount: rCount,
        usersCount: uCount,
        unitsCount: unCount,
        timestamp: Date.now(),
      };
    } catch (e) {
      console.warn('[SuperAdminDashboard] count fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchLiveCounts(false); }, [userCacheKey]);
  const onRefresh = () => { setRefreshing(true); fetchLiveCounts(true); };

  const displayName =
    currentUser?.name || currentUser?.username ||
    (isHindi ? 'सुपर एडमिनिस्ट्रेटर' : 'Super Administrator');

  // KPI tiles data
  const kpiTiles = [
    { key: 'units',     icon: 'location-outline', value: loading ? '—' : String(unitsCount),     label: isHindi ? 'यूनिट्स'   : 'Units'     },
    { key: 'companies', icon: 'business-outline',  value: loading ? '—' : String(companiesCount), label: isHindi ? 'कंपनियां'  : 'Companies' },
    { key: 'staff',     icon: 'people-outline',    value: loading ? '—' : String(usersCount),     label: isHindi ? 'स्टाफ'    : 'Staff'     },
    { key: 'roles',     icon: 'shield-outline',    value: loading ? '—' : String(rolesCount),     label: isHindi ? 'भूमिकाएं' : 'Roles'     },
  ];

  // Scroll indicator math
  const visibleRatio  = Math.min(1, kpiLayoutW / Math.max(kpiContentW, 1));
  const trackW        = ms(48);
  const thumbW        = Math.max(ms(12), Math.round(trackW * visibleRatio));
  const maxScrollX    = Math.max(kpiContentW - kpiLayoutW, 1);
  const thumbX        = Math.round((trackW - thumbW) * Math.min(1, kpiScrollX / maxScrollX));
  const MODULES = [
    { id: 'company_list', icon: 'briefcase-outline',    titleEn: 'Company Directory',  titleHi: 'कंपनी निर्देशिका',    screen: 'CompanyList' },
    { id: 'add_company',  icon: 'add-circle-outline',   titleEn: 'Add Company',        titleHi: 'कंपनी जोड़ें',       screen: 'AddCompany'  },
    { id: 'unit_punch',   icon: 'calendar-outline',     titleEn: 'Unit Punch Records', titleHi: 'यूनिट पंच रिकॉर्ड',   screen: 'UnitPunchRecords' },
  ] as const;

  return (
    <AppScreenContainer
      scrollable
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={['#C62828', '#0F172A']}
          tintColor="#C62828"
          progressBackgroundColor="#FFFFFF"
        />
      }
      contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomInset + ms(72) }]}
      backgroundColor="#F8FAFC"
    >
      {/* ── Hero Banner ── */}
      <View style={styles.heroBanner}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarInitials}>
                {displayName.substring(0, 2).toUpperCase()}
              </Text>
            </View>
            <View style={styles.headerTextGroup}>
              <Text style={styles.roleLabel}>
                {isHindi ? 'सुपर एडमिन,' : 'Super Admin,'}
              </Text>
              <Text style={styles.nameText} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={styles.usernameText} numberOfLines={1}>
                {currentUser?.username
                  ? `${currentUser.username}${currentUser?.designation ? ` • ${currentUser.designation}` : ''}`
                  : isHindi ? 'NG GLOBAL एंटरप्राइज़ नियंत्रण' : 'NG GLOBAL Enterprise Control'}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setLogoutModalVisible(true)}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon name="logout" size={ms(17)} color="#EF4444" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.identityRow}>
          <View style={styles.saBadge}>
            <Text style={styles.saBadgeText}>
              {isHindi ? 'सुपर एडमिन' : 'SUPER ADMIN'}
            </Text>
          </View>
          <Text style={styles.orgText} numberOfLines={1}>
            {isHindi ? 'सभी टेनेंट कंपनियों का नियंत्रण' : 'Control across all tenant companies'}
          </Text>
        </View>
      </View>

      {/* ── Enterprise Overview ── */}
      <Text style={[styles.sectionHeading, { marginTop: ms(14) }]}>
        {isHindi ? 'एंटरप्राइज़ सारांश' : 'Enterprise Overview'}
      </Text>

      {/* Crimson summary strip */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => navigate('CompanyList')}
        style={styles.overviewStrip}
      >
        <View pointerEvents="none" style={{ position: 'absolute', top: -ms(30), right: -ms(20), width: ms(100), height: ms(100), borderRadius: ms(50), backgroundColor: 'rgba(255,255,255,0.10)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', bottom: -ms(26), right: ms(70), width: ms(54), height: ms(54), borderRadius: ms(27), borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.18)' }} />
        <View style={styles.overviewStripIconCircle}>
          <Text style={styles.overviewStripPct}>
            {loading ? '—' : String(companiesCount)}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.overviewStripTitle} numberOfLines={1}>
            {isHindi ? 'पंजीकृत कंपनियां' : 'Registered Companies'}
          </Text>
          <Text style={styles.overviewStripSub} numberOfLines={1}>
            {isHindi
              ? `${unitsCount} यूनिट्स • ${usersCount} स्टाफ • ${rolesCount} भूमिकाएं`
              : `${unitsCount} Units • ${usersCount} Staff • ${rolesCount} Roles`}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={ms(18)} color="#FFFFFF" />
      </TouchableOpacity>

      {/* KPI tiles — 3 visible + peek of 4th */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        style={{ flexGrow: 0 }}
        onScroll={(e) => setKpiScrollX(e.nativeEvent.contentOffset.x)}
        onContentSizeChange={(w) => setKpiContentW(w)}
        onLayout={(e) => setKpiLayoutW(e.nativeEvent.layout.width)}
        contentContainerStyle={{ flexDirection: 'row', gap: KPI_GAP, alignItems: 'flex-start' }}
      >
        {kpiTiles.map((tile) => (
          <View key={tile.key} style={[styles.kpiTile, { width: TILE_W, height: TILE_W }]}>
            <View style={[styles.kpiIconCircle, { width: ICON_CIRCLE, height: ICON_CIRCLE, borderRadius: Math.round(ICON_CIRCLE * 0.3) }]}>
              <Ionicons name={tile.icon} size={ICON_SIZE} color="#C62828" />
            </View>
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {tile.value}
            </Text>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              {tile.label}
            </Text>
          </View>
        ))}
      </ScrollView>

      {/* Scroll indicator — only visible when content overflows */}
      {visibleRatio < 0.99 && (
        <View style={styles.scrollIndicatorWrap}>
          <View style={styles.scrollIndicatorTrack}>
            <View style={[styles.scrollIndicatorThumb, { left: thumbX, width: thumbW }]} />
          </View>
        </View>
      )}

      {/* ── Admin Modules — 2 cards per row ── */}
      <Text style={styles.sectionHeading}>
        {isHindi ? 'एडमिन मॉड्यूल' : 'Admin Modules'}
      </Text>

      <View style={styles.modulesRow}>
        {MODULES.map((mod) => (
          <TouchableOpacity
            key={mod.id}
            activeOpacity={0.75}
            onPress={() => navigate(mod.screen as any)}
            accessibilityLabel={isHindi ? mod.titleHi : mod.titleEn}
            style={styles.moduleCard}
          >
            <View style={styles.moduleIconWrap}>
              <Ionicons name={mod.icon} size={ms(26)} color="#C62828" />
            </View>
            <Text style={styles.moduleLabel} numberOfLines={2}>
              {isHindi ? mod.titleHi : mod.titleEn}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Logout modal */}
      <CustomAlertModal
        visible={logoutModalVisible}
        type="warning"
        title={isHindi ? 'साइन आउट' : 'Sign Out'}
        message={
          isHindi
            ? 'क्या आप वाकई अपने सुपर एडमिन सत्र से डिस्कनेक्ट होना चाहते हैं?'
            : 'Are you sure you want to disconnect from your Super Admin session?'
        }
        buttons={[
          {
            text: isHindi ? 'साइन आउट' : 'Sign Out',
            style: 'destructive',
            onPress: () => { setLogoutModalVisible(false); logout(); },
          },
          {
            text: isHindi ? 'रद्द करें' : 'Cancel',
            style: 'cancel',
            onPress: () => setLogoutModalVisible(false),
          },
        ]}
        onClose={() => setLogoutModalVisible(false)}
      />
    </AppScreenContainer>
  );
};
