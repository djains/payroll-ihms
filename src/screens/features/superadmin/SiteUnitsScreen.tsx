import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  RefreshControl,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
  PermissionsAndroid,
  StyleSheet,
} from 'react-native';
import { WebView } from 'react-native-webview';
const WebViewComponent: any = WebView;
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './SiteUnitsScreen.styles';
import { ms } from '../../../theme';
import {
  AppScreenContainer,
  AppHeader,
  AppIcon,
  AppTextInput,
  AppButton,
  CustomAlertModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { superadminApi, BackendUnit, BackendClientItem, BackendStateItem } from '../../../api';
import { showToast } from '../../../store/toastStore';
import { useAuthStore } from '../../../store/authStore';
import { useTranslation } from '../../../i18n';

let cachedUnits: BackendUnit[] | null = null;
let cachedClients: BackendClientItem[] | null = null;
let cachedStates: BackendStateItem[] | null = null;
const cachedCitiesByState: Record<string, string[]> = {};

export function clearSiteUnitsCache() {
  cachedUnits = null;
  cachedClients = null;
  cachedStates = null;
  for (const key of Object.keys(cachedCitiesByState)) {
    delete cachedCitiesByState[key];
  }
}

const ALL_INDIAN_STATES: string[] = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export const SiteUnitsScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { goBack } = useNavigation();
  const { currentUser } = useAuthStore();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [units, setUnits] = useState<BackendUnit[]>(cachedUnits || []);
  const [loading, setLoading] = useState<boolean>(!cachedUnits);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Add Unit Modal States - Default to current user's company code
  const userCompCode = currentUser?.companyId || '';
  const [modalVisible, setModalVisible] = useState(false);
  const [compCode, setCompCode] = useState(userCompCode);
  const [clientCode, setClientCode] = useState('');
  const [clientName, setClientName] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [unitName, setUnitName] = useState('');
  const [unitAdd1, setUnitAdd1] = useState('');
  const [unitAdd2, setUnitAdd2] = useState('');
  const [unitCity, setUnitCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [fileNo, setFileNo] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [radiusMeters, setRadiusMeters] = useState('100');
  const [creating, setCreating] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Clients & States dynamic lookup lists (initialized from in-memory cache)
  const [availableClients, setAvailableClients] = useState<BackendClientItem[]>(cachedClients || []);
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientPickerVisible, setClientPickerVisible] = useState(false);
  const [clientSearch, setClientSearch] = useState('');

  const [availableStates, setAvailableStates] = useState<BackendStateItem[]>(cachedStates || []);
  const [loadingStates, setLoadingStates] = useState(false);
  const [statePickerVisible, setStatePickerVisible] = useState(false);
  const [stateSearch, setStateSearch] = useState('');

  const [availableCities, setAvailableCities] = useState<string[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);
  const [cityPickerVisible, setCityPickerVisible] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const inFlightCityRef = useRef<string | null>(null);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => setKeyboardHeight(e.endCoordinates.height)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardHeight(0)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Unit Shifts State & Modal (Option 2)
  const [selectedUnitForShifts, setSelectedUnitForShifts] = useState<BackendUnit | null>(null);
  const [shiftsModalVisible, setShiftsModalVisible] = useState(false);
  const [unitShifts, setUnitShifts] = useState<any[]>([]);
  const [loadingShifts, setLoadingShifts] = useState(false);
  const [newShiftName, setNewShiftName] = useState('General Shift');
  const [newShiftFrom, setNewShiftFrom] = useState('09:00');
  const [newShiftTo, setNewShiftTo] = useState('18:00');
  const [editingShiftId, setEditingShiftId] = useState<number | null>(null);
  const [savingShift, setSavingShift] = useState(false);

  // Edit GPS Modal State
  const [editGpsModalVisible, setEditGpsModalVisible] = useState(false);
  const [selectedUnitForGps, setSelectedUnitForGps] = useState<BackendUnit | null>(null);
  const [editLat, setEditLat] = useState('');
  const [editLon, setEditLon] = useState('');
  const [editRadius, setEditRadius] = useState('20');
  const [editReason, setEditReason] = useState('Updated Site Geofencing Coordinates');
  const [updatingGps, setUpdatingGps] = useState(false);

  // Interactive Map Picker Modal State (shared by Add Unit & Edit GPS)
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [mapPickerTarget, setMapPickerTarget] = useState<'add' | 'edit'>('add');
  const [mapTempLat, setMapTempLat] = useState<string>('18.5204');
  const [mapTempLon, setMapTempLon] = useState<string>('73.8567');
  const [mapInitialCenter, setMapInitialCenter] = useState<{ lat: number; lon: number }>({
    lat: 18.5204,
    lon: 73.8567,
  });
  const mapWebViewRef = React.useRef<any>(null);

  /**
   * Performance & Diagnostics Profiler for Site Units APIs
   */
  async function timedSiteUnitsApi<T>(_name: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      console.warn(`[SiteUnits] API error:`, err);
      throw err;
    }
  }

  const fetchUnits = async (isForce: boolean = false) => {
    if (!isForce && cachedUnits) {
      setUnits(cachedUnits);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const tStart = Date.now();
    try {      const res = await timedSiteUnitsApi('Units Master (GET /api/masters/units/)', () => superadminApi.getUnits());
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        cachedUnits = list;
        setUnits(list);
      }
    } catch (e) {
      console.warn('[SiteUnits] fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchClients = async (isForce: boolean = false) => {
    if (!isForce && cachedClients) {
      setAvailableClients(cachedClients);
      return;
    }
    setLoadingClients(true);
    try {
      const res = await timedSiteUnitsApi('Clients Master (GET /api/masters/clients/)', () => superadminApi.getClients());
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        cachedClients = list;
        setAvailableClients(list);
      }
    } catch (e) {
      console.warn('[SiteUnits] fetch clients error:', e);
    } finally {
      setLoadingClients(false);
    }
  };

  const fetchStates = async (isForce: boolean = false) => {
    if (!isForce && cachedStates) {
      setAvailableStates(cachedStates);
      return;
    }
    setLoadingStates(true);
    try {
      const res = await timedSiteUnitsApi('States Master (GET /api/masters/states/)', () => superadminApi.getStates());
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        cachedStates = list;
        setAvailableStates(list);
      }
    } catch (e) {
      console.warn('[SiteUnits] fetch states error:', e);
    } finally {
      setLoadingStates(false);
    }
  };

  const fetchCitiesForState = async (targetState: string, isForce: boolean = false) => {
    const cleanTarget = targetState.trim().toLowerCase();
    if (!cleanTarget) {
      setAvailableCities([]);
      return;
    }

    // 1. Instant in-memory cache hit per state (0ms, 0 APIs)
    if (!isForce && cachedCitiesByState[cleanTarget]) {
      setAvailableCities(cachedCitiesByState[cleanTarget]);
      return;
    }

    // 2. Deduplicate concurrent requests for the same state
    if (inFlightCityRef.current === cleanTarget) {
      return;
    }

    const extractCities = (rows: any[]) => {
      const map = new Map<string, string>();
      rows.forEach((r: any) => {
        const rowState = String(
          r.state_name || r.STATE_NAME || r.name || r.state || r.stateName || ''
        ).trim().toLowerCase();
        const rawCity = String(
          r.city || r.CITY || r.city_name || r.CITY_NAME || r.district || r.district_name || r.town || r.location || ''
        ).trim();
        if (
          rawCity &&
          (!rowState || rowState === cleanTarget || rowState.includes(cleanTarget) || cleanTarget.includes(rowState)) &&
          !map.has(rawCity.toLowerCase())
        ) {
          map.set(rawCity.toLowerCase(), rawCity);
        }
      });
      return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
    };

    // Show already-loaded cities immediately if available
    const initialCities = extractCities(availableStates);
    if (initialCities.length > 0) {
      setAvailableCities(initialCities);
    }

    inFlightCityRef.current = cleanTarget;
    setLoadingCities(true);
    try {
      const res = await timedSiteUnitsApi(`Cities for ${targetState} (GET /api/masters/states/)`, () =>
        superadminApi.getStates(targetState, 100, 1)
      );
      if (res.success && res.data) {
        let allRows = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        const totalCount = typeof (res.data as any)?.count === 'number' ? (res.data as any).count : allRows.length;

        // If this state has more than 100 cities, fetch remaining pages in parallel
        if ((res.data as any)?.next && totalCount > allRows.length && totalCount <= 1000) {
          const totalPages = Math.ceil(totalCount / 100);
          const pagePromises = [];
          for (let p = 2; p <= totalPages; p++) {
            pagePromises.push(superadminApi.getStates(targetState, 100, p));
          }
          const extraResults = await Promise.allSettled(pagePromises);
          extraResults.forEach((r) => {
            if (r.status === 'fulfilled' && r.value.success && r.value.data) {
              const extraList = Array.isArray(r.value.data) ? r.value.data : (r.value.data as any).results || [];
              allRows = [...allRows, ...extraList];
            }
          });
        }

        const merged = extractCities([...availableStates, ...allRows]);
        cachedCitiesByState[cleanTarget] = merged;
        setAvailableCities(merged);
      }
    } catch (e) {
      console.warn('[SiteUnits] fetch cities error:', e);
    } finally {
      inFlightCityRef.current = null;
      setLoadingCities(false);
    }
  };

  useEffect(() => {
    // Lazy-load only Units on screen mount; Clients & States load on demand when "+ Add Unit" is tapped
    fetchUnits(false);
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchUnits(true);
  };

  const handleOpenShifts = async (unit: BackendUnit) => {
    setSelectedUnitForShifts(unit);
    setEditingShiftId(null);
    setNewShiftName('General Shift');
    setNewShiftFrom('09:00');
    setNewShiftTo('18:00');
    setShiftsModalVisible(true);
    setLoadingShifts(true);
    try {
      const res = await timedSiteUnitsApi(`Shifts for Unit ${unit.unit_code} (GET /api/masters/shifts/)`, () =>
        superadminApi.getShifts(unit.unit_code)
      );
      if (res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data as any).results || [];
        setUnitShifts(list);
      } else {
        setUnitShifts([]);
      }
    } catch {
      setUnitShifts([]);
    } finally {
      setLoadingShifts(false);
    }
  };

  const handleStartEditShift = (shift: any) => {
    setEditingShiftId(shift.id ?? null);
    setNewShiftName(String(shift.shift_name || ''));
    setNewShiftFrom(String(shift.shift_from || shift.in_time || '09:00'));
    setNewShiftTo(String(shift.shift_to || shift.out_time || '18:00'));
  };

  const handleCancelEditShift = () => {
    setEditingShiftId(null);
    setNewShiftName('General Shift');
    setNewShiftFrom('09:00');
    setNewShiftTo('18:00');
  };

  const handleCreateShift = async () => {
    if (!selectedUnitForShifts) return;
    if (!newShiftName.trim()) {
      showToast({
        type: 'error',
        title: isHindi ? 'शिफ्ट नाम आवश्यक' : 'Shift Name Required',
        message: isHindi ? 'कृपया शिफ्ट का नाम दर्ज करें।' : 'Please enter shift name.',
      });
      return;
    }
    if (!newShiftFrom.trim() || !newShiftTo.trim()) {
      showToast({
        type: 'error',
        title: isHindi ? 'समय आवश्यक' : 'Time Required',
        message: isHindi
          ? 'कृपया प्रारंभ और समाप्ति समय (HH:MM) दर्ज करें।'
          : 'Please enter start & end times (HH:MM).',
      });
      return;
    }

    setSavingShift(true);
    const shiftPayload = {
      unit_code: selectedUnitForShifts.unit_code,
      shift_name: newShiftName.trim(),
      shift_from: newShiftFrom.trim(),
      shift_to: newShiftTo.trim(),
    };
    console.log(
      editingShiftId
        ? `[SiteUnits][ShiftUpdate] PATCH /api/masters/shifts/${editingShiftId}/ payload:`
        : '[SiteUnits][ShiftCreate] POST /api/masters/shifts/ payload:',
      {
        ...shiftPayload,
        userRole: currentUser?.role,
        userCompCode: currentUser?.companyId || (currentUser as any)?.scope?.comp_code || null,
      }
    );
    try {
      const res = editingShiftId
        ? await timedSiteUnitsApi(
            `Update Shift ${editingShiftId} for ${selectedUnitForShifts.unit_code} (PATCH /api/masters/shifts/${editingShiftId}/)`,
            () => superadminApi.updateShift(editingShiftId, shiftPayload)
          )
        : await timedSiteUnitsApi(
            `Create Shift for ${selectedUnitForShifts.unit_code} (POST /api/masters/shifts/)`,
            () => superadminApi.createShift(shiftPayload)
          );
      console.log('[SiteUnits][ShiftSave] response:', {
        success: res.success,
        statusCode: res.statusCode,
        data: res.data,
        error: res.error,
      });

      if (res.success) {
        showToast({
          type: 'success',
          title: editingShiftId
            ? (isHindi ? 'शिफ्ट अपडेट की गई' : 'Shift Updated')
            : (isHindi ? 'शिफ्ट जोड़ी गई' : 'Shift Added'),
          message: editingShiftId
            ? (isHindi
                ? `शिफ्ट '${newShiftName}' सफलतापूर्वक अपडेट हो गई!`
                : `Shift '${newShiftName}' updated successfully!`)
            : (isHindi
                ? `यूनिट ${selectedUnitForShifts.unit_code} के लिए शिफ्ट '${newShiftName}' बनाई गई!`
                : `Shift '${newShiftName}' created for unit ${selectedUnitForShifts.unit_code}!`),
        });
        setEditingShiftId(null);
        setNewShiftName('');
        // Refresh shift list
        const refreshed = await timedSiteUnitsApi(`Refresh Shifts for ${selectedUnitForShifts.unit_code} (GET /api/masters/shifts/)`, () =>
          superadminApi.getShifts(selectedUnitForShifts.unit_code)
        );
        if (refreshed.success && refreshed.data) {
          const list = Array.isArray(refreshed.data) ? refreshed.data : (refreshed.data as any).results || [];
          setUnitShifts(list);
        }
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'विफल' : 'Failed',
          message: res.error || (isHindi ? 'शिफ्ट सहेजी नहीं जा सकी।' : 'Could not save shift.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'त्रुटि' : 'Error',
        message: e?.message || (isHindi ? 'बैकएंड से कनेक्ट करने में विफल।' : 'Failed to connect to backend.'),
      });
    } finally {
      setSavingShift(false);
    }
  };

  const handleOpenEditGps = (unit: BackendUnit) => {
    setSelectedUnitForGps(unit);
    const rawLat = unit.unit_lattitude || unit.latitude || '';
    const rawLon = unit.unit_longtitude || unit.longitude || '';
    const rawRadius = unit.area_meters || '20';
    setEditLat(String(rawLat));
    setEditLon(String(rawLon));
    setEditRadius(String(rawRadius));
    setEditReason('Updated Site Geofencing Coordinates');
    setEditGpsModalVisible(true);
  };

  const handleSaveGps = async () => {
    if (!selectedUnitForGps) return;
    const cleanLat = editLat.trim();
    const cleanLon = editLon.trim();
    const cleanRadius = editRadius.trim() || '20';
    const cleanReason = editReason.trim() || 'Updated Site Geofencing Coordinates';

    if (!cleanLat || isNaN(parseFloat(cleanLat))) {
      showToast({
        type: 'error',
        title: isHindi ? 'अमान्य अक्षांश' : 'Invalid Latitude',
        message: isHindi
          ? 'कृपया मान्य संख्यात्मक अक्षांश दर्ज करें (उदा. 18.5640)'
          : 'Please enter a valid numeric latitude (e.g. 18.5640)',
      });
      return;
    }
    if (!cleanLon || isNaN(parseFloat(cleanLon))) {
      showToast({
        type: 'error',
        title: isHindi ? 'अमान्य देशांतर' : 'Invalid Longitude',
        message: isHindi
          ? 'कृपया मान्य संख्यात्मक देशांतर दर्ज करें (उदा. 73.9138)'
          : 'Please enter a valid numeric longitude (e.g. 73.9138)',
      });
      return;
    }

    setUpdatingGps(true);
    try {
      const res = await timedSiteUnitsApi(`Update Geofence Coordinates for ${selectedUnitForGps.unit_code} (PUT/PATCH /api/masters/units/)`, () =>
        superadminApi.updateUnit(selectedUnitForGps.id, {
          unit_lattitude: cleanLat,
          unit_longtitude: cleanLon,
          area_meters: cleanRadius,
          reason_for_updation: cleanReason,
        })
      );

      if (res.success) {
        const updatedList = units.map((u) =>
          u.id === selectedUnitForGps.id
            ? {
                ...u,
                unit_lattitude: cleanLat,
                unit_longtitude: cleanLon,
                area_meters: cleanRadius,
              }
            : u
        );
        cachedUnits = updatedList;
        setUnits(updatedList);
        showToast({
          type: 'success',
          title: isHindi ? 'GPS निर्देशांक अपडेट हुए' : 'GPS Coordinates Updated',
          message: isHindi
            ? `${selectedUnitForGps.unit_name} (${selectedUnitForGps.unit_code}) के निर्देशांक सफलतापूर्वक अपडेट हो गए।`
            : `${selectedUnitForGps.unit_name} (${selectedUnitForGps.unit_code}) coordinates updated successfully.`,
        });
        setEditGpsModalVisible(false);
        fetchUnits(true);
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'अपडेट विफल' : 'Update Failed',
          message: res.error || (isHindi ? 'बैकएंड में GPS अपडेट नहीं हो सका।' : 'Could not update GPS in backend.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'त्रुटि' : 'Error',
        message: e?.message || (isHindi ? 'नेटवर्क त्रुटि हुई।' : 'Network error occurred.'),
      });
    } finally {
      setUpdatingGps(false);
    }
  };

  const openMapPicker = async (target: 'add' | 'edit') => {
    Keyboard.dismiss();
    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
      } catch {}
    }

    const rawLat = target === 'add' ? parseFloat(lat) : parseFloat(editLat);
    const rawLon = target === 'add' ? parseFloat(lon) : parseFloat(editLon);
    const startLat = !isNaN(rawLat) && rawLat !== 0 ? rawLat : 18.5204;
    const startLon = !isNaN(rawLon) && rawLon !== 0 ? rawLon : 73.8567;

    setMapPickerTarget(target);
    setMapInitialCenter({ lat: startLat, lon: startLon });
    setMapTempLat(startLat.toFixed(6));
    setMapTempLon(startLon.toFixed(6));
    setMapPickerVisible(true);
  };

  const onMapPickerMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'PICKED' && data.latitude && data.longitude) {
        const pLat = parseFloat(data.latitude);
        const pLon = parseFloat(data.longitude);
        if (!isNaN(pLat) && !isNaN(pLon)) {
          setMapTempLat(pLat.toFixed(6));
          setMapTempLon(pLon.toFixed(6));
        }
      } else if (data.type === 'GPS_ERROR') {
        showToast({
          type: 'error',
          title: isHindi ? 'GPS अनुपलब्ध' : 'GPS Unavailable',
          message:
            data.message ||
            (isHindi
              ? 'कृपया डिवाइस लोकेशन (GPS) और अनुमतियां सक्षम करें।'
              : 'Please enable Device Location (GPS) & permissions.'),
        });
      }
    } catch {}
  };

  const confirmMapPicker = () => {
    if (mapPickerTarget === 'add') {
      setLat(mapTempLat);
      setLon(mapTempLon);
      setErrors((prev) => ({ ...prev, lat: '', lon: '' }));
    } else {
      setEditLat(mapTempLat);
      setEditLon(mapTempLon);
    }
    setMapPickerVisible(false);
    showToast({
      type: 'success',
      title: isHindi ? 'लोकेशन चयनित' : 'Location Selected',
      message: isHindi
        ? `अक्षांश: ${mapTempLat}, देशांतर: ${mapTempLon} स्वतः भर गए!`
        : `Lat: ${mapTempLat}, Lon: ${mapTempLon} auto-filled!`,
    });
  };

  const buildMapPickerHtml = (initLat: number, initLon: number, radiusM: number) => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    body, html, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #e2e8f0; }
    .search-box {
      position: absolute; top: 10px; left: 10px; right: 10px; z-index: 1000;
      display: flex; gap: 6px; background: #fff; padding: 6px; border-radius: 10px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.18);
    }
    .search-box input {
      flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px 10px; font-size: 13px; outline: none;
    }
    .search-box button {
      background: #C62828; color: #fff; border: none; border-radius: 8px; padding: 7px 12px; font-size: 12px; font-weight: 700;
    }
    .gps-btn {
      position: absolute; bottom: 18px; right: 12px; z-index: 1000;
      background: #fff; color: #C62828; border: 1.5px solid #C62828; border-radius: 22px;
      padding: 8px 14px; font-size: 12px; font-weight: 800; box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    }
    .hint-pill {
      position: absolute; bottom: 18px; left: 12px; z-index: 1000;
      background: rgba(15,23,42,0.82); color: #fff; border-radius: 14px;
      padding: 6px 10px; font-size: 11px; font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="search-box">
    <input id="q" type="text" placeholder="${isHindi ? 'शहर, क्षेत्र या स्थान खोजें...' : 'Search city, area or landmark...'}" />
    <button onclick="searchPlace()">${isHindi ? 'खोजें' : 'Go'}</button>
  </div>
  <div id="map"></div>
  <div class="hint-pill">${isHindi ? 'मानचित्र पर टैप करें या पिन खींचें' : 'Tap map or drag pin'}</div>
  <button class="gps-btn" onclick="useMyGps()">${isHindi ? 'मेरा GPS' : 'My GPS'}</button>
  <script>
    var map = L.map('map', { zoomControl: false }).setView([${initLat}, ${initLon}], 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    var marker = L.marker([${initLat}, ${initLon}], { draggable: true }).addTo(map);
    var circle = L.circle([${initLat}, ${initLon}], {
      color: '#C62828', fillColor: '#C62828', fillOpacity: 0.18, radius: ${Math.max(radiusM || 50, 20)}
    }).addTo(map);

    function emit(lat, lon) {
      marker.setLatLng([lat, lon]);
      circle.setLatLng([lat, lon]);
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'PICKED', latitude: lat, longitude: lon }));
      }
    }

    map.on('click', function(e) {
      emit(e.latlng.lat, e.latlng.lng);
    });

    marker.on('dragend', function() {
      var p = marker.getLatLng();
      emit(p.lat, p.lng);
    });

    function useMyGps() {
      var btn = document.querySelector('.gps-btn');
      if (!navigator.geolocation) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'GPS_ERROR', message: '${isHindi ? 'जियोलोकेशन समर्थित नहीं है।' : 'Geolocation not supported.'}' }));
        }
        return;
      }
      if (btn) btn.textContent = '${isHindi ? 'खोज रहे हैं...' : 'Locating...'}';
      function onSuccess(pos) {
        if (btn) btn.textContent = '${isHindi ? 'मेरा GPS' : 'My GPS'}';
        var la = pos.coords.latitude, lo = pos.coords.longitude;
        map.setView([la, lo], 17);
        emit(la, lo);
      }
      function onFallbackError(err) {
        if (btn) btn.textContent = '${isHindi ? 'मेरा GPS' : 'My GPS'}';
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'GPS_ERROR',
            message: err && err.message ? err.message : '${isHindi ? 'वर्तमान GPS लोकेशन प्राप्त करने में असमर्थ।' : 'Unable to fetch current GPS location.'}'
          }));
        }
      }
      navigator.geolocation.getCurrentPosition(
        onSuccess,
        function() {
          // Fallback to network/coarse location if high-accuracy GPS times out indoors
          navigator.geolocation.getCurrentPosition(
            onSuccess,
            onFallbackError,
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 30000 }
          );
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    }

    function searchPlace() {
      var q = document.getElementById('q').value.trim();
      if (!q) return;
      fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q))
        .then(function(r) { return r.json(); })
        .then(function(res) {
          if (res && res.length > 0) {
            var la = parseFloat(res[0].lat), lo = parseFloat(res[0].lon);
            map.setView([la, lo], 16);
            emit(la, lo);
          }
        }).catch(function() {});
    }
  </script>
