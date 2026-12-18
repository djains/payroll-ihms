import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Image,
  ActivityIndicator,
} from 'react-native';
import { styles } from './TravelExpenseScreen.styles';
import {
  AppScreenContainer,
  AppHeader,
  AppButton,
  AppTextInput,
  AppIcon,
  CustomAlertModal,
} from '../../../components/common';
import { useNavigation } from '../../../navigation/navigationContext';
import { useAuthStore } from '../../../store/authStore';
import { showToast } from '../../../store/toastStore';
import { colors } from '../../../theme/colors';
import { supervisorApi, apiClient } from '../../../api';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useTranslation } from '../../../i18n';

type TravelMode = 'Bike' | 'Auto' | 'Bus' | 'Train';

interface TravelModeConfig {
  key: TravelMode;
  label: string;
  labelHi: string;
  icon: 'location' | 'car' | 'navigation' | 'document';
}

const MODES: TravelModeConfig[] = [
  { key: 'Bike', label: 'Bike', labelHi: 'बाइक', icon: 'navigation' },
  { key: 'Auto', label: 'Auto', labelHi: 'ऑटो', icon: 'car' },
  { key: 'Bus', label: 'Bus', labelHi: 'बस', icon: 'location' },
  { key: 'Train', label: 'Train', labelHi: 'ट्रेन', icon: 'document' },
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_NAMES_HI = [
  'जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
];
const WEEK_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEK_DAYS_HI = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];

interface PastClaim {
  id: string | number;
  date: string;
  origin: string;
  destination: string;
  mode: string;
  amount: number;
  status: string;
}

