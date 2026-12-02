import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Easing,
  StatusBar,
  Platform,
  TextInput,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import { launchCamera } from 'react-native-image-picker';
import { AppIcon } from '../../components/common/AppIcon';
import { useAuthStore } from '../../store/authStore';
import { usePermissionStore } from '../../store/permissionStore';
import { showToast } from '../../store/toastStore';
import {
  enrollMultiAngleFace,
  getOrCreateDeviceId,
  transferDeviceLock,
  verifyEmergencyPin,
  resetDeviceAndFaceLock,
  bindCurrentDevice,
} from '../../utils/faceAndDeviceSecurity';
import { ms } from '../../theme/responsive';

type RegStep = 'DEVICE' | 'PERMISSIONS' | 'FACE';

interface FaceRegistrationScreenProps {
  initialStep?: RegStep;
}

export const FaceRegistrationScreen: React.FC<FaceRegistrationScreenProps> = ({
  initialStep = 'DEVICE',
}) => {
  const insets = useSafeAreaInsets();
  const {
    currentUser,
    pendingDeviceSwitch,
    pendingFaceEnroll,
    clearPendingDeviceSwitch,
    clearPendingFaceEnroll,
    logout,
  } = useAuthStore();

  const {
    status: permStatus,
    isBackgroundGranted,
    checkPermissions,
    requestPermissions,
    checkBackgroundPermission,
    requestBackgroundPermission,
  } = usePermissionStore();

  const cameraRef = useRef<any>(null);
  const device = useCameraDevice('front');
  const { hasPermission, requestPermission } = useCameraPermission();

  const [mainStep, setMainStep] = useState<RegStep>(initialStep);
  const [deviceIdStr, setDeviceIdStr] = useState<string>('Checking...');
  const [switchingDevice, setSwitchingDevice] = useState(false);
  const [showSosInput, setShowSosInput] = useState(false);
  const [sosPin, setSosPin] = useState('');
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const [faceSubStep, setFaceSubStep] = useState<'FRONT' | 'LEFT' | 'RIGHT'>('FRONT');
  const [frontShot, setFrontShot] = useState<{ imageUri: string; base64Photo: string } | null>(null);
  const [leftShot, setLeftShot] = useState<{ imageUri: string; base64Photo: string } | null>(null);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    getOrCreateDeviceId().then((id) => setDeviceIdStr(id)).catch(() => {});
    checkPermissions();
    checkBackgroundPermission();
  }, [checkPermissions, checkBackgroundPermission]);

  useEffect(() => {
    if (mainStep !== 'FACE') return;
    if (!hasPermission) {
      requestPermission().catch(() => {});
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [mainStep, hasPermission, requestPermission, pulseAnim]);

  const ringScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.045],
  });

  // ─── Step 1 Handlers (Device Check / Switch) ─────────────────────────
  const handleSignOutOtherDevice = async () => {
    if (!pendingDeviceSwitch || switchingDevice) return;
    setSwitchingDevice(true);
    setDeviceError(null);
    try {
      const ok = await transferDeviceLock(
        pendingDeviceSwitch.empCode,
        pendingDeviceSwitch.compCode
      );
      if (ok) {
        clearPendingDeviceSwitch();
        showToast({
          type: 'success',
          title: 'Device Registered ✓',
          message: 'Other device signed out. This phone is now active.',
          duration: 3000,
        });
      } else {
        setDeviceError('Could not switch automatically. Enter Admin SOS PIN below.');
        setShowSosInput(true);
      }
    } catch {
      setDeviceError('Network error. Enter Admin SOS PIN below.');
      setShowSosInput(true);
    } finally {
      setSwitchingDevice(false);
    }
  };

  const handleSosUnlock = async () => {
    if (!pendingDeviceSwitch || switchingDevice) return;
    if (!verifyEmergencyPin(sosPin, pendingDeviceSwitch.compCode)) {
      setDeviceError('Invalid or expired Admin SOS PIN.');
      return;
    }
    setSwitchingDevice(true);
    setDeviceError(null);
    try {
      await resetDeviceAndFaceLock(pendingDeviceSwitch.empCode, sosPin);
      await bindCurrentDevice(pendingDeviceSwitch.empCode, pendingDeviceSwitch.compCode);
      clearPendingDeviceSwitch();
      showToast({
        type: 'success',
        title: 'Device Registered ✓',
        message: 'Device lock updated via SOS PIN.',
        duration: 3000,
      });
    } catch {
      setDeviceError('SOS reset failed. Try again.');
    } finally {
      setSwitchingDevice(false);
    }
  };

  // ─── Step 3 Handlers (Face Registration) ─────────────────────────────
  const processCapturedShot = async (imageUri: string, base64Photo: string = '') => {
    if (faceSubStep === 'FRONT') {
      setFrontShot({ imageUri, base64Photo });
      setFaceSubStep('LEFT');
      setErrorMsg(null);
      showToast({
        type: 'info',
        title: 'Front View Captured (1/3)',
        message: 'Now turn slightly LEFT for Step 2.',
        duration: 3000,
      });
      return;
    }

    if (faceSubStep === 'LEFT') {
      setLeftShot({ imageUri, base64Photo });
      setFaceSubStep('RIGHT');
      setErrorMsg(null);
      showToast({
        type: 'info',
        title: 'Left Angle Captured (2/3)',
        message: 'Now turn slightly RIGHT for Step 3.',
        duration: 3000,
      });
      return;
    }

    if (!frontShot || !leftShot) {
      setFaceSubStep('FRONT');
      return;
    }

    setProcessing(true);
    setErrorMsg(null);
    try {
      const empCode = currentUser?.empCode || currentUser?.username || '';
      const res = await enrollMultiAngleFace(
        empCode,
        [frontShot, leftShot, { imageUri, base64Photo }],
        currentUser?.companyId || undefined
      );

      if (res.status === 'REGISTERED' || res.status === 'MATCHED') {
        if (empCode) {
          await bindCurrentDevice(empCode, currentUser?.companyId || undefined);
        }
        showToast({
          type: 'success',
          title: 'Face Registered ✓',
          message: res.message,
          duration: 3500,
        });
        clearPendingFaceEnroll();
      } else {
        setErrorMsg(res.message || 'Face scan unclear. Please try again.');
      }
    } catch {
      setErrorMsg('Failed to register face. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  const handleScanCapture = async () => {
    if (!cameraRef.current || processing) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      const photo = await cameraRef.current.takePhoto({ flash: 'off' });
      const rawPath = photo?.path || '';
      if (!rawPath) {
        setErrorMsg('Could not capture photo. Please try again.');
        setProcessing(false);
        return;
      }
      const uri = rawPath.startsWith('file://') ? rawPath : `file://${rawPath}`;
      setProcessing(false);
      await processCapturedShot(uri, '');
    } catch (e: any) {
      setProcessing(false);
      setErrorMsg(e?.message || 'Camera capture failed. Try again.');
    }
  };

  const handleFallbackCamera = async () => {
    if (processing) return;
    try {
      const response = await launchCamera({
        mediaType: 'photo',
        cameraType: 'front',
        maxWidth: 1024,
        maxHeight: 1024,
        quality: 0.7,
        saveToPhotos: false,
        includeBase64: true,
      });
      if (response.didCancel || response.errorCode) return;
      const asset = response.assets?.[0];
      if (asset?.uri) {
        await processCapturedShot(asset.uri, asset.base64 || '');
      }
    } catch {}
  };

  const stepIndex = mainStep === 'DEVICE' ? 1 : mainStep === 'PERMISSIONS' ? 2 : 3;
  const totalSteps = pendingFaceEnroll ? 3 : 2;

  return (
    <View style={{ flex: 1, backgroundColor: '#FAF8F2' }}>
      <StatusBar
        barStyle="dark-content"
        {...(Platform.OS === 'android' ? ({ backgroundColor: '#FAF8F2' } as any) : {})}
      />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: ms(22),
          paddingTop: Math.max(insets.top + ms(12), ms(28)),
          paddingBottom: Math.max(insets.bottom + ms(20), ms(32)),
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Progress Header */}
        <View style={{ width: '100%', maxWidth: ms(400), alignItems: 'center' }}>
          <Text
            style={{
              fontSize: ms(11),
              fontWeight: '800',
              color: '#059669',
              letterSpacing: 1.2,
              marginBottom: ms(4),
            }}
          >
            STEP {stepIndex} OF {totalSteps}
          </Text>
          <Text
            style={{
              fontSize: ms(22),
              fontWeight: '800',
              color: '#0F172A',
              textAlign: 'center',
            }}
          >
            {mainStep === 'DEVICE'
              ? 'Device Registration'
              : mainStep === 'PERMISSIONS'
              ? 'App Permissions'
              : 'Face Registration'}
          </Text>

          {/* 3-Step Indicator Bar */}
          <View
            style={{
              flexDirection: 'row',
              width: '100%',
              marginTop: ms(14),
              gap: ms(6),
            }}
          >
            {(['DEVICE', 'PERMISSIONS', ...(pendingFaceEnroll ? ['FACE'] : [])] as RegStep[]).map(
              (s, idx) => {
                const active = s === mainStep;
                const done = idx + 1 < stepIndex;
                return (
                  <View
                    key={s}
                    style={{
                      flex: 1,
                      height: ms(5),
                      borderRadius: ms(3),
                      backgroundColor: done ? '#10B981' : active ? '#111827' : '#E2E8F0',
                    }}
                  />
                );
              }
            )}
          </View>
        </View>

        {/* STEP 1: DEVICE REGISTRATION */}
        {mainStep === 'DEVICE' ? (
          <View
            style={{
              width: '100%',
              maxWidth: ms(400),
              backgroundColor: '#FFFFFF',
              borderRadius: ms(22),
              padding: ms(22),
              borderWidth: 1,
              borderColor: '#E2E8F0',
              alignItems: 'center',
              marginVertical: ms(20),
            }}
          >
            <View
              style={{
                width: ms(64),
                height: ms(64),
                borderRadius: ms(20),
                backgroundColor: pendingDeviceSwitch ? '#FEF3C7' : '#ECFDF5',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: ms(14),
              }}
            >
              <AppIcon
                name={pendingDeviceSwitch ? 'lock' : 'check'}
                size={ms(30)}
                color={pendingDeviceSwitch ? '#D97706' : '#059669'}
              />
            </View>

            <Text
              style={{
                fontSize: ms(17),
                fontWeight: '800',
                color: '#0F172A',
                textAlign: 'center',
                marginBottom: ms(6),
              }}
            >
              {pendingDeviceSwitch
                ? 'Account Active on Another Device'
                : 'Phone Device Registered ✓'}
            </Text>

            <Text
              style={{
                fontSize: ms(12.5),
                color: '#475569',
                textAlign: 'center',
                lineHeight: ms(18),
                marginBottom: ms(14),
              }}
            >
              {pendingDeviceSwitch
                ? `ID (${pendingDeviceSwitch.empCode}) is bound to another phone. Sign out from the other device to register this phone.`
                : 'Your mobile hardware ID is verified and bound to your account.'}
            </Text>

            <View
              style={{
                width: '100%',
                backgroundColor: '#F8FAFC',
                borderRadius: ms(10),
                padding: ms(10),
                borderWidth: 1,
                borderColor: '#E2E8F0',
                marginBottom: ms(14),
              }}
            >
              <Text style={{ fontSize: ms(10.5), color: '#64748B', fontWeight: '700' }}>
                DEVICE UUID
              </Text>
              <Text
                style={{ fontSize: ms(12), color: '#0F172A', fontWeight: '700', marginTop: ms(2) }}
                numberOfLines={1}
                ellipsizeMode="middle"
              >
                {deviceIdStr}
              </Text>
            </View>

            {deviceError ? (
              <Text
                style={{
                  fontSize: ms(12),
                  color: '#DC2626',
                  textAlign: 'center',
                  marginBottom: ms(10),
                }}
              >
                {deviceError}
              </Text>
            ) : null}

            {pendingDeviceSwitch ? (
              <View style={{ width: '100%' }}>
                {showSosInput ? (
                  <>
                    <TextInput
                      value={sosPin}
                      onChangeText={setSosPin}
                      placeholder="Enter 6-digit Admin SOS PIN"
                      placeholderTextColor="#94A3B8"
                      keyboardType="number-pad"
                      maxLength={6}
                      style={{
                        borderWidth: 1,
                        borderColor: '#CBD5E1',
                        borderRadius: ms(12),
                        height: ms(46),
                        textAlign: 'center',
                        fontSize: ms(16),
                        fontWeight: '700',
                        letterSpacing: 4,
                        color: '#0F172A',
                        marginBottom: ms(10),
                      }}
                    />
                    <TouchableOpacity
                      onPress={handleSosUnlock}
                      disabled={switchingDevice}
                      style={{
                        backgroundColor: '#DC2626',
                        borderRadius: ms(12),
                        paddingVertical: ms(13),
                        alignItems: 'center',
                      }}
                    >
                      {switchingDevice ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: ms(14) }}>
                          Verify SOS PIN &amp; Register Device
                        </Text>
                      )}
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <TouchableOpacity
                      onPress={handleSignOutOtherDevice}
                      disabled={switchingDevice}
                      style={{
                        backgroundColor: '#111827',
                        borderRadius: ms(12),
                        paddingVertical: ms(13),
                        alignItems: 'center',
                        marginBottom: ms(8),
                      }}
                    >
                      {switchingDevice ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: ms(14) }}>
                          Sign Out From Other Device
                        </Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setShowSosInput(true)}
                      style={{
                        backgroundColor: '#FFFBEB',
                        borderWidth: 1,
                        borderColor: '#FDE68A',
                        borderRadius: ms(12),
                        paddingVertical: ms(11),
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ color: '#B45309', fontWeight: '700', fontSize: ms(12.5) }}>
                        Use Admin SOS PIN
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => setMainStep('PERMISSIONS')}
                activeOpacity={0.85}
                style={{
                  width: '100%',
                  backgroundColor: '#059669',
                  borderRadius: ms(14),
                  paddingVertical: ms(14),
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: ms(14.5) }}>
                  Next: Permissions →
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}

        {/* STEP 2: ALLOW ALL PERMISSIONS */}
        {mainStep === 'PERMISSIONS' ? (
          <View
            style={{
              width: '100%',
              maxWidth: ms(400),
              backgroundColor: '#FFFFFF',
              borderRadius: ms(22),
              padding: ms(22),
              borderWidth: 1,
              borderColor: '#E2E8F0',
              marginVertical: ms(20),
            }}
          >
            <Text
              style={{
                fontSize: ms(16),
                fontWeight: '800',
                color: '#0F172A',
                marginBottom: ms(6),
              }}
            >
              Allow Required Permissions
            </Text>
            <Text
              style={{
                fontSize: ms(12.5),
                color: '#64748B',
                marginBottom: ms(16),
                lineHeight: ms(18),
              }}
            >
              Location, Camera &amp; Notifications are required for attendance &amp; live shift tracking.
            </Text>

            {[
              { label: 'Location (GPS)', sub: 'For geofence attendance', granted: permStatus?.location ?? false, icon: 'location' },
              { label: 'Background GPS (Allow All the Time)', sub: 'Tracks duty route even when app is closed until Punch OUT', granted: isBackgroundGranted, icon: 'location' },
              { label: 'Camera (Selfie)', sub: 'For biometric face scan', granted: permStatus?.camera ?? false, icon: 'camera' },
              { label: 'Notifications', sub: 'For shift & duty alerts', granted: permStatus?.notifications ?? false, icon: 'bell' },
            ].map((p) => (
              <View
                key={p.label}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: ms(10),
                  paddingHorizontal: ms(12),
                  borderRadius: ms(12),
                  backgroundColor: p.granted ? '#ECFDF5' : '#F8FAFC',
                  borderWidth: 1,
                  borderColor: p.granted ? '#A7F3D0' : '#E2E8F0',
                  marginBottom: ms(9),
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(10), flex: 1, paddingRight: ms(8) }}>
                  <AppIcon
                    name={p.icon as any}
                    size={ms(18)}
                    color={p.granted ? '#059669' : '#475569'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: ms(13), fontWeight: '700', color: '#0F172A' }}>
                      {p.label}
                    </Text>
                    <Text style={{ fontSize: ms(10.5), color: '#64748B', marginTop: ms(1) }}>
                      {p.sub}
                    </Text>
                  </View>
                </View>
                <Text
                  style={{
                    fontSize: ms(11.5),
                    fontWeight: '800',
                    color: p.granted ? '#059669' : '#D97706',
                  }}
                >
                  {p.granted ? 'Allowed ✓' : 'Pending'}
                </Text>
              </View>
            ))}

            <TouchableOpacity
              onPress={async () => {
                await requestPermissions();
                if (!isBackgroundGranted) {
                  await requestBackgroundPermission();
                }
              }}
              activeOpacity={0.85}
              style={{
                width: '100%',
                backgroundColor: '#111827',
                borderRadius: ms(14),
                paddingVertical: ms(13),
                alignItems: 'center',
                marginTop: ms(6),
                marginBottom: ms(10),
              }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: ms(14) }}>
                Allow All Permissions
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                if (pendingFaceEnroll) {
                  setMainStep('FACE');
                } else {
                  clearPendingFaceEnroll();
                }
              }}
              activeOpacity={0.85}
              style={{
                width: '100%',
                backgroundColor: '#059669',
                borderRadius: ms(14),
                paddingVertical: ms(14),
                alignItems: 'center',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: ms(14.5) }}>
                {pendingFaceEnroll ? 'Next: Face Registration →' : 'Continue to Dashboard →'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* STEP 3: LIVE CIRCULAR FACE REGISTRATION */}
        {mainStep === 'FACE' ? (
          <View style={{ width: '100%', maxWidth: ms(400), alignItems: 'center', marginVertical: ms(12) }}>
            <Animated.View
              style={{
                width: '100%',
                height: ms(340),
                borderRadius: ms(18),
                borderWidth: 2.5,
                borderColor: '#10B981',
                padding: ms(4),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: ms(14),
                  overflow: 'hidden',
                  backgroundColor: '#0F172A',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {hasPermission && device ? (
                  <Camera
                    ref={cameraRef}
                    style={{ width: '100%', height: '100%' }}
                    device={device}
                    isActive={mainStep === 'FACE'}
                    photo={true}
                  />
                ) : (
                  <View style={{ alignItems: 'center', paddingHorizontal: ms(16) }}>
                    <AppIcon name="camera" size={ms(36)} color="#94A3B8" />
                    <Text
                      style={{
                        color: '#CBD5E1',
                        fontSize: ms(11.5),
                        textAlign: 'center',
                        marginTop: ms(8),
                      }}
                    >
                      {!hasPermission
                        ? 'Camera permission required.'
                        : 'Front camera unavailable.'}
                    </Text>
                  </View>
                )}
              </View>
            </Animated.View>

            <Text
              style={{
                fontSize: ms(13),
                color: '#334155',
                fontWeight: '700',
                textAlign: 'center',
                marginTop: ms(12),
                marginBottom: ms(12),
              }}
            >
              {faceSubStep === 'FRONT'
                ? '1/3: Look straight into the frame'
                : faceSubStep === 'LEFT'
                ? '2/3: Turn slightly LEFT (15°–30°)'
                : '3/3: Turn slightly RIGHT (15°–30°)'}
            </Text>

            {errorMsg ? (
              <Text
                style={{
                  fontSize: ms(12),
                  color: '#DC2626',
                  fontWeight: '600',
                  textAlign: 'center',
                  marginBottom: ms(10),
                }}
              >
                {errorMsg}
              </Text>
            ) : null}

            {hasPermission && device ? (
              <TouchableOpacity
                onPress={handleScanCapture}
                disabled={processing}
                activeOpacity={0.85}
                style={{
                  width: '100%',
                  backgroundColor: '#059669',
                  borderRadius: ms(14),
                  paddingVertical: ms(14),
                  alignItems: 'center',
                  marginBottom: ms(8),
                }}
              >
                {processing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: ms(14.5) }}>
                    {faceSubStep === 'FRONT'
                      ? 'Scan Front Face (1/3)'
                      : faceSubStep === 'LEFT'
                      ? 'Scan Left Angle (2/3)'
                      : 'Scan Right Angle & Finish (3/3)'}
                  </Text>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={handleFallbackCamera}
                disabled={processing}
                activeOpacity={0.85}
                style={{
                  width: '100%',
                  backgroundColor: '#111827',
                  borderRadius: ms(14),
                  paddingVertical: ms(14),
                  alignItems: 'center',
                  marginBottom: ms(8),
                }}
              >
                {processing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: ms(14.5) }}>
                    {faceSubStep === 'FRONT'
                  ? 'Capture Front Face (1/3)'
                  : faceSubStep === 'LEFT'
                  ? 'Capture Left Angle (2/3)'
                  : 'Capture Right Angle (3/3)'}
                  </Text>
                )}
              </TouchableOpacity>
            )}

            {faceSubStep !== 'FRONT' && !processing ? (
              <TouchableOpacity
                onPress={() => {
                  setFaceSubStep('FRONT');
                  setFrontShot(null);
                  setLeftShot(null);
                  setErrorMsg(null);
                }}
                style={{ paddingVertical: ms(6) }}
              >
                <Text style={{ color: '#2563EB', fontWeight: '700', fontSize: ms(12.5) }}>
                  ← Retake Front View
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Bottom Sign Out */}
        <TouchableOpacity
          onPress={logout}
          disabled={processing || switchingDevice}
          style={{ paddingVertical: ms(12), paddingHorizontal: ms(24), marginTop: ms(8) }}
          hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}
        >
          <Text style={{ color: '#64748B', fontWeight: '700', fontSize: ms(13) }}>
            Sign Out
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};
