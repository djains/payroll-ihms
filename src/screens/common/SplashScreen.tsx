import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  Image,
  Animated,
  Easing,
  StatusBar,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './SplashScreen.styles';

const ngGlobalLogo = require('../../assests/ng_global_logo.png');

interface SplashScreenProps {
  onFinish?: () => void;
  minDuration?: number;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  minDuration = 2000,
}) => {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;
  const pulseRing = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  // Responsive sizing based on screen dimensions
  const baseDim = Math.min(width, height);
  const outerSize = Math.min(Math.max(baseDim * 0.48, 168), 220);
  const innerSize = outerSize * 0.78;
  const logoSize = innerSize * 0.78;
  const progressWidthPx = Math.min(width * 0.58, 240);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        tension: 45,
        useNativeDriver: true,
      }),
    ]).start();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseRing, {
          toValue: 1.025,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseRing, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    Animated.timing(progressAnim, {
      toValue: 1,
      duration: minDuration,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();

    const finishTimer = setTimeout(() => {
      if (onFinish) {
        onFinish();
      }
    }, minDuration);

    return () => {
      clearTimeout(finishTimer);
      pulseLoop.stop();
    };
  }, [fadeAnim, scaleAnim, pulseRing, progressAnim, minDuration, onFinish]);

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['10%', '100%'],
  });

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 20),
          paddingBottom: Math.max(insets.bottom, 20) + 12,
        },
      ]}
    >
      <StatusBar
        barStyle="dark-content"
        {...(Platform.OS === 'android' ? ({ backgroundColor: '#F7F8FA' } as any) : {})}
      />

      {/* Subtle diagonal geometric stripes */}
      <View style={styles.stripe1} pointerEvents="none" />
      <View style={styles.stripe2} pointerEvents="none" />
      <View style={styles.stripe3} pointerEvents="none" />
      <View style={styles.stripe4} pointerEvents="none" />
      <View style={styles.stripe5} pointerEvents="none" />

      <View style={styles.topSpacer} />

      <Animated.View
        style={[
          styles.centerContent,
          {
            opacity: fadeAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        {/* Neumorphic Circular Logo Badge */}
        <Animated.View
          style={[
            styles.logoRingOuter,
            {
              width: outerSize,
              height: outerSize,
              borderRadius: outerSize / 2,
              transform: [{ scale: pulseRing }],
            },
          ]}
        >
          <View
            style={[
              styles.logoCircleInner,
              {
                width: innerSize,
                height: innerSize,
                borderRadius: innerSize / 2,
              },
            ]}
          >
            <Image
              source={ngGlobalLogo}
              style={{ width: logoSize, height: logoSize }}
              resizeMode="contain"
            />
          </View>
        </Animated.View>

        <Text style={styles.appTitle}>NG Global CRM</Text>
        <Text style={styles.appSubtitle}>Smart Workforce Management</Text>

        {/* Animated Loading Bar */}
        <View style={[styles.progressTrack, { width: progressWidthPx }]}>
          <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
        </View>
      </Animated.View>

      <View style={styles.footerWrap}>
        <Text style={styles.footerText}>Powered by NG Global</Text>
      </View>
    </View>
  );
};
