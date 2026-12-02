import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
} from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import { AppIcon } from './AppIcon';
import { ms } from '../../theme/responsive';

export interface ScannedPhotoResult {
  uri: string;
  fileName: string;
  type: string;
}

interface FaceScannerModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  stepBadge?: string;
  wideView?: boolean;
  onClose: () => void;
  onCapture: (photo: ScannedPhotoResult) => void;
  onFallbackSystemCamera?: () => void;
}

export const FaceScannerModal: React.FC<FaceScannerModalProps> = ({
  visible,
  title = 'Biometric Face Scan',
  subtitle = 'Position your face inside the circle in good lighting.',
  stepBadge,
  wideView = false,
  onClose,
  onCapture,
  onFallbackSystemCamera,
}) => {
  const cameraRef = useRef<any>(null);
  const device = useCameraDevice('front');
  const { hasPermission, requestPermission } = useCameraPermission();
  const [capturing, setCapturing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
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
  }, [visible, hasPermission, requestPermission, pulseAnim]);

  const ringScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.045],
  });

  const handleTakePhoto = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setErrorMsg(null);
    try {
      const photo = await cameraRef.current.takePhoto({
        flash: 'off',
      });
      const rawPath = photo?.path || '';
      if (!rawPath) {
        setErrorMsg('Could not capture photo. Please try again.');
        setCapturing(false);
        return;
      }
      const uri = rawPath.startsWith('file://') ? rawPath : `file://${rawPath}`;
      onCapture({
        uri,
        fileName: `face_scan_${Date.now()}.jpg`,
        type: 'image/jpeg',
      });
    } catch (e: any) {
      setErrorMsg(e?.message || 'Camera capture failed. Try again.');
    } finally {
      setCapturing(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!capturing) onClose();
      }}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(15, 23, 42, 0.88)',
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: ms(20),
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: ms(390),
            backgroundColor: '#FFFFFF',
            borderRadius: ms(26),
            padding: ms(20),
            alignItems: 'center',
          }}
        >
          {/* Header */}
          <View
            style={{
              width: '100%',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: ms(10),
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: ms(8) }}>
              <View
                style={{
                  width: ms(30),
                  height: ms(30),
                  borderRadius: ms(10),
                  backgroundColor: '#ECFDF5',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name="fingerprint" size={ms(17)} color="#059669" />
              </View>
              <Text style={{ fontSize: ms(16), fontWeight: '800', color: '#0F172A' }}>
                {title}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (!capturing) onClose();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <AppIcon name="close" size={ms(20)} color="#64748B" />
            </TouchableOpacity>
          </View>

          {stepBadge ? (
            <View
              style={{
                backgroundColor: '#111827',
                paddingHorizontal: ms(12),
                paddingVertical: ms(4),
                borderRadius: ms(20),
                marginBottom: ms(12),
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: ms(11), fontWeight: '700' }}>
                {stepBadge}
              </Text>
            </View>
          ) : null}

          {/* Live Camera Scanner (wide rectangular for punch w/ board, circular for enrollment) */}
          <Animated.View
            style={{
              width: wideView ? '100%' : ms(236),
              height: wideView ? ms(360) : ms(236),
              borderRadius: wideView ? ms(18) : ms(118),
              borderWidth: wideView ? 2.5 : 3.5,
              borderColor: '#10B981',
              padding: ms(4),
              alignItems: 'center',
              justifyContent: 'center',
              marginVertical: ms(8),
              transform: wideView ? [] : [{ scale: ringScale }],
            }}
          >
            <View
              style={{
                width: '100%',
                height: '100%',
                borderRadius: wideView ? ms(14) : ms(114),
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
                  isActive={visible}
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
                      ? 'Camera permission required for live face scan.'
                      : 'Front camera unavailable on this device.'}
                  </Text>
                </View>
              )}
            </View>
          </Animated.View>

          <Text
            style={{
              fontSize: ms(12.5),
              color: '#475569',
              textAlign: 'center',
              lineHeight: ms(18),
              marginTop: ms(8),
              marginBottom: ms(14),
            }}
          >
            {subtitle}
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

          {/* Action Buttons */}
          {hasPermission && device ? (
            <TouchableOpacity
              onPress={handleTakePhoto}
              disabled={capturing}
              activeOpacity={0.85}
              style={{
                width: '100%',
                backgroundColor: '#059669',
                borderRadius: ms(14),
                paddingVertical: ms(14),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {capturing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: ms(14) }}>
                  Scan &amp; Capture Face
                </Text>
              )}
            </TouchableOpacity>
          ) : onFallbackSystemCamera ? (
            <TouchableOpacity
              onPress={() => {
                onClose();
                onFallbackSystemCamera();
              }}
              activeOpacity={0.85}
              style={{
                width: '100%',
                backgroundColor: '#111827',
                borderRadius: ms(14),
                paddingVertical: ms(14),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: ms(14) }}>
                Open System Camera
              </Text>
            </TouchableOpacity>
          ) : null}

          {Platform.OS === 'android' && !hasPermission ? (
            <TouchableOpacity
              onPress={() => requestPermission().catch(() => {})}
              style={{ marginTop: ms(10), paddingVertical: ms(6) }}
            >
              <Text style={{ color: '#2563EB', fontWeight: '700', fontSize: ms(12.5) }}>
                Grant Camera Permission
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};
