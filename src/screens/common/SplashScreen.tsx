import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, Easing, StatusBar, Platform } from 'react-native';
import { styles } from './SplashScreen.styles';
import { useTranslation } from '../../i18n';

interface SplashScreenProps {
  onFinish?: () => void;
  minDuration?: number;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  minDuration = 650,
}) => {
  const { isHindi } = useTranslation();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  // Pure CSS-style kinetic animations
  const orbitOuter = useRef(new Animated.Value(0)).current;
  const orbitInner = useRef(new Animated.Value(0)).current;
  const pulseCore = useRef(new Animated.Value(0)).current;
  const bar1 = useRef(new Animated.Value(0.35)).current;
  const bar2 = useRef(new Animated.Value(0.35)).current;
  const bar3 = useRef(new Animated.Value(0.35)).current;
  const bar4 = useRef(new Animated.Value(0.35)).current;

  const [statusPhase, setStatusPhase] = useState<'init' | 'verify'>('init');

  useEffect(() => {
    // Entrance animation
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

    // Continuous outer ring rotation
    const outerLoop = Animated.loop(
      Animated.timing(orbitOuter, {
        toValue: 1,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    outerLoop.start();

    // Continuous inner ring counter-rotation
    const innerLoop = Animated.loop(
      Animated.timing(orbitInner, {
        toValue: 1,
        duration: 1600,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    innerLoop.start();

    // Breathing core pulse
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseCore, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseCore, {
          toValue: 0,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    // Staggered kinetic wave bars
    const createBarLoop = (anim: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: 1,
            duration: 320,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0.35,
            duration: 320,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );

    const b1 = createBarLoop(bar1, 0);
    const b2 = createBarLoop(bar2, 110);
    const b3 = createBarLoop(bar3, 220);
    const b4 = createBarLoop(bar4, 330);
    b1.start();
    b2.start();
    b3.start();
    b4.start();

    // Progress bar fill
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: minDuration,
      useNativeDriver: false,
    }).start();

    const t1 = setTimeout(() => {
      setStatusPhase('verify');
    }, minDuration * 0.45);

    const t2 = setTimeout(() => {
      if (onFinish) {
        onFinish();
      }
    }, minDuration + 50);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      outerLoop.stop();
      innerLoop.stop();
      pulseLoop.stop();
      b1.stop();
      b2.stop();
      b3.stop();
      b4.stop();
    };
  }, [
    fadeAnim,
    scaleAnim,
    progressAnim,
    orbitOuter,
    orbitInner,
    pulseCore,
    bar1,
    bar2,
    bar3,
    bar4,
    minDuration,
    onFinish,
  ]);

  const outerRotate = orbitOuter.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const innerRotate = orbitInner.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  const coreScale = pulseCore.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1.12],
  });

  const coreGlowOpacity = pulseCore.interpolate({
    inputRange: [0, 1],
    outputRange: [0.25, 0.65],
  });

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="dark-content"
        {...(Platform.OS === 'android' ? ({ backgroundColor: '#FAF8F2' } as any) : {})}
      />

      <View style={styles.topSpacer} />

      {/* Pure CSS-Style Animated Geometric Centerpiece */}
      <Animated.View
        style={[
          styles.content,
          {
            opacity: fadeAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <View style={styles.orbitalStage}>
          {/* Outer Rotating Ring */}
          <Animated.View
            style={[
              styles.outerRing,
              { transform: [{ rotate: outerRotate }] },
            ]}
          >
            <View style={styles.orbitDotTop} />
            <View style={styles.orbitDotBottom} />
          </Animated.View>

          {/* Inner Counter-Rotating Ring */}
          <Animated.View
            style={[
              styles.innerRing,
              { transform: [{ rotate: innerRotate }] },
            ]}
          />

          {/* Pulsing Glow Halo */}
          <Animated.View
            style={[
              styles.pulseHalo,
              {
                opacity: coreGlowOpacity,
                transform: [{ scale: coreScale }],
              },
            ]}
          />

          {/* Center Kinetic Wave Bars */}
          <View style={styles.coreBox}>
            <View style={styles.waveRow}>
              <Animated.View style={[styles.waveBar, { transform: [{ scaleY: bar1 }] }]} />
              <Animated.View style={[styles.waveBar, { transform: [{ scaleY: bar2 }] }]} />
              <Animated.View style={[styles.waveBar, { transform: [{ scaleY: bar3 }] }]} />
              <Animated.View style={[styles.waveBar, { transform: [{ scaleY: bar4 }] }]} />
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Bottom Loading Indicator */}
      <View style={styles.footer}>
        <View style={styles.progressBarTrack}>
          <Animated.View style={[styles.progressBarFill, { width: progressWidth }]} />
        </View>

        <Text style={styles.statusMessage}>
          {statusPhase === 'verify'
            ? (isHindi ? 'क्रेडेंशियल सत्यापित हो रहे हैं...' : 'Verifying credentials...')
            : (isHindi ? 'वर्कस्पेस शुरू हो रहा है...' : 'Initializing workspace...')}
        </Text>
        <Text style={styles.versionText}>
          {isHindi ? 'v2.0 • सुरक्षित वर्कस्पेस' : 'v2.0 • Secured Workspace'}
        </Text>
      </View>
    </View>
  );
};