export const TravelExpenseScreen: React.FC = () => {
  const { currentUser } = useAuthStore();
  const { goBack } = useNavigation();
  const { isHindi } = useTranslation();

  // Active Navigation Tab
  const [activeTab, setActiveTab] = useState<'NEW_CLAIM' | 'HISTORY'>('NEW_CLAIM');

  // Today's formatted default date (YYYY-MM-DD)
  const today = useMemo(() => {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }, []);

  // Form State
  const [travelDate, setTravelDate] = useState<string>(today);
  const [selectedMode, setSelectedMode] = useState<TravelMode>('Bike');
  const [origin, setOrigin] = useState<string>('');
  const [destination, setDestination] = useState<string>('');
  const [distanceKm, setDistanceKm] = useState<string>('');
  const [ratePerKm, setRatePerKm] = useState<string>('3.50');
  const [fareAmount, setFareAmount] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('');

  // Photo receipt state
  const [receiptImage, setReceiptImage] = useState<{
    uri: string;
    name: string;
    type: string;
  } | null>(null);
  const [isPhotoPickerOpen, setIsPhotoPickerOpen] = useState(false);

  // Calendar Date Picker Modal State
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear());
  const [pickerMonth, setPickerMonth] = useState(() => new Date().getMonth());
  const [pickerDay, setPickerDay] = useState(() => new Date().getDate());

  // Submitting & History State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [pastClaims, setPastClaims] = useState<PastClaim[]>([]);

  // Organization & Context Info
  const brandColor = colors.primary; // app theme (crimson)
  const supervisorCode = currentUser?.username || currentUser?.empCode || '';
  const unitCode = currentUser?.branchOrUnit || '';

  // Live Unit Master Details fetched from SQL (pay_unit_master / master_unit)
  const [unitCity, setUnitCity] = useState<string>('');
  const [unitName, setUnitName] = useState<string>('');

  useEffect(() => {
    if (!unitCode) return;
    let isMounted = true;
    const fetchUnitFromSQL = async () => {
      try {
        const res = await apiClient.get<any>(`/api/masters/units/?search=${encodeURIComponent(unitCode)}`);
        if (res.success && res.data) {
          const raw = res.data;
          const list = Array.isArray(raw) ? raw : raw.results || [raw];
          const match = list.find((item: any) => String(item.unit_code || '').trim() === unitCode);
          if (match && isMounted) {
            if (match.unit_city) setUnitCity(match.unit_city.trim());
            if (match.unit_name) setUnitName(match.unit_name.trim());
            if (!destination) {
              setDestination(match.unit_name ? `${match.unit_name} (${unitCode})` : unitCode);
            }
          }
        }
      } catch {
        // silent fallback
      }
    };
    fetchUnitFromSQL();
    return () => {
      isMounted = false;
    };
  }, [unitCode]);

  // Auto-calculate Bike Fare when KM or Rate changes
  useEffect(() => {
    if (selectedMode === 'Bike') {
      const km = parseFloat(distanceKm);
      const rate = parseFloat(ratePerKm);
      if (!isNaN(km) && km > 0 && !isNaN(rate) && rate > 0) {
        setFareAmount(String(Math.round(km * rate)));
      }
    }
  }, [distanceKm, ratePerKm, selectedMode]);

  // Load Past Claims from Backend
  useEffect(() => {
    if (activeTab === 'HISTORY') {
      loadHistory();
    }
  }, [activeTab]);

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const now = new Date();
      const m = now.getMonth() + 1;
      const y = now.getFullYear();

      // Query live attendance conveyance bills endpoint
      const res = await apiClient.get<any>(
        `/api/attendance/conveyance-bills/?unit_code=${encodeURIComponent(unitCode)}&month=${m}&year=${y}`
      );
      if (res.success && res.data && Array.isArray(res.data.results) && res.data.results.length > 0) {
        const mapped: PastClaim[] = res.data.results.map((item: any) => ({
          id: item.id,
          date: item.uploaded_at ? item.uploaded_at.split('T')[0] : `${y}-${String(m).padStart(2, '0')}-01`,
          origin: 'Site Duty',
          destination: item.emp_name ? `${item.emp_name} (${item.emp_code})` : unitCode,
          mode: 'Employee Conveyance',
          amount: parseFloat(item.amount) || 0,
          status: item.status || 'Pending',
        }));
        setPastClaims(mapped);
      } else {
        // Check Travel Plans
        const tRes = await apiClient.get<any>('/api/transactions/travel-plans/');
        if (tRes.success && tRes.data) {
          const list = Array.isArray(tRes.data) ? tRes.data : tRes.data.results || [];
          if (list.length > 0) {
            const mapped: PastClaim[] = list.map((item: any) => ({
              id: item.id || item.expenses_id,
              date: item.from_date || today,
              origin: item.from_designation || 'Origin',
              destination: item.to_designation || 'Destination',
              mode: item.travel_mode || 'Local Travel',
              amount: parseFloat(item.adv_amount) || 0,
              status: item.expense_status || 'Submitted',
            }));
            setPastClaims(mapped);
            return;
          }
        }
        setPastClaims([]);
      }
    } catch {
      setPastClaims([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  // Camera Picker
  const handleOpenReceiptPicker = () => {
    setIsPhotoPickerOpen(true);
  };

  const openCameraPicker = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchCamera(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6, saveToPhotos: false },
        (response) => {
          if (response.assets && response.assets.length > 0) {
            const asset = response.assets[0];
            if (asset.uri) {
              setReceiptImage({
                uri: asset.uri,
                name: asset.fileName || `conveyance_${Date.now()}.jpg`,
                type: asset.type || 'image/jpeg',
              });
              showToast({
                type: 'success',
                title: isHindi ? 'रसीद कैप्चर की गई' : 'Receipt Captured',
                message: isHindi ? 'यात्रा व्यय प्रमाण फोटो संलग्न किया गया।' : 'Conveyance proof photo attached.',
              });
            }
          }
        }
      );
    }, 250);
  };

  const openGalleryPicker = () => {
    setIsPhotoPickerOpen(false);
    setTimeout(() => {
      launchImageLibrary(
        { mediaType: 'photo', maxWidth: 1024, maxHeight: 1024, quality: 0.6 },
        (response) => {
        if (response.assets && response.assets.length > 0) {
          const asset = response.assets[0];
          if (asset.uri) {
            setReceiptImage({
              uri: asset.uri,
              name: asset.fileName || `conveyance_${Date.now()}.jpg`,
              type: asset.type || 'image/jpeg',
            });
            showToast({
              type: 'success',
              title: isHindi ? 'रसीद चयनित' : 'Receipt Selected',
              message: isHindi ? 'गैलरी से बिल संलग्न किया गया।' : 'Bill attached from gallery.',
            });
          }
        }
      });
    }, 250);
  };

  // Calendar Day Click
  const handleSelectDay = (day: number) => {
    setPickerDay(day);
    const mm = String(pickerMonth + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    setTravelDate(`${pickerYear}-${mm}-${dd}`);
    setShowDatePicker(false);
  };

  // Calendar Matrix Generator
  const daysInMonth = useMemo(() => {
    return new Date(pickerYear, pickerMonth + 1, 0).getDate();
  }, [pickerYear, pickerMonth]);

  const firstDayOfMonth = useMemo(() => {
    return new Date(pickerYear, pickerMonth, 1).getDay();
  }, [pickerYear, pickerMonth]);

  // Form Submit
  const handleSubmitClaim = async () => {
    if (!origin.trim()) {
      showToast({
        type: 'warning',
        title: isHindi ? 'प्रारंभिक स्थान आवश्यक' : 'Origin Required',
        message: isHindi ? 'कृपया प्रारंभिक स्थान दर्ज करें।' : 'Please enter starting point/location.',
      });
      return;
    }
    if (!destination.trim()) {
      showToast({
        type: 'warning',
        title: isHindi ? 'गंतव्य आवश्यक' : 'Destination Required',
        message: isHindi ? 'कृपया गंतव्य यूनिट दर्ज करें।' : 'Please enter destination unit.',
      });
      return;
    }
    const amountVal = parseFloat(fareAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      showToast({
        type: 'warning',
        title: isHindi ? 'अमान्य राशि' : 'Invalid Amount',
        message: isHindi ? 'कृपया मान्य किराया/दावा राशि दर्ज करें।' : 'Please enter a valid fare/claim amount.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const travelPlanPayload = {
        travel_mode: selectedMode as any,
        from_designation: origin.trim(),
        to_designation: destination.trim(),
        from_date: travelDate,
        to_date: travelDate,
        adv_amount: String(amountVal),
        total_km: parseFloat(distanceKm) || 0,
        add_description: `${purpose} (${selectedMode} - ₹${amountVal})`,
      };

      const res = await supervisorApi.submitTravelPlan(travelPlanPayload);
      if (!res.success) {
        showToast({
          type: 'error',
          title: isHindi ? 'सबमिशन विफल' : 'Submission Failed',
          message:
            res.error ||
            (isHindi
              ? 'यात्रा व्यय दावा सबमिट नहीं हो सका। कृपया पुनः प्रयास करें।'
              : 'Could not submit travel claim. Please try again.'),
        });
        return;
      }

      // Also upload file receipt to conveyance-bills endpoint if photo was attached
      let receiptFailed = false;
      if (receiptImage) {
        try {
          const now = new Date(travelDate);
          const formData = new FormData();
          formData.append('emp_code', supervisorCode);
          formData.append('unit_code', unitCode);
          formData.append('month', String(now.getMonth() + 1));
          formData.append('year', String(now.getFullYear()));
          formData.append('amount', String(amountVal));
          formData.append('bill_file', {
            uri: receiptImage.uri,
            name: receiptImage.name,
            type: receiptImage.type,
          } as any);

          const upRes = await apiClient.upload('/api/attendance/conveyance-bills/upload/', formData);
          receiptFailed = !upRes.success;
        } catch {
          receiptFailed = true;
        }
      }

      if (receiptFailed) {
        // The claim itself is saved; tell the user the receipt photo did not reach the server.
        showToast({
          type: 'warning',
          title: isHindi ? 'रसीद अपलोड नहीं हुई' : 'Receipt Not Uploaded',
          message: isHindi
            ? 'दावा सहेजा गया, लेकिन रसीद की फोटो अपलोड नहीं हो सकी। कृपया रसीद अपने एडमिन को भेजें।'
            : 'Your claim was saved, but the receipt photo could not be uploaded. Please send the receipt to your admin.',
          duration: 5000,
        });
      } else {

      showToast({
        type: 'success',
        title: isHindi ? 'दावा सफलतापूर्वक सबमिट किया गया' : 'Claim Submitted Successfully',
        message: isHindi
          ? `₹${amountVal} का यात्रा व्यय दावा एडमिन और वित्त अनुमोदन के लिए भेजा गया।`
          : `Conveyance claim for ₹${amountVal} forwarded for Admin & Finance approval.`,
      });
      }

      // Reset and switch to history
      setOrigin('');
      setDistanceKm('');
      setFareAmount('');
      setReceiptImage(null);
      setActiveTab('HISTORY');
    } catch (err: any) {
      showToast({
        type: 'error',
        title: isHindi ? 'सबमिशन विफल' : 'Submission Failed',
        message: err?.message || (isHindi ? 'दावा दर्ज नहीं किया जा सका। नेटवर्क जांचें।' : 'Could not record claim. Check network.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusLabel = (status: string) => {
    if (!isHindi) return status;
    if (status.includes('Approved')) return 'स्वीकृत';
    if (status.includes('Rejected')) return 'अस्वीकृत';
    if (status.toLowerCase() === 'pending') return 'लंबित';
    if (status.toLowerCase() === 'submitted') return 'सबमिट किया गया';
    return status;
  };

  return (
    <AppScreenContainer
      scrollable
      contentContainerStyle={styles.container}
      header={<AppHeader title={isHindi ? 'यात्रा एवं वाहन व्यय' : 'Conveyance & Travel'} onBack={goBack} />}
    >
      {/* ── Tab Switcher ── */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          onPress={() => setActiveTab('NEW_CLAIM')}
          style={[styles.tabBtn, activeTab === 'NEW_CLAIM' && styles.tabBtnActive]}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, activeTab === 'NEW_CLAIM' && styles.tabTextActive]}>
            {isHindi ? 'नया यात्रा दावा' : 'New Travel Claim'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setActiveTab('HISTORY')}
          style={[styles.tabBtn, activeTab === 'HISTORY' && styles.tabBtnActive]}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, activeTab === 'HISTORY' && styles.tabTextActive]}>
            {isHindi ? 'पिछले दावे और इतिहास' : 'Past Claims & History'}
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'NEW_CLAIM' ? (
        <>
          {/* Form Card */}
          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <AppIcon name="calendar" size={18} color={brandColor} />
              <Text style={styles.cardTitle}>{isHindi ? 'यात्रा विवरण' : 'Journey Details'}</Text>
            </View>

            {/* Allocated Unit info pill from SQL */}
            <View style={styles.unitChipRow}>
              <AppIcon name="building" size={15} color="#64748B" />
              <Text style={styles.unitChipText} numberOfLines={1}>
                {unitName
                  ? `${unitName} (${unitCode})`
                  : (isHindi ? `यूनिट कोड: ${unitCode}` : `Unit Code: ${unitCode}`)}
              </Text>
              {unitCity ? <Text style={styles.unitChipCity}>{unitCity}</Text> : null}
            </View>

            {/* Travel Date Input (Opens Custom Calendar Modal) */}
            <TouchableOpacity activeOpacity={0.8} onPress={() => setShowDatePicker(true)}>
              <View pointerEvents="none">
                <AppTextInput
                  label={isHindi ? 'यात्रा तिथि *' : 'Travel Date *'}
                  value={travelDate}
                  onChangeText={() => {}}
                  iconLeft="calendar"
                  editable={false}
                  placeholder="YYYY-MM-DD"
                />
              </View>
            </TouchableOpacity>

            {/* Travel Mode Selector */}
            <Text style={styles.inputLabel}>
              {isHindi ? 'यात्रा का माध्यम' : 'Mode of Travel'} <Text style={styles.inputRequired}>*</Text>
            </Text>
            <View style={styles.modeGrid}>
              {MODES.map((m) => {
                const isSelected = selectedMode === m.key;
                return (
                  <TouchableOpacity
                    key={m.key}
                    onPress={() => setSelectedMode(m.key)}
                    style={[styles.modeCard, isSelected && styles.modeCardActive]}
                    activeOpacity={0.7}
                  >
                    <AppIcon
                      name={m.icon}
                      size={20}
                      color={isSelected ? '#4F46E5' : '#64748B'}
                    />
                    <Text style={[styles.modeLabel, isSelected && styles.modeLabelActive]}>
                      {isHindi ? m.labelHi : m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Origin & Destination */}
            <AppTextInput
              label={isHindi ? 'प्रारंभिक स्थान (कहाँ से) *' : 'Starting Location (From) *'}
              value={origin}
              onChangeText={setOrigin}
              iconLeft="location"
              placeholder={isHindi ? 'जैसे शाखा कार्यालय / घर' : 'e.g. Branch Office / Home'}
            />

            <AppTextInput
              label={isHindi ? 'गंतव्य साइट (कहाँ तक) *' : 'Destination Site (To) *'}
              value={destination}
              onChangeText={setDestination}
              iconLeft="location"
              placeholder={isHindi ? 'जैसे यूनिट 402 नेस्को टेक पार्क' : 'e.g. Unit 402 Nesco Tech Park'}
            />

            {/* Bike Distance + Rate per KM Auto Calculator */}
            {selectedMode === 'Bike' && (
              <>
                <View style={styles.bikeCalcRow}>
                  <View style={styles.bikeInputWrap}>
                    <AppTextInput
                      label={isHindi ? 'कुल किमी *' : 'Total KM *'}
                      value={distanceKm}
                      onChangeText={setDistanceKm}
                      keyboardType="numeric"
                      placeholder={isHindi ? 'जैसे 24' : 'e.g. 24'}
                      iconLeft="navigation"
                    />
                  </View>
                  <View style={styles.bikeInputWrap}>
                    <AppTextInput
                      label={isHindi ? 'दर / किमी (₹)' : 'Rate / KM (₹)'}
                      value={ratePerKm}
                      onChangeText={setRatePerKm}
                      keyboardType="numeric"
                      placeholder="3.50"
                      iconLeft="money"
                    />
                  </View>
                </View>

                <View style={styles.calcHintBox}>
                  <AppIcon name="check" size={14} color="#166534" />
                  <Text style={styles.calcHintText}>
                    {isHindi
                      ? `सूत्र: ${distanceKm || '0'} किमी × ₹${ratePerKm || '3.50'} = ₹${fareAmount || '0'}`
                      : `Formula: ${distanceKm || '0'} KM × ₹${ratePerKm || '3.50'} = ₹${fareAmount || '0'}`}
                  </Text>
                </View>
              </>
            )}

            {/* Fare Amount (Editable for Auto/Bus/Train, Auto-computed for Bike) */}
            <AppTextInput
              label={isHindi ? 'रुपये में दावा राशि (₹) *' : 'Claim Amount in Rupees (₹) *'}
              value={fareAmount}
              onChangeText={setFareAmount}
              keyboardType="numeric"
              iconLeft="money"
              placeholder={isHindi ? 'कुल व्यय राशि' : 'Total expense amount'}
            />

            {/* Purpose */}
            <AppTextInput
              label={isHindi ? 'उद्देश्य / टिप्पणी *' : 'Purpose / Remarks *'}
              value={purpose}
              onChangeText={setPurpose}
              iconLeft="document"
              placeholder={isHindi ? 'जैसे रात्रि औचक ऑडिट और गार्ड मस्टर सत्यापन' : 'e.g. Surprise night audit & guard muster verification'}
            />

            {/* Receipt Proof Photo Capture */}
            <Text style={styles.inputLabel}>{isHindi ? 'ईंधन बिल / यात्रा टिकट फोटो' : 'Fuel Bill / Travel Ticket Photo'}</Text>
            <TouchableOpacity
              onPress={handleOpenReceiptPicker}
              style={[styles.receiptUploadBox, receiptImage ? styles.receiptAttachedBox : null]}
              activeOpacity={0.75}
            >
              {receiptImage ? (
                <>
                  <View style={styles.receiptThumbWrap}>
                    <Image source={{ uri: receiptImage.uri }} style={styles.receiptThumb} />
                  </View>
                  <Text style={styles.receiptTextTitle}>{isHindi ? 'रसीद संलग्न ✓' : 'Receipt Attached ✓'}</Text>
                  <Text style={styles.receiptTextSub} numberOfLines={1}>{receiptImage.name}</Text>
                  <View style={styles.receiptActionRow}>
                    <View style={styles.receiptActionBtn}>
                      <Text style={styles.receiptActionText}>{isHindi ? 'फोटो दोबारा लें' : 'Retake Photo'}</Text>
                    </View>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        setReceiptImage(null);
                      }}
                      style={[styles.receiptActionBtn, { backgroundColor: '#FEE2E2' }]}
                    >
                      <Text style={[styles.receiptActionText, { color: '#B91C1C' }]}>{isHindi ? 'हटाएं' : 'Remove'}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <AppIcon name="camera" size={26} color={brandColor} />
                  <Text style={styles.receiptTextTitle}>
                    {isHindi ? 'रसीद / टिकट की फोटो लेने के लिए टैप करें' : 'Tap to Photograph Receipt / Ticket'}
                  </Text>
                  <Text style={styles.receiptTextSub}>
                    {isHindi
                      ? 'ईंधन बिल, टोल वाउचर या यात्रा टिकट की फोटो लें'
                      : 'Capture fuel bill, toll voucher, or travel ticket'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {/* Total Highlight */}
            {fareAmount ? (
              <View style={styles.totalBanner}>
                <Text style={styles.totalBannerLabel}>{isHindi ? 'कुल यात्रा व्यय दावा' : 'Total Conveyance Claim'}</Text>
                <Text style={styles.totalBannerValue}>₹{fareAmount}</Text>
              </View>
            ) : null}

            {/* Submit Button */}
            <View style={styles.submitBtnWrap}>
              <AppButton
                title={
                  isSubmitting
                    ? (isHindi ? 'दावा सबमिट हो रहा है...' : 'Submitting Claim...')
                    : (isHindi ? 'यात्रा व्यय दावा सबमिट करें' : 'Submit Conveyance Claim')
                }
                onPress={handleSubmitClaim}
                iconLeft="check"
                loading={isSubmitting}
                customColor={brandColor}
              />
            </View>
          </View>
        </>
      ) : (
        /* ── Past Claims History Tab ── */
        <View>
          {historyLoading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="small" color={brandColor} />
              <Text style={styles.emptyStateSub}>
                {isHindi ? 'आपके यात्रा दावे लोड हो रहे हैं...' : 'Loading your travel claims...'}
              </Text>
            </View>
          ) : pastClaims.length === 0 ? (
            <View style={[styles.card, styles.emptyState]}>
              <AppIcon name="document" size={36} color="#94A3B8" />
              <Text style={styles.emptyStateText}>{isHindi ? 'कोई दावा नहीं मिला' : 'No Claims Found'}</Text>
              <Text style={styles.emptyStateSub}>
                {isHindi ? 'आपने इस महीने कोई यात्रा दावा सबमिट नहीं किया है।' : "You haven't submitted any travel claims this month."}
              </Text>
            </View>
          ) : (
            pastClaims.map((claim) => (
              <View key={claim.id} style={styles.claimHistoryItem}>
                <View style={styles.claimItemHeader}>
                  <Text style={styles.claimDateText}>{claim.date}</Text>
                  <Text style={styles.claimAmountBadge}>₹{claim.amount}</Text>
                </View>

                <View style={styles.claimRouteRow}>
                  <AppIcon name="location" size={14} color="#64748B" />
                  <Text style={styles.claimRouteText} numberOfLines={1}>
                    {claim.origin} → {claim.destination}
                  </Text>
                </View>

                <View style={styles.claimMetaRow}>
                  <View style={styles.claimModeBadge}>
                    <Text style={styles.claimModeText}>{claim.mode}</Text>
                  </View>

                  <View
                    style={[
                      styles.statusBadge,
                      claim.status.includes('Approved')
                        ? styles.statusApproved
                        : claim.status.includes('Rejected')
                        ? styles.statusRejected
                        : styles.statusPending,
                    ]}
                  >
                    <Text
                      style={
                        claim.status.includes('Approved')
                          ? styles.statusApprovedText
                          : claim.status.includes('Rejected')
                          ? styles.statusRejectedText
                          : styles.statusPendingText
                      }
                    >
                      {getStatusLabel(claim.status)}
                    </Text>
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      )}

      {/* Date Picker Modal */}
      <Modal visible={showDatePicker} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>{isHindi ? 'यात्रा तिथि चुनें' : 'Select Travel Date'}</Text>
              <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                <AppIcon name="close" size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Month & Year Navigation */}
            <View style={styles.monthNavRow}>
              <TouchableOpacity
                onPress={() => {
                  if (pickerMonth === 0) {
                    setPickerMonth(11);
                    setPickerYear((y) => y - 1);
                  } else {
                    setPickerMonth((m) => m - 1);
                  }
                }}
                style={styles.monthNavBtn}
              >
                <AppIcon name="chevron-left" size={16} color="#0F172A" />
              </TouchableOpacity>
              <Text style={styles.monthNavText}>
                {(isHindi ? MONTH_NAMES_HI : MONTH_NAMES)[pickerMonth]} {pickerYear}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  if (pickerMonth === 11) {
                    setPickerMonth(0);
                    setPickerYear((y) => y + 1);
                  } else {
                    setPickerMonth((m) => m + 1);
                  }
                }}
                style={styles.monthNavBtn}
              >
                <AppIcon name="chevron-right" size={16} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {/* Weekday Row */}
            <View style={styles.weekDaysRow}>
              {(isHindi ? WEEK_DAYS_HI : WEEK_DAYS).map((wd) => (
                <Text key={wd} style={styles.weekDayText}>{wd}</Text>
              ))}
            </View>

            {/* Days Grid */}
            <View style={styles.calendarGrid}>
              {Array.from({ length: firstDayOfMonth }, (_, i) => (
                <View key={`empty-${i}`} style={styles.calendarDayCell} />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const dayNum = i + 1;
                const isSelected = dayNum === pickerDay;
                return (
                  <TouchableOpacity
                    key={`day-${dayNum}`}
                    style={styles.calendarDayCell}
                    onPress={() => handleSelectDay(dayNum)}
                  >
                    <View style={[styles.calendarDayInner, isSelected && styles.calendarDayInnerSelected]}>
                      <Text style={[styles.calendarDayText, isSelected && styles.calendarDayTextSelected]}>
                        {dayNum}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              onPress={() => setShowDatePicker(false)}
              style={styles.calendarCancelBtn}
            >
              <Text style={styles.calendarCancelText}>{isHindi ? 'रद्द करें' : 'Cancel'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Camera / Gallery Selection Modal */}
      <CustomAlertModal
        visible={isPhotoPickerOpen}
        type="choose"
        title={isHindi ? 'रसीद प्रमाण अपलोड करें' : 'Upload Receipt Proof'}
        message={isHindi ? 'पेट्रोल बिल, टोल पर्ची या टिकट की लाइव फोटो लें या गैलरी से चुनें।' : 'Take a live photo of your petrol bill, toll slip, or ticket, or pick from gallery.'}
        buttons={[
          {
            text: isHindi ? 'लाइव फोटो लें (कैमरा)' : 'Take Live Photo (Camera)',
            style: 'default',
            onPress: openCameraPicker,
          },
          {
            text: isHindi ? 'गैलरी से चुनें' : 'Choose from Gallery',
            style: 'default',
            onPress: openGalleryPicker,
          },
          {
            text: isHindi ? 'रद्द करें' : 'Cancel',
            style: 'cancel',
            onPress: () => setIsPhotoPickerOpen(false),
          },
        ]}
        onClose={() => setIsPhotoPickerOpen(false)}
      />
    </AppScreenContainer>
  );
};