</body>
</html>`;

  const handleCreateUnit = async () => {
    const errs: Record<string, string> = {};
    if (!unitCode.trim())
      errs.unitCode = isHindi ? 'यूनिट कोड आवश्यक है (उदा. U105)' : 'Unit code is required (e.g. U105)';
    if (!unitName.trim())
      errs.unitName = isHindi ? 'साइट का नाम आवश्यक है' : 'Site name is required';
    if (!stateName.trim())
      errs.stateName = isHindi ? 'कृपया राज्य चुनें या दर्ज करें।' : 'Please select or enter State.';
    if (!unitCity.trim())
      errs.unitCity = isHindi ? 'शहर आवश्यक है' : 'City is required';
    if (!pincode.trim() || pincode.trim().length !== 6 || isNaN(Number(pincode.trim()))) {
      errs.pincode = isHindi ? 'मान्य 6-अंकीय पिनकोड आवश्यक है' : 'Valid 6-digit Pincode is required';
    }
    if (!fileNo.trim() || fileNo.trim() === '0') {
      errs.fileNo = isHindi ? 'फ़ाइल नंबर आवश्यक है' : 'File Number is required';
    }
    if (!lat.trim()) errs.lat = isHindi ? 'अक्षांश आवश्यक है' : 'Latitude is required';
    if (!lon.trim()) errs.lon = isHindi ? 'देशांतर आवश्यक है' : 'Longitude is required';

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      showToast({
        type: 'error',
        title: isHindi ? 'मान्यता त्रुटि' : 'Validation Error',
        message: Object.values(errs)[0],
      });
      return;
    }

    setCreating(true);
    try {
      // Backend client_code check requires non-empty and != 'Select'.
      // If client is not selected, fallback seamlessly to company code or 'GENERAL' so backend doesn't reject.
      const resolvedClientCode = clientCode.trim() || compCode.trim() || 'GENERAL';

      const res = await timedSiteUnitsApi(`Create Site Unit (POST /api/masters/units/)`, () =>
        superadminApi.createUnit({
          comp_code: compCode.trim().toUpperCase(),
          client_code: resolvedClientCode.toUpperCase(),
          unit_code: unitCode.trim().toUpperCase(),
          unit_name: unitName.trim(),
          unit_add1: unitAdd1.trim() || `${unitName.trim()} Premises`,
          unit_add2: unitAdd2.trim() || `${unitCity.trim()} Site Location`,
          unit_city: unitCity.trim(),
          state_name: stateName.trim(),
          pincode: pincode.trim(),
          file_no: fileNo.trim(),
          area_meters: radiusMeters.trim() || '150',
          unit_lattitude: lat.trim(),
          unit_longtitude: lon.trim(),
        })
      );

      if (res.success) {
        showToast({
          type: 'success',
          title: isHindi ? 'साइट जोड़ी गई' : 'Site Added',
          message: isHindi
            ? `${unitName} (${unitCode.toUpperCase()}) सफलतापूर्वक बनाई गई।`
            : `${unitName} (${unitCode.toUpperCase()}) has been successfully created.`,
        });
        setModalVisible(false);
        setUnitCode('');
        setUnitName('');
        setUnitAdd1('');
        setUnitAdd2('');
        setUnitCity('');
        setPincode('');
        setFileNo('');
        setLat('');
        setLon('');
        setErrors({});
        fetchUnits(true);
      } else {
        showToast({
          type: 'error',
          title: isHindi ? 'निर्माण विफल' : 'Creation Failed',
          message: res.error || (isHindi ? 'यूनिट सहेजी नहीं जा सकी।' : 'Could not save unit.'),
        });
      }
    } catch (e: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'त्रुटि' : 'Error',
        message: e?.message || (isHindi ? 'नेटवर्क त्रुटि हुई।' : 'Network error occurred.'),
      });
    } finally {
      setCreating(false);
    }
  };

  const filteredUnits = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return units;
    return units.filter((u) => (
      (u.unit_name && u.unit_name.toLowerCase().includes(q)) ||
      (u.unit_code && u.unit_code.toLowerCase().includes(q)) ||
      (u.comp_code && u.comp_code.toLowerCase().includes(q)) ||
      (u.state_name && u.state_name.toLowerCase().includes(q))
    ));
  }, [units, searchQuery]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.toLowerCase().trim();
    if (!q) return availableClients;
    return availableClients.filter((c) => (
      c.client_name?.toLowerCase().includes(q) ||
      c.client_code?.toLowerCase().includes(q)
    ));
  }, [availableClients, clientSearch]);

  const sortedUniqueStates = useMemo(() => {
    const map = new Map<string, { sName: string; item: any }>();
    availableStates.forEach((s: any) => {
      const name = String(s.state_name || s.name || s.state || s.stateName || '').trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { sName: name, item: s });
      }
    });
    ALL_INDIAN_STATES.forEach((st) => {
      if (!map.has(st.toLowerCase())) {
        map.set(st.toLowerCase(), { sName: st, item: { state_name: st } });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.sName.localeCompare(b.sName));
  }, [availableStates]);

  const filteredStates = useMemo(() => {
    const q = stateSearch.toLowerCase().trim();
    if (!q) return sortedUniqueStates;
    return sortedUniqueStates.filter((u) => u.sName.toLowerCase().includes(q));
  }, [sortedUniqueStates, stateSearch]);

  const filteredCities = useMemo(() => {
    const q = citySearch.toLowerCase().trim();
    if (!q) return availableCities;
    return availableCities.filter((c) => c.toLowerCase().includes(q));
  }, [availableCities, citySearch]);

  const renderUnitCard = ({ item }: { item: BackendUnit }) => {
    const rawLat = item.unit_lattitude || item.latitude;
    const rawLon = item.unit_longtitude || item.longitude;
    const numLat = rawLat ? parseFloat(rawLat) : NaN;
    const numLon = rawLon ? parseFloat(rawLon) : NaN;
    const hasGps = !isNaN(numLat) && !isNaN(numLon) && numLat !== 0 && numLon !== 0;

    const locationStr = [item.unit_city, item.state_name].filter(Boolean).join(', ') || '—';

    return (
      <View style={styles.unitCard}>
        {/* Header */}
        <View style={styles.unitHeader}>
          <View style={styles.unitIconWrap}>
            <Ionicons name="location-outline" size={ms(20)} color="#C62828" />
          </View>
          <View style={styles.unitTitleWrap}>
            <Text style={styles.unitTitle} numberOfLines={1}>{item.unit_name}</Text>
            <View style={styles.unitSubRow}>
              <View style={styles.unitCodeBadge}>
                <Text style={styles.unitCodeBadgeText}>{item.unit_code}</Text>
              </View>
              <View style={[styles.gpsBadge, hasGps ? styles.gpsBadgeActive : styles.gpsBadgeInactive]}>
                <Ionicons
                  name={hasGps ? 'checkmark-circle-outline' : 'alert-circle-outline'}
                  size={ms(11)}
                  color={hasGps ? '#15803D' : '#DC2626'}
                />
                <Text style={hasGps ? styles.gpsBadgeTextActive : styles.gpsBadgeTextInactive}>
                  {hasGps ? (isHindi ? 'GPS सेट' : 'GPS Set') : (isHindi ? 'GPS नहीं' : 'No GPS')}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Info grid */}
        <View style={styles.infoGrid}>
          <View style={styles.infoRow}>
            <View style={styles.infoIconWrap}>
              <Ionicons name="location-outline" size={ms(12)} color="#64748B" />
            </View>
            <Text style={styles.infoLabel}>{isHindi ? 'स्थान' : 'Location'}</Text>
            <Text style={styles.infoValue} numberOfLines={1}>{locationStr}</Text>
          </View>
          <View style={[styles.infoRow, styles.infoRowBorder]}>
            <View style={styles.infoIconWrap}>
              <Ionicons name="business-outline" size={ms(12)} color="#64748B" />
            </View>
            <Text style={styles.infoLabel}>{isHindi ? 'कंपनी' : 'Company'}</Text>
            <Text style={styles.infoValue} numberOfLines={1}>{item.comp_code || '—'}</Text>
          </View>
          {hasGps && (
            <View style={[styles.infoRow, styles.infoRowBorder]}>
              <View style={styles.infoIconWrap}>
                <Ionicons name="navigate-outline" size={ms(12)} color="#64748B" />
              </View>
              <Text style={styles.infoLabel}>{isHindi ? 'निर्देशांक' : 'Coordinates'}</Text>
              <Text style={styles.infoValue} numberOfLines={1}>
                {numLat.toFixed(4)}, {numLon.toFixed(4)}
              </Text>
            </View>
          )}
          {item.area_meters && (
            <View style={[styles.infoRow, styles.infoRowBorder]}>
              <View style={styles.infoIconWrap}>
                <Ionicons name="radio-button-on-outline" size={ms(12)} color="#64748B" />
              </View>
              <Text style={styles.infoLabel}>{isHindi ? 'जियोफेंस दायरा' : 'Geofence Radius'}</Text>
              <Text style={styles.infoValue}>{item.area_meters}m</Text>
            </View>
          )}
        </View>

        {/* Footer action buttons */}
        <View style={styles.unitCardFooter}>
          <TouchableOpacity
            style={[styles.footerBtn, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}
            activeOpacity={0.75}
            onPress={() => handleOpenEditGps(item)}
          >
            <Ionicons name="map-outline" size={ms(13)} color="#15803D" />
            <Text style={[styles.footerBtnText, { color: '#15803D' }]}>
              {isHindi ? 'GPS संपादित करें' : 'Edit GPS'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.footerBtn, { backgroundColor: '#FCE8E8', borderColor: 'rgba(198,40,40,0.2)' }]}
            activeOpacity={0.75}
            onPress={() => handleOpenShifts(item)}
          >
            <Ionicons name="time-outline" size={ms(13)} color="#C62828" />
            <Text style={[styles.footerBtnText, { color: '#C62828' }]}>
              {isHindi ? 'शिफ्ट' : 'Shifts'}
            </Text>
          </TouchableOpacity>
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
          title={isHindi ? 'साइट यूनिट्स' : 'Site Units'}
          subtitle={isHindi ? 'जियोफेंस और स्थान मास्टर' : 'Geofence & Location Master'}
          onBack={goBack}
          rightComponent={
            <TouchableOpacity
              style={styles.addSiteBtn}
              activeOpacity={0.8}
              onPress={() => {
                setModalVisible(true);
                if (!cachedClients) fetchClients(false);
                if (!cachedStates) fetchStates(false);
              }}
            >
              <Ionicons name="add-outline" size={12} color="#FFFFFF" />
              <Text style={styles.addSiteBtnText}>
                {isHindi ? 'यूनिट जोड़ें' : 'Add Unit'}
              </Text>
            </TouchableOpacity>
          }
        />
      }
    >
      <View style={styles.contentWrap}>
        {/* Search */}
        <View style={styles.searchWrap}>
          <AppTextInput
            placeholder={
              isHindi
                ? 'यूनिट नाम, कोड या राज्य से साइट खोजें...'
                : 'Search sites by unit name, code, state...'
            }
            value={searchQuery}
            onChangeText={setSearchQuery}
            iconLeft="search"
          />
        </View>

        {/* Stats */}
        <View style={styles.statsBar}>
          <Text style={styles.statsText}>
            {isHindi
              ? `पंजीकृत साइट्स: ${units.length} • फ़िल्टर किए गए: ${filteredUnits.length}`
              : `Registered Sites: ${units.length} • Filtered: ${filteredUnits.length}`}
          </Text>
        </View>

        {loading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator size="small" color="#C62828" />
            <Text style={{ marginTop: 8, color: '#64748B', fontSize: 12 }}>
              {isHindi ? 'यूनिट्स लोड हो रही हैं...' : 'Loading units...'}
            </Text>
          </View>
        ) : (
          <FlatList
            data={filteredUnits}
            keyExtractor={(item, index) => `${item.unit_code}-${index}`}
            renderItem={renderUnitCard}
            initialNumToRender={15}
            maxToRenderPerBatch={15}
            windowSize={5}
            removeClippedSubviews={Platform.OS === 'android'}
            contentContainerStyle={{ paddingBottom: bottomInset + 120 }}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          />
        )}
      </View>

      {/* Add Unit Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              {
                paddingBottom: keyboardHeight > 0 ? keyboardHeight + 10 : bottomInset + 10,
                maxHeight: keyboardHeight > 0 ? '95%' : '85%',
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleWrap}>
                <View style={styles.modalIconWrap}>
                  <Ionicons name="add-circle-outline" size={ms(18)} color="#C62828" />
                </View>
                <View>
                  <Text style={styles.modalTitle}>
                    {isHindi ? 'नई साइट यूनिट जोड़ें' : 'Add New Site Unit'}
                  </Text>
                  <Text style={styles.modalSubtitle}>
                    {isHindi ? 'जियोफेंस और GPS सेट करें' : 'Set up geofence & GPS'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setModalVisible(false)}
              >
                <Ionicons name="close" size={ms(16)} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: ms(30) }}
            >
              {/* Client Selection (Optional) */}
              <Text style={styles.pickerLabel}>
                {isHindi ? 'क्लाइंट (वैकल्पिक)' : 'Client (Optional)'}
              </Text>
              <TouchableOpacity
                style={styles.selectorBox}
                activeOpacity={0.8}
                onPress={() => {
                  Keyboard.dismiss();
                  setClientPickerVisible(true);
                  if (availableClients.length === 0) fetchClients();
                }}
              >
                <Text style={clientCode ? styles.selectorBoxText : styles.selectorBoxPlaceholder}>
                  {clientName
                    ? `${clientName} (${clientCode})`
                    : clientCode ||
                      (isHindi
                        ? 'क्लाइंट चुनें (डिफ़ॉल्ट: मुख्य कंपनी)'
                        : 'Select Client (Default: Main Company)')}
                </Text>
                <Ionicons name="chevron-down-outline" size={16} color="#64748B" />
              </TouchableOpacity>

              <AppTextInput
                label={isHindi ? 'यूनिट कोड *' : 'Unit Code *'}
                placeholder={isHindi ? 'उदा. U105' : 'e.g. U105'}
                value={unitCode}
                onChangeText={(v) => {
                  setUnitCode(v.toUpperCase());
                  if (errors.unitCode) setErrors((prev) => ({ ...prev, unitCode: '' }));
                }}
                autoCapitalize="characters"
                iconLeft="briefcase"
                error={errors.unitCode}
              />
              <AppTextInput
                label={isHindi ? 'साइट / यूनिट का नाम *' : 'Site / Unit Name *'}
                placeholder={
                  isHindi ? 'उदा. HDFC बैंक कॉर्पोरेट मुख्यालय' : 'e.g. HDFC Bank Corporate Headquarters'
                }
                value={unitName}
                onChangeText={(v) => {
                  setUnitName(v);
                  if (errors.unitName) setErrors((prev) => ({ ...prev, unitName: '' }));
                }}
                iconLeft="map-pin"
                error={errors.unitName}
              />

              {/* State Selection (Dropdown) */}
              <Text style={styles.pickerLabel}>
                {isHindi ? 'शाखा राज्य *' : 'Branch State *'}
              </Text>
              <TouchableOpacity
                style={[
                  styles.selectorBox,
                  errors.stateName ? styles.selectorBoxError : null,
                ]}
                activeOpacity={0.8}
                onPress={() => {
                  Keyboard.dismiss();
                  setStatePickerVisible(true);
                  if (availableStates.length === 0) fetchStates();
                }}
              >
                <Text style={stateName ? styles.selectorBoxText : styles.selectorBoxPlaceholder}>
                  {stateName || (isHindi ? 'शाखा राज्य चुनें' : 'Select Branch State')}
                </Text>
                <Ionicons name="chevron-down-outline" size={16} color="#64748B" />
              </TouchableOpacity>
              {errors.stateName ? (
                <Text style={styles.fieldErrorText}>{errors.stateName}</Text>
              ) : null}

              {/* City Selection (Dropdown - Filtered by Selected State from SQL) */}
              <Text style={styles.pickerLabel}>{isHindi ? 'शहर *' : 'City *'}</Text>
              <TouchableOpacity
                style={[
                  styles.selectorBox,
                  errors.unitCity ? styles.selectorBoxError : null,
                ]}
                activeOpacity={0.8}
                onPress={() => {
                  Keyboard.dismiss();
                  if (!stateName.trim()) {
                    showToast({
                      type: 'warning',
                      title: isHindi ? 'पहले राज्य चुनें' : 'Select State First',
                      message: isHindi
                        ? 'शहर लोड करने के लिए कृपया पहले शाखा राज्य चुनें।'
                        : 'Please select a Branch State first to load its cities.',
                    });
                    return;
                  }
                  setCitySearch('');
                  setCityPickerVisible(true);
                  fetchCitiesForState(stateName);
                }}
              >
                <Text style={unitCity ? styles.selectorBoxText : styles.selectorBoxPlaceholder}>
                  {unitCity ||
                    (stateName
                      ? isHindi
                        ? `${stateName} में शहर चुनें`
                        : `Select City in ${stateName}`
                      : isHindi
                        ? 'पहले राज्य चुनें'
                        : 'Select State First')}
                </Text>
                <Ionicons name="chevron-down-outline" size={16} color="#64748B" />
              </TouchableOpacity>
              {errors.unitCity ? (
                <Text style={styles.fieldErrorText}>{errors.unitCity}</Text>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <AppTextInput
                    label={isHindi ? 'पिनकोड (6-अंक) *' : 'Pincode (6-digit) *'}
                    placeholder={isHindi ? 'उदा. 411001' : 'e.g. 411001'}
                    value={pincode}
                    onChangeText={(v) => {
                      setPincode(v);
                      if (errors.pincode) setErrors((prev) => ({ ...prev, pincode: '' }));
                    }}
                    keyboardType="numeric"
                    maxLength={6}
                    iconLeft="location"
                    error={errors.pincode}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppTextInput
                    label={isHindi ? 'फ़ाइल नंबर *' : 'File Number *'}
                    placeholder={isHindi ? 'उदा. 101' : 'e.g. 101'}
                    value={fileNo}
                    onChangeText={(v) => {
                      setFileNo(v);
                      if (errors.fileNo) setErrors((prev) => ({ ...prev, fileNo: '' }));
                    }}
                    iconLeft="file-text"
                    error={errors.fileNo}
                  />
                </View>
              </View>

              <AppTextInput
                label={isHindi ? 'स्थान / पता पंक्ति 1' : 'Location / Address Line 1'}
                placeholder={isHindi ? 'परिसर का पता' : 'Premises Address'}
                value={unitAdd1}
                onChangeText={setUnitAdd1}
                iconLeft="map-pin"
              />

              <AppTextInput
                label={isHindi ? 'सड़क / मार्ग / गली' : 'Street / Road / Lane'}
                placeholder={isHindi ? 'साइट स्थान / सड़क' : 'Site Location / Street'}
                value={unitAdd2}
                onChangeText={setUnitAdd2}
                iconLeft="map-pin"
              />

              <TouchableOpacity
                onPress={() => openMapPicker('add')}
                activeOpacity={0.8}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  backgroundColor: '#ECFDF5',
                  borderWidth: 1,
                  borderColor: '#6EE7B7',
                  borderRadius: 10,
                  paddingVertical: 11,
                  marginBottom: 12,
                }}
              >
                <Ionicons name="location-outline" size={16} color="#047857" />
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#047857' }}>
                  {isHindi
                    ? 'मानचित्र पर स्थान चुनें (स्वतः अक्षांश / देशांतर)'
                    : 'Pick Location on Map (Auto Lat / Lon)'}
                </Text>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <AppTextInput
                    label={isHindi ? 'अक्षांश *' : 'Latitude *'}
                    placeholder="18.5204"
                    value={lat}
                    onChangeText={(v) => {
                      setLat(v);
                      if (errors.lat) setErrors((prev) => ({ ...prev, lat: '' }));
                    }}
                    keyboardType="numeric"
                    iconLeft="location"
                    error={errors.lat}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppTextInput
                    label={isHindi ? 'देशांतर *' : 'Longitude *'}
                    placeholder="73.8567"
                    value={lon}
                    onChangeText={(v) => {
                      setLon(v);
                      if (errors.lon) setErrors((prev) => ({ ...prev, lon: '' }));
                    }}
                    keyboardType="numeric"
                    iconLeft="location"
                    error={errors.lon}
                  />
                </View>
              </View>
              <AppTextInput
                label={isHindi ? 'जियोफेंस दायरा (मीटर)' : 'Geofence Radius (Meters)'}
                value={radiusMeters}
                onChangeText={setRadiusMeters}
                keyboardType="numeric"
                iconLeft="shield"
              />

              <AppButton
                title={
                  creating
                    ? isHindi
                      ? 'यूनिट सहेजी जा रही है...'
                      : 'Saving Unit...'
                    : isHindi
                      ? 'साइट यूनिट बनाएं'
                      : 'Create Site Unit'
                }
                onPress={handleCreateUnit}
                loading={creating}
                style={{ marginTop: 12, marginBottom: 20 }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Option 2: Manage Shifts Bottom Sheet Modal */}
      <Modal
        visible={shiftsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setShiftsModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
        >
          <View
            style={[
              styles.modalContent,
              { maxHeight: '90%' },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {selectedUnitForShifts ? selectedUnitForShifts.unit_name : isHindi ? 'यूनिट' : 'Unit'}{' '}
                  {isHindi ? 'शिफ्ट्स' : 'Shifts'}
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700', marginTop: 2 }}>
                  {isHindi ? 'यूनिट कोड' : 'Unit Code'}: {selectedUnitForShifts?.unit_code} •{' '}
                  {isHindi ? 'समय और शिफ्ट नियम' : 'Timings & Shift Rules'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setShiftsModalVisible(false)}
              >
                <Ionicons name="close-outline" size={16} color="#C62828" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              contentContainerStyle={{ paddingBottom: bottomInset + ms(30) }}
            >
              {/* Existing Shifts for this Unit */}
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A', marginTop: 8, marginBottom: 6 }}>
                {isHindi ? `सक्रिय शिफ्ट्स (${unitShifts.length})` : `Active Shifts (${unitShifts.length})`}
              </Text>

              {loadingShifts ? (
                <ActivityIndicator size="small" color="#C62828" style={{ marginVertical: 14 }} />
              ) : unitShifts.length > 0 ? (
                <View style={styles.shiftListWrap}>
                  {unitShifts.map((s: any, idx: number) => (
                    <View key={s.id || idx} style={styles.shiftItemCard}>
                      <View style={styles.shiftItemLeft}>
                        <Ionicons name="time-outline" size={ms(14)} color="#C62828" />
                        <Text style={styles.shiftNameText}>{s.shift_name}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={styles.shiftTimeBadge}>
                          <Text style={styles.shiftTimeText}>
                            {s.shift_from || s.in_time} - {s.shift_to || s.out_time}
                          </Text>
                        </View>
                        {s.id ? (
                          <TouchableOpacity
                            onPress={() => handleStartEditShift(s)}
                            style={{
                              padding: 6,
                              borderRadius: 8,
                              backgroundColor: editingShiftId === s.id ? '#FEE2E2' : '#F1F5F9',
                            }}
                            activeOpacity={0.7}
                          >
                            <Ionicons name="create-outline" size={ms(15)} color="#C62828" />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyShiftsNotice}>
                  <Text style={styles.emptyShiftsText}>
                    {isHindi
                      ? 'इस यूनिट के लिए अभी तक कोई शिफ्ट कॉन्फ़िगर नहीं है।'
                      : 'No shifts configured for this unit yet.'}
                  </Text>
                  <Text style={[styles.emptyShiftsText, { fontSize: 10, marginTop: 2 }]}>
                    {isHindi
                      ? 'स्वचालित उपस्थिति घंटे की गणना सक्षम करने के लिए नीचे एक शिफ्ट जोड़ें।'
                      : 'Add a shift below to enable automatic attendance hours calculation.'}
                  </Text>
                </View>
              )}

              {/* Add / Edit Shift for this Unit */}
              <View style={styles.addShiftBox}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <Text style={styles.addShiftBoxTitle}>
                    {editingShiftId
                      ? (isHindi ? 'शिफ्ट संपादित करें' : 'Edit Shift')
                      : isHindi
                        ? `+ ${selectedUnitForShifts?.unit_code} के लिए शिफ्ट जोड़ें`
                        : `+ Add Shift for ${selectedUnitForShifts?.unit_code}`}
                  </Text>
                  {editingShiftId ? (
                    <TouchableOpacity onPress={handleCancelEditShift} activeOpacity={0.7}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#C62828' }}>
                        {isHindi ? 'रद्द करें' : 'Cancel Edit'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <AppTextInput
                  label={isHindi ? 'शिफ्ट का नाम' : 'Shift Name'}
                  placeholder={isHindi ? 'उदा. डे शिफ्ट / नाइट शिफ्ट / सामान्य' : 'e.g. Day Shift / Night Shift / General'}
                  value={newShiftName}
                  onChangeText={setNewShiftName}
                />

                <View style={styles.timeInputsRow}>
                  <View style={{ flex: 1 }}>
                    <AppTextInput
                      label={isHindi ? 'प्रारंभ समय (24h)' : 'Start Time (24h)'}
                      placeholder="09:00"
                      value={newShiftFrom}
                      onChangeText={setNewShiftFrom}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppTextInput
                      label={isHindi ? 'समाप्ति समय (24h)' : 'End Time (24h)'}
                      placeholder="18:00"
                      value={newShiftTo}
                      onChangeText={setNewShiftTo}
                    />
                  </View>
                </View>

                <AppButton
                  title={
                    savingShift
                      ? isHindi
                        ? 'सहेजा जा रहा है...'
                        : 'Saving...'
                      : editingShiftId
                        ? (isHindi ? 'शिफ्ट अपडेट करें' : 'Update Shift')
                        : (isHindi ? 'यूनिट में शिफ्ट जोड़ें' : 'Add Shift to Unit')
                  }
                  onPress={handleCreateShift}
                  loading={savingShift}
                  style={{ marginTop: 10 }}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Edit GPS Coordinates Modal ── */}
      <Modal
        visible={editGpsModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setEditGpsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              {
                paddingBottom: keyboardHeight > 0 ? keyboardHeight + 10 : bottomInset + 10,
                maxHeight: keyboardHeight > 0 ? '95%' : '85%',
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  {isHindi ? 'GPS निर्देशांक अपडेट करें' : 'Update GPS Coordinates'}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B', marginTop: 2 }}>
                  {selectedUnitForGps?.unit_name} ({selectedUnitForGps?.unit_code})
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setEditGpsModalVisible(false)}
              >
                <Ionicons name="close-outline" size={16} color="#C62828" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{ paddingTop: 10, paddingBottom: 20 }}
            >
              <View style={{ backgroundColor: '#FCE8E8', padding: 12, borderRadius: 10, marginBottom: 16, borderWidth: 1, borderColor: '#F2C6C6' }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#C62828', marginBottom: 2 }}>
                  {isHindi ? 'साइट जियोफेंसिंग एंकर' : 'Site Geofencing Anchor'}
                </Text>
                <Text style={{ fontSize: 10, color: '#334155' }}>
                  {isHindi
                    ? 'इस यूनिट में तैनात कर्मचारियों को उपस्थिति पंच करने के लिए निर्धारित दायरे के भीतर होना चाहिए।'
                    : 'Workers deployed to this unit must be within the specified radius to punch attendance.'}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => openMapPicker('edit')}
                activeOpacity={0.8}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  backgroundColor: '#ECFDF5',
                  borderWidth: 1,
                  borderColor: '#6EE7B7',
                  borderRadius: 10,
                  paddingVertical: 11,
                  marginBottom: 14,
                }}
              >
                <Ionicons name="location-outline" size={16} color="#047857" />
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#047857' }}>
                  {isHindi ? 'मानचित्र खोलें और स्थान चुनें' : 'Open Map & Select Location'}
                </Text>
              </TouchableOpacity>

              <AppTextInput
                label={isHindi ? 'अक्षांश *' : 'Latitude *'}
                placeholder={isHindi ? 'उदा. 18.5640' : 'e.g. 18.5640'}
                value={editLat}
                onChangeText={setEditLat}
                keyboardType="numeric"
                helperText={isHindi ? 'दशमलव GPS अक्षांश निर्देशांक' : 'Decimal GPS Latitude coordinate'}
              />

              <AppTextInput
                label={isHindi ? 'देशांतर *' : 'Longitude *'}
                placeholder={isHindi ? 'उदा. 73.9138' : 'e.g. 73.9138'}
                value={editLon}
                onChangeText={setEditLon}
                keyboardType="numeric"
                helperText={isHindi ? 'दशमलव GPS देशांतर निर्देशांक' : 'Decimal GPS Longitude coordinate'}
              />

              <AppTextInput
                label={isHindi ? 'जियोफेंस दायरा (मीटर) *' : 'Geofence Radius (Meters) *'}
                placeholder={isHindi ? 'उदा. 20 / 50 / 100' : 'e.g. 20 / 50 / 100'}
                value={editRadius}
                onChangeText={setEditRadius}
                keyboardType="numeric"
                helperText={isHindi ? 'यूनिट के चारों ओर मीटर में पंच अनुमति दायरा' : 'Punch allowance radius in meters around the unit'}
              />

              <AppTextInput
                label={isHindi ? 'अपडेट करने का कारण *' : 'Reason for Updation *'}
                placeholder={
                  isHindi
                    ? 'उदा. साइट जियोफेंसिंग निर्देशांक अपडेट किए गए'
                    : 'e.g. Updated Site Geofencing Coordinates'
                }
                value={editReason}
                onChangeText={setEditReason}
                helperText={
                  isHindi
                    ? 'बदलाव सहेजने के लिए बैकएंड ऑडिट लॉग द्वारा आवश्यक'
                    : 'Required by backend audit log to save changes'
                }
              />

              <AppButton
                title={
                  updatingGps
                    ? isHindi
                      ? 'बदलाव सहेजे जा रहे हैं...'
                      : 'Saving Changes...'
                    : isHindi
                      ? 'GPS निर्देशांक सहेजें'
                      : 'Save GPS Coordinates'
                }
                onPress={handleSaveGps}
                loading={updatingGps}
                style={{ marginTop: 16 }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── Interactive Map Picker Modal (Auto-fills Lat & Lon) ── */}
      <Modal
        visible={mapPickerVisible}
        animationType="slide"
        transparent={false}
        statusBarTranslucent={false}
        onRequestClose={() => setMapPickerVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: '#FFFFFF', paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 28 : 0) }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              paddingVertical: 12,
              backgroundColor: '#FFFFFF',
              borderBottomWidth: 1,
              borderBottomColor: '#E2E8F0',
            }}
          >
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>
                {isHindi ? 'मानचित्र पर साइट स्थान चुनें' : 'Select Site Location on Map'}
              </Text>
              <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600', marginTop: 2 }}>
                {isHindi
                  ? 'कहीं भी टैप करें या पिन खींचें — अक्षांश और देशांतर स्वतः अपडेट होते हैं'
                  : 'Tap anywhere or drag pin — Lat & Lon update automatically'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setMapPickerVisible(false)}
            >
              <Ionicons name="close-outline" size={16} color="#C62828" />
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1 }}>
            <WebViewComponent
              ref={mapWebViewRef}
              originWhitelist={['*']}
              source={{
                html: buildMapPickerHtml(
                  mapInitialCenter.lat,
                  mapInitialCenter.lon,
                  parseFloat(mapPickerTarget === 'add' ? radiusMeters : editRadius) || 50
                ),
                baseUrl: 'https://localhost',
              }}
              onMessage={onMapPickerMessage}
              javaScriptEnabled
              domStorageEnabled
              geolocationEnabled
              style={{ flex: 1 }}
            />
          </View>

          <View
            style={{
              backgroundColor: '#FFFFFF',
              paddingHorizontal: 16,
              paddingTop: 12,
              paddingBottom: bottomInset + 8,
              borderTopWidth: 1,
              borderTopColor: '#E2E8F0',
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                backgroundColor: '#FCE8E8',
                borderWidth: 1,
                borderColor: '#F2C6C6',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                marginBottom: 10,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#C62828' }}>
                {isHindi ? 'अक्षांश' : 'Lat'}: {mapTempLat}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#C62828' }}>
                {isHindi ? 'देशांतर' : 'Lon'}: {mapTempLon}
              </Text>
            </View>
            <AppButton
              title={isHindi ? 'चयनित स्थान की पुष्टि करें' : 'Confirm Selected Location'}
              onPress={confirmMapPicker}
            />
          </View>
        </View>
      </Modal>

    {/* Client Picker Modal */}
    <Modal
      visible={clientPickerVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setClientPickerVisible(false)}
    >
      <View style={styles.modalOverlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => setClientPickerVisible(false)}
        />
        <View style={[styles.pickerSheetContent, { paddingBottom: bottomInset + 10 }]}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>
                {isHindi ? 'क्लाइंट चुनें' : 'Select Client'}
              </Text>
              <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600', marginTop: 2 }}>
                {isHindi
                  ? `${availableClients.length} क्लाइंट पंजीकृत`
                  : `${availableClients.length} clients registered`}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setClientPickerVisible(false)}
            >
              <Ionicons name="close-outline" size={16} color="#C62828" />
            </TouchableOpacity>
          </View>

          <AppTextInput
            placeholder={isHindi ? 'क्लाइंट का नाम या कोड खोजें...' : 'Search client name or code...'}
            value={clientSearch}
            onChangeText={setClientSearch}
            iconLeft="search"
            containerStyle={{ marginBottom: 10 }}
          />

          {loadingClients ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator size="small" color="#C62828" />
            </View>
          ) : (
            <FlatList
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: bottomInset + 30 }}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              windowSize={5}
              removeClippedSubviews={Platform.OS === 'android'}
              data={filteredClients}
              keyExtractor={(item) => item.client_code}
              renderItem={({ item }) => {
                const isSelected = clientCode === item.client_code;
                return (
                  <TouchableOpacity
                    style={[styles.pickerItem, isSelected ? styles.pickerItemActive : null]}
                    onPress={() => {
                      setClientCode(item.client_code);
                      setClientName(item.client_name);
                      if (errors.clientCode) setErrors((prev) => ({ ...prev, clientCode: '' }));
                      setClientPickerVisible(false);
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickerItemText}>{item.client_name}</Text>
                      <Text style={styles.pickerItemSubtext}>
                        {isHindi ? 'कोड' : 'Code'}: {item.client_code}
                      </Text>
                    </View>
                    {isSelected ? <Ionicons name="checkmark" size={ms(16)} color="#C62828" /> : null}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={{ padding: 20, alignItems: 'center' }}>
                  <Text style={{ color: '#64748B', fontSize: 12 }}>
                    {isHindi ? 'कोई क्लाइंट नहीं मिला।' : 'No clients found.'}
                  </Text>
                </View>
              }
            />
          )}
        </View>
      </View>
    </Modal>

    {/* State Picker Modal */}
    <Modal
      visible={statePickerVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setStatePickerVisible(false)}
    >
      <View style={styles.modalOverlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => setStatePickerVisible(false)}
        />
        <View style={[styles.pickerSheetContent, { paddingBottom: bottomInset + 10 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {isHindi ? 'शाखा राज्य चुनें' : 'Select Branch State'}
            </Text>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setStatePickerVisible(false)}
            >
              <Ionicons name="close-outline" size={16} color="#C62828" />
            </TouchableOpacity>
          </View>

          <AppTextInput
            placeholder={isHindi ? 'राज्य खोजें...' : 'Search state...'}
            value={stateSearch}
            onChangeText={setStateSearch}
            iconLeft="search"
            containerStyle={{ marginBottom: 10 }}
          />

          {loadingStates ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator size="small" color="#C62828" />
            </View>
          ) : (
            <FlatList
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: bottomInset + 30 }}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              windowSize={5}
              removeClippedSubviews={Platform.OS === 'android'}
              data={filteredStates}
              keyExtractor={(item, idx) => `${item.sName}-${idx}`}
              renderItem={({ item }) => {
                const isSelected = stateName.toLowerCase() === item.sName.toLowerCase();
                return (
                  <TouchableOpacity
                    style={[styles.pickerItem, isSelected ? styles.pickerItemActive : null]}
                    onPress={() => {
                      if (stateName.toLowerCase() !== item.sName.toLowerCase()) {
                        setUnitCity('');
                        setAvailableCities([]);
                      }
                      setStateName(item.sName);
                      if (errors.stateName) setErrors((prev) => ({ ...prev, stateName: '' }));
                      setStatePickerVisible(false);
                      fetchCitiesForState(item.sName);
                    }}
                  >
                    <Text style={styles.pickerItemText}>{item.sName}</Text>
                    {isSelected ? <Ionicons name="checkmark" size={ms(16)} color="#C62828" /> : null}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={{ padding: 20, alignItems: 'center' }}>
                  <Text style={{ color: '#64748B', fontSize: 12 }}>
                    {isHindi ? 'कोई राज्य नहीं मिला।' : 'No states found.'}
                  </Text>
                </View>
              }
            />
          )}
        </View>
      </View>
    </Modal>

    {/* City Picker Modal (100% SQL-driven, filtered by selected state) */}
    <Modal
      visible={cityPickerVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setCityPickerVisible(false)}
    >
      <View style={styles.modalOverlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => setCityPickerVisible(false)}
        />
        <View style={[styles.pickerSheetContent, { paddingBottom: bottomInset + 10 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {isHindi ? `शहर चुनें (${stateName})` : `Select City (${stateName})`}
            </Text>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setCityPickerVisible(false)}
            >
              <Ionicons name="close-outline" size={16} color="#C62828" />
            </TouchableOpacity>
          </View>

          <AppTextInput
            placeholder={isHindi ? 'शहर खोजें...' : 'Search city...'}
            value={citySearch}
            onChangeText={setCitySearch}
            iconLeft="search"
            containerStyle={{ marginBottom: 10 }}
          />

          {loadingCities && availableCities.length === 0 ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator size="small" color="#C62828" />
            </View>
          ) : (
            <FlatList
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: bottomInset + 30 }}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              windowSize={5}
              removeClippedSubviews={Platform.OS === 'android'}
              data={filteredCities}
              keyExtractor={(item, idx) => `${item}-${idx}`}
              renderItem={({ item }) => {
                const isSelected = unitCity.toLowerCase() === item.toLowerCase();
                return (
                  <TouchableOpacity
                    style={[styles.pickerItem, isSelected ? styles.pickerItemActive : null]}
                    onPress={() => {
                      setUnitCity(item);
                      if (errors.unitCity) setErrors((prev) => ({ ...prev, unitCity: '' }));
                      setCityPickerVisible(false);
                    }}
                  >
                    <Text style={styles.pickerItemText}>{item}</Text>
                    {isSelected ? <Ionicons name="checkmark" size={ms(16)} color="#C62828" /> : null}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={{ padding: 20, alignItems: 'center', gap: 10 }}>
                  <Text style={{ color: '#64748B', fontSize: 12, textAlign: 'center' }}>
                    {citySearch.trim()
                      ? isHindi
                        ? `"${citySearch.trim()}" से कोई शहर नहीं मिला।`
                        : `No city matched "${citySearch.trim()}".`
                      : isHindi
                        ? `${stateName} के लिए कोई शहर नहीं मिला।`
                        : `No cities found for ${stateName}.`}
                  </Text>
                  {citySearch.trim() ? (
                    <TouchableOpacity
                      style={{
                        backgroundColor: '#C62828',
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 8,
                      }}
                      onPress={() => {
                        setUnitCity(citySearch.trim());
                        if (errors.unitCity) setErrors((prev) => ({ ...prev, unitCity: '' }));
                        setCityPickerVisible(false);
                      }}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                        {isHindi ? `"${citySearch.trim()}" उपयोग करें` : `Use "${citySearch.trim()}"`}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              }
            />
          )}
        </View>
      </View>
    </Modal>
    </AppScreenContainer>
  );
};
