import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './CompanyListScreen.styles';
import { AppScreenContainer, AppHeader, AppIcon } from '../../../components/common';
import { useNavigation, useNavigationState } from '../../../navigation/navigationContext';
import { superadminApi } from '../../../api';
import { useTranslation } from '../../../i18n';
import { ms } from '../../../theme';

interface CompanyItem {
  id: number;
  comp_code: string;
  company_name: string;
  company_short_name?: string;
  address1?: string;
  address2?: string;
  city?: string;
  state?: string;
  pin?: string;
  company_pan_no?: string;
  company_contact_no?: string;
  emp_series_init?: string;
  admin_user_id?: string;
  admin_name?: string;
  login_person?: string;
}

export const CompanyListScreen: React.FC = () => {
  const { goBack, navigate, reset } = useNavigation();
  const { history } = useNavigationState();
  const { isHindi } = useTranslation();

  const handleBack = () => {
    if (history.length > 1) goBack();
    else reset('SuperAdminDashboard');
  };

  const [companies, setCompanies]   = useState<CompanyItem[]>([]);
  const [usersList, setUsersList]   = useState<any[]>([]);
  const [loading, setLoading]       = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const fetchCompanies = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [compRes, usersRes] = await Promise.allSettled([
        superadminApi.getCompanies(undefined, 1, 'all'),
        superadminApi.getUsers(undefined, undefined, 'all'),
      ]);
      if (usersRes.status === 'fulfilled' && usersRes.value?.data) {
        const uList: any[] = Array.isArray(usersRes.value.data)
          ? usersRes.value.data
          : (usersRes.value.data as any).results || [];
        setUsersList(uList);
      }
      if (compRes.status === 'fulfilled' && compRes.value?.data) {
        const list = Array.isArray((compRes.value.data as any).results)
          ? (compRes.value.data as any).results
          : Array.isArray(compRes.value.data)
            ? compRes.value.data
            : [];
        setCompanies(list);
      }
    } catch (e) {
      console.warn('Failed to load companies:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchCompanies(); }, []);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        (c.company_name && c.company_name.toLowerCase().includes(q)) ||
        (c.comp_code && c.comp_code.toLowerCase().includes(q)) ||
        (c.city && c.city.toLowerCase().includes(q)) ||
        (c.state && c.state.toLowerCase().includes(q))
    );
  }, [companies, searchQuery]);

  const resolveRootAdmin = (item: CompanyItem): string => {
    const compCodeUpper = (item.comp_code || '').trim().toUpperCase();
    const compUsers = usersList.filter((u: any) => {
      const uComp = (u.comp_code || (u.company && (u.company.comp_code || u.company)) || '').trim().toUpperCase();
      const uName = (u.username || '').trim();
      return (uComp && uComp === compCodeUpper) || uName.toUpperCase().includes(`@${compCodeUpper}`);
    });
    if (compUsers.length > 0) {
      const adminUser =
        compUsers.find((u: any) => {
          const role = (u.current_role || '').trim().toLowerCase();
          return role.includes('company admin') || role === 'admin' || role === 'superadmin';
        }) || compUsers[0];
      const raw = (adminUser.username || adminUser.legacy_login_id || '').trim();
      return raw.includes('@') ? raw.split('@')[0] : raw;
    }
    const digitsOnly = compCodeUpper.replace(/\D/g, '');
    const candidateCode = digitsOnly ? digitsOnly.padStart(3, '0') : '';
    if (candidateCode && usersList.some((u: any) => (u.username || '').trim() === candidateCode)) {
      return candidateCode;
    }
    return candidateCode || '001';
  };

  const renderCompanyCard = ({ item }: { item: CompanyItem }) => {
    const initial = (item.company_name || 'C').charAt(0).toUpperCase();
    const locationStr = [item.city, item.state].filter(Boolean).join(', ') || (isHindi ? 'मुख्यालय' : 'Headquarters');
    const rootAdmin = resolveRootAdmin(item);

    // Build info rows — only show rows that have data
    type InfoRow = { icon: string; label: string; value: string };
    const infoRows: InfoRow[] = [];

    infoRows.push({ icon: 'location-outline',      label: isHindi ? 'स्थान'              : 'Location',     value: locationStr });
    if (item.pin)                infoRows.push({ icon: 'mail-outline',          label: isHindi ? 'पिन कोड'          : 'PIN Code',    value: item.pin });
    if (item.company_pan_no)     infoRows.push({ icon: 'document-text-outline', label: isHindi ? 'पैन नंबर'         : 'PAN No.',     value: item.company_pan_no });
    if (item.company_contact_no) infoRows.push({ icon: 'call-outline',          label: isHindi ? 'संपर्क'            : 'Contact',     value: item.company_contact_no });
    if (item.emp_series_init)    infoRows.push({ icon: 'people-outline',        label: isHindi ? 'कर्मचारी श्रृंखला' : 'Worker Series', value: item.emp_series_init });

    return (
      <View style={styles.card}>
        {/* ── Card header: avatar + name + badges ── */}
        <View style={styles.cardHeader}>
          <View style={styles.companyAvatar}>
            <Text style={styles.companyAvatarText}>{initial}</Text>
          </View>
          <View style={styles.companyMetaWrap}>
            <Text style={styles.companyName} numberOfLines={1}>
              {item.company_name || (isHindi ? 'अनाम कंपनी' : 'Unnamed Company')}
            </Text>
            <View style={styles.pillRow}>
              <View style={styles.codeBadge}>
                <Text style={styles.codeBadgeText}>{item.comp_code}</Text>
              </View>
              <View style={styles.activePill}>
                <View style={styles.activeDot} />
                <Text style={styles.activePillText}>{isHindi ? 'सक्रिय' : 'Active'}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* ── Info grid ── */}
        <View style={styles.infoGrid}>
          {infoRows.map((row, idx) => (
            <View key={row.label} style={[styles.infoRow, idx > 0 && styles.infoRowBorder]}>
              <View style={styles.infoIconWrap}>
                <Ionicons name={row.icon} size={ms(13)} color="#64748B" />
              </View>
              <Text style={styles.infoLabel} numberOfLines={1}>{row.label}</Text>
              <Text style={styles.infoValue} numberOfLines={1}>{row.value}</Text>
            </View>
          ))}
        </View>

        {/* ── Root admin footer ── */}
        <View style={styles.adminFooter}>
          <View style={styles.adminFooterIconWrap}>
            <Ionicons name="person-outline" size={ms(14)} color="#C62828" />
          </View>
          <Text style={styles.adminFooterLabel}>
            {isHindi ? 'रूट एडमिन' : 'Root Admin'}
          </Text>
          <Text style={styles.adminFooterValue}>{rootAdmin}</Text>
        </View>
      </View>
    );
  };

  return (
    <AppScreenContainer
      style={styles.container}
      backgroundColor="#F4F6F9"
      header={
        <AppHeader
          title={isHindi ? 'कंपनी निर्देशिका' : 'Company Directory'}
          subtitle={
            isHindi
              ? `${companies.length} ${companies.length === 1 ? 'कंपनी' : 'कंपनियाँ'} पंजीकृत`
              : `${companies.length} ${companies.length === 1 ? 'Company' : 'Companies'} Registered`
          }
          onBack={handleBack}
          rightComponent={
            <TouchableOpacity
              style={styles.headerActionBtn}
              onPress={() => navigate('AddCompany')}
              activeOpacity={0.8}
            >
              <AppIcon name="plus" size={13} color="#FFFFFF" />
              <Text style={styles.headerActionText}>{isHindi ? 'जोड़ें' : 'Add'}</Text>
            </TouchableOpacity>
          }
        />
      }
    >
      {/* Search bar */}
      <View style={styles.searchSection}>
        <View style={styles.searchInputWrap}>
          <AppIcon name="search" size={16} color="#94A3B8" />
          <TextInput
            placeholder={isHindi ? 'नाम, कोड या शहर खोजें...' : 'Search name, code or city...'}
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn}>
              <AppIcon name="close" size={16} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#C62828" />
        </View>
      ) : (
        <FlatList
          data={filteredCompanies}
          keyExtractor={(item) => String(item.id || item.comp_code)}
          renderItem={renderCompanyCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchCompanies(true)}
              colors={['#C62828']}
              tintColor="#C62828"
            />
          }
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <View style={styles.emptyIconCircle}>
                <AppIcon name="building" size={28} color="#C62828" />
              </View>
              <Text style={styles.emptyTitle}>
                {searchQuery
                  ? (isHindi ? 'कोई मिलान नहीं' : 'No Matches Found')
                  : (isHindi ? 'कोई कंपनी नहीं' : 'No Companies Found')}
              </Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery
                  ? (isHindi ? `"${searchQuery}" से कोई कंपनी नहीं मिली।` : `No companies matched "${searchQuery}".`)
                  : (isHindi ? 'पहली कंपनी जोड़कर शुरुआत करें।' : 'Add your first company to get started.')}
              </Text>
              {!searchQuery && (
                <TouchableOpacity
                  style={styles.emptyActionBtn}
                  onPress={() => navigate('AddCompany')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.emptyActionText}>{isHindi ? '+ कंपनी जोड़ें' : '+ Add Company'}</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}
    </AppScreenContainer>
  );
};
