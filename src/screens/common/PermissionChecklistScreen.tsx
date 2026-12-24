import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  PermissionsAndroid,
  Platform,
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { AppIcon } from '../../components/common';
import { usePermissionStore } from '../../store/permissionStore';
import { showToast } from '../../store/toastStore';
import { useAuthStore } from '../../store/authStore';
import { openAppSettings } from '../../services/permission.service';
import { useResponsive } from '../../theme/responsive';
import { styles } from './PermissionChecklistScreen.styles';
import { useTranslation } from '../../i18n';

interface PermItem {
  key: 'location' | 'background' | 'camera' | 'notifications' | 'deviceLock';
  title: string;
  description: string;
  icon: string;
  granted: boolean;
}

export const PermissionChecklistScreen: React.FC = () => {
  const {
    status,
    isBackgroundGranted,
    isDeviceLocked,
    isDeviceLockSupported,
    checkPermissions,
    requestPermissions,
    requestBackgroundPermission,
    lockCurrentDevice,
  } = usePermissionStore();
  const { currentUser, logout } = useAuthStore();
  const isEmployeeUser = Boolean(
    currentUser &&
      currentUser.role !== 'SUPER_ADMIN' &&
      currentUser.role !== 'COMPANY_ADMIN'
  );
  const empCode = currentUser?.empCode || currentUser?.username || '';
  const compCode = currentUser?.companyId || (currentUser?.scope as any)?.comp_code || '';
  const { isHindi } = useTranslation();
  const { ms, maxContentWidth, isTablet } = useResponsive();
  const { height } = useWindowDimensions();
  const isCompact = height < 700;
  const [busy, setBusy] = useState(false);
  // iOS only reaches this screen for the employee device lock (permissions are asked when needed).
  const isIOS = Platform.OS === 'ios';

  const allItems: PermItem[] = [
    {
      key: 'location',
      title: isHindi ? 'लोकेशन एक्सेस' : 'Location Access',
      description: isHindi
        ? 'जियोफेंस उपस्थिति पंच-इन और पंच-आउट के लिए आवश्यक।'
        : 'Required for geofence attendance punch-in & punch-out.',
      icon: 'location-outline',
      granted: Boolean(status?.location),
    },
    {
      key: 'background',
      title: isHindi ? 'बैकग्राउंड लोकेशन' : 'Background Location',
      description: isHindi
        ? 'शिफ्ट ट्रैकिंग के लिए "हर समय अनुमति दें" (Allow all the time) चुनें।'
        : 'Select "Allow all the time" for background shift tracking.',
      icon: 'navigate-outline',
      granted: Boolean(isBackgroundGranted),
    },
    {
      key: 'camera',
      title: isHindi ? 'कैमरा एक्सेस' : 'Camera Access',
      description: isHindi
        ? 'लाइव सेल्फी उपस्थिति और दस्तावेज़ अपलोड के लिए आवश्यक।'
        : 'Required for live selfie attendance & document upload.',
      icon: 'camera-outline',
      granted: Boolean(status?.camera),
    },
    {
      key: 'notifications',
      title: isHindi ? 'पुश सूचनाएं' : 'Push Notifications',
      description: isHindi
        ? 'शिफ्ट रिमाइंडर और साइट-छोड़ने के अलर्ट के लिए आवश्यक।'
        : 'Required for shift reminders & site-leave alerts.',
      icon: 'notifications-outline',
      granted: Boolean(status?.notifications),
    },
    ...(isEmployeeUser && isDeviceLockSupported
      ? [
          {
            key: 'deviceLock' as const,
            title: isHindi ? 'डिवाइस लॉक' : 'Device Lock',
            description: isHindi
              ? 'इस मोबाइल डिवाइस को अपने खाते से लॉक करना अनिवार्य है।'
              : 'Compulsory: Lock this mobile device to your employee account.',
            icon: 'phone-portrait-outline',
            granted: Boolean(isDeviceLocked),
          },
        ]
      : []),
  ];

  // Device Lock temporarily bypassed; show all permission cards on both Android & iOS
  const items: PermItem[] = allItems.filter((i) => i.key !== 'deviceLock');

  const grantedCount = items.filter((i) => i.granted).length;

  const showMissingPermissionsToast = () => {
    const latest = usePermissionStore.getState();
    const missing: string[] = [];
    if (!latest.status?.location) missing.push(isHindi ? 'लोकेशन' : 'Location');
    if (!latest.isBackgroundGranted)
      missing.push(
        isHindi ? 'बैकग्राउंड लोकेशन (Always Allow)' : 'Background Location (Always Allow)'
      );
    if (!latest.status?.camera) missing.push(isHindi ? 'कैमरा' : 'Camera');
    if (!latest.status?.notifications) missing.push(isHindi ? 'नोटिफिकेशन' : 'Notifications');
    if (missing.length > 0) {
      showToast({
        type: 'warning',
        title: isHindi ? 'अनुमति अभी बाकी है' : 'Permissions Still Needed',
        message: isHindi
          ? `कृपया चालू करें: ${missing.join(', ')}`
          : `Please allow: ${missing.join(', ')}.`,
        duration: 4500,
      });
    }
  };

  const handleAllowSingle = async (key: PermItem['key']) => {
    if (busy) return;
    if (key === 'deviceLock') {
      if (!empCode) return;
      setBusy(true);
      try {
        await lockCurrentDevice(empCode, compCode);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (Platform.OS !== 'android') {
      setBusy(true);
      try {
        await requestPermissions();
        await checkPermissions();
        const latest = usePermissionStore.getState();
        const stillMissing =
          (key === 'location' && !latest.status?.location) ||
          (key === 'background' && !latest.isBackgroundGranted) ||
          (key === 'camera' && !latest.status?.camera) ||
          (key === 'notifications' && !latest.status?.notifications);
        if (stillMissing) {
          showToast({
            type: 'warning',
            title: isHindi ? 'अनुमति आवश्यक है' : 'Permission Required',
            message:
              key === 'background'
                ? isHindi
                  ? 'कृपया Settings → NG Global → Location में जाकर "Always" चुनें।'
                  : 'Please go to Settings → NG Global → Location and select "Always".'
                : isHindi
                  ? 'कृपया Settings → NG Global में जाकर यह अनुमति चालू करें।'
                  : 'Please open Settings → NG Global and enable this permission.',
            duration: 4000,
          });
        }
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      if (key === 'location') {
        const res = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);
        const anyNever =
          res[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] ===
            PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
          res[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] ===
            PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
        if (anyNever) await openAppSettings();
      } else if (key === 'background') {
        if (!status?.location) {
          await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
          );
        }
        const ok = await requestBackgroundPermission();
        if (!ok) {
          await openAppSettings();
        }
      } else if (key === 'camera') {
        const res = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA
        );
        if (res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
          await openAppSettings();
        }
      } else if (key === 'notifications') {
        if (typeof Platform.Version === 'number' && Platform.Version >= 33) {
          const res = await PermissionsAndroid.request(
            'android.permission.POST_NOTIFICATIONS' as any
          );
          if (res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
            await openAppSettings();
          }
        }
      }
      await checkPermissions(true);
      showMissingPermissionsToast();
    } catch {
      showMissingPermissionsToast();
    } finally {
      setBusy(false);
    }
  };

  const handleAllowAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await requestPermissions();
      const latest = usePermissionStore.getState();
      if (latest.status?.location && !latest.isBackgroundGranted) {
        const bgOk = await requestBackgroundPermission();
        if (!bgOk) {
          await openAppSettings();
        }
      }
      await checkPermissions(true);
      showMissingPermissionsToast();
    } catch {
      showMissingPermissionsToast();
    } finally {
      setBusy(false);
    }
  };

  const badgeSize = isCompact ? ms(42) : ms(50);
  const rowIconSize = isCompact ? ms(32) : ms(36);

  return (
    <SafeAreaView
      style={styles.container}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <StatusBar barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View
          style={[
            styles.inner,
            {
              paddingHorizontal: ms(16),
              paddingVertical: isCompact ? ms(10) : ms(16),
            },
            isTablet && { maxWidth: maxContentWidth },
          ]}
        >
        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.title, { fontSize: isCompact ? ms(18) : ms(20) }]}>
            {isHindi ? 'अनुमतियां आवश्यक हैं' : 'Permissions Required'}
          </Text>
          <Text
            style={[
              styles.subtitle,
              {
                fontSize: isCompact ? ms(11.5) : ms(12.5),
                lineHeight: isCompact ? ms(16) : ms(18),
                marginTop: ms(4),
                paddingHorizontal: ms(6),
              },
            ]}
            numberOfLines={2}
          >
            {isIOS
              ? isHindi
                ? 'जारी रखने के लिए इस फ़ोन को अपने कर्मचारी खाते से जोड़ें।'
                : 'Link this phone to your employee account to continue.'
              : isHindi
              ? 'ऐप एक्सेस अनलॉक करने के लिए नीचे दी गई सभी अनुमतियां दें।'
              : 'Allow all permissions below to unlock app access.'}
          </Text>
          <View
            style={[
              styles.progressPill,
              {
                marginTop: isCompact ? ms(6) : ms(8),
                paddingHorizontal: ms(12),
                paddingVertical: ms(4),
              },
            ]}
          >
            <Text style={[styles.progressText, { fontSize: ms(11.5) }]}>
              {isIOS
                ? isHindi
                  ? `${items.length} में से ${grantedCount} पूर्ण`
                  : `${grantedCount} of ${items.length} Completed`
                : isHindi
                ? `${items.length} में से ${grantedCount} अनुमतियां मिलीं`
                : `${grantedCount} of ${items.length} Permissions Granted`}
            </Text>
          </View>
        </View>

        {/* Checklist */}
        <View
          style={[
            styles.listCard,
            {
              padding: isCompact ? ms(8) : ms(10),
              gap: isCompact ? ms(7) : ms(9),
            },
          ]}
        >
          {items.map((item) => (
            <View
              key={item.key}
              style={[
                styles.row,
                item.granted && styles.rowGranted,
                {
                  paddingVertical: isCompact ? ms(8) : ms(10),
                  paddingHorizontal: ms(10),
                },
              ]}
            >
              <View
                style={[
                  styles.rowIconBox,
                  item.granted && styles.rowIconBoxGranted,
                  {
                    width: rowIconSize,
                    height: rowIconSize,
                    marginRight: ms(10),
                  },
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={isCompact ? ms(18) : ms(20)}
                  color={item.granted ? '#15803D' : '#C62828'}
                />
              </View>

              <View style={[styles.rowBody, { marginRight: ms(8) }]}>
                <Text
                  style={[styles.rowTitle, { fontSize: isCompact ? ms(13) : ms(13.5) }]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text
                  style={[
                    styles.rowDesc,
                    {
                      fontSize: isCompact ? ms(10.5) : ms(11.5),
                      lineHeight: isCompact ? ms(14) : ms(15),
                      marginTop: 1,
                    },
                  ]}
                  numberOfLines={2}
                >
                  {item.description}
                </Text>
              </View>

              {item.granted ? (
                <View
                  style={[
                    styles.statusBadgeGranted,
                    { paddingHorizontal: ms(8), paddingVertical: ms(5) },
                  ]}
                >
                  <Ionicons name="checkmark-circle" size={15} color="#15803D" />
                  <Text style={[styles.statusTextGranted, { fontSize: ms(11) }]}>
                    {item.key === 'deviceLock'
                      ? isHindi
                        ? 'लॉक्ड'
                        : 'Locked'
                      : isHindi
                      ? 'स्वीकृत'
                      : 'Allowed'}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={[
                    styles.allowSmallBtn,
                    { paddingHorizontal: ms(11), paddingVertical: ms(6) },
                  ]}
                  onPress={() => handleAllowSingle(item.key)}
                  disabled={busy}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.allowSmallText, { fontSize: ms(11.5) }]}>
                    {item.key === 'deviceLock'
                      ? isHindi
                        ? 'लॉक करें'
                        : 'Lock Device'
                      : isHindi
                      ? 'अनुमति दें'
                      : 'Allow'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>

        {/* Footer Actions */}
        <View style={[styles.footer, { gap: isCompact ? ms(7) : ms(9) }]}>
          {true && (
          <>
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              { paddingVertical: isCompact ? ms(11) : ms(13) },
            ]}
            onPress={handleAllowAll}
            disabled={busy}
            activeOpacity={0.85}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={[styles.primaryBtnText, { fontSize: ms(14.5) }]}>
                {isHindi ? 'सभी अनुमतियां दें' : 'Allow All Permissions'}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.secondaryBtn,
              { paddingVertical: isCompact ? ms(9) : ms(11) },
            ]}
            onPress={openAppSettings}
            disabled={busy}
            activeOpacity={0.8}
          >
            <Text style={[styles.secondaryBtnText, { fontSize: ms(13.5) }]}>
              {isHindi ? 'ऐप सेटिंग्स खोलें' : 'Open App Settings'}
            </Text>
          </TouchableOpacity>
          </>
          )}

          <TouchableOpacity
            style={[styles.logoutBtn, { paddingVertical: ms(4) }]}
            onPress={logout}
            disabled={busy}
            activeOpacity={0.7}
          >
            <Text style={[styles.logoutText, { fontSize: ms(12.5) }]}>
              {isHindi ? 'साइन आउट' : 'Sign Out'}
            </Text>
          </TouchableOpacity>
        </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};
