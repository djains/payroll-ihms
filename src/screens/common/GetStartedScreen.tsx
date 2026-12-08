import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  Animated,
  PanResponder,
  StatusBar,
  Platform,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { AppIcon } from '../../components/common';
import { ms } from '../../theme/responsive';
import { GET_STARTED_SVG } from './getStartedSvg';
import { styles } from './GetStartedScreen.styles';

const WebViewComponent: any = WebView;
const ngGlobalLogo = require('../../assests/ng_global_logo.png');

interface GetStartedScreenProps {
  onGetStarted: () => void;
}

const SLIDES = [
  {
    key: 'workforce',
    title: 'Smart Workforce & Leads',
    description: 'Attendance & team productivity in one tap.',
  },
  {
    key: 'tracking',
    title: 'Live Attendance & Tracking',
    description: 'Geofenced punch-in & live field routes.',
    items: [
      { label: 'Geofence Punch', icon: 'location' as const, bg: '#3B82F6' },
      { label: 'Live GPS Route', icon: 'compass' as const, bg: '#F59E0B' },
      { label: 'Shift Roster', icon: 'calendar' as const, bg: '#8B5CF6' },
      { label: 'Work Photos', icon: 'camera' as const, bg: '#10B981' },
    ],
  },
  {
    key: 'payroll',
    title: 'Payroll & HR Operations',
    description: 'Instant payslips, leaves & KYC verification.',
    items: [
      { label: 'Salary Slips', icon: 'cash' as const, bg: '#10B981' },
      { label: 'Leave Approval', icon: 'check-circle' as const, bg: '#F59E0B' },
      { label: 'KYC Documents', icon: 'id-card' as const, bg: '#EC4899' },
      { label: 'Offer Letters', icon: 'document' as const, bg: '#6366F1' },
    ],
  },
];

export const GetStartedScreen: React.FC<GetStartedScreenProps> = ({ onGetStarted }) => {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [activeSlide, setActiveSlide] = useState(0);

  const svgWidth = Math.min(width - 24, 370);
  const svgHeight = Math.min(height * 0.36, 285);

  const trackWidth = Math.min(width - ms(48), 360);
  const thumbSize = ms(48);
  const padding = ms(4);
  const maxSlide = trackWidth - thumbSize - padding * 2;

  const translateX = useRef(new Animated.Value(0)).current;
  const completedRef = useRef(false);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !completedRef.current,
      onMoveShouldSetPanResponder: () => !completedRef.current,
      onPanResponderMove: (_, gestureState) => {
        if (completedRef.current) return;
        const nextX = Math.max(0, Math.min(gestureState.dx, maxSlide));
        translateX.setValue(nextX);
      },
      onPanResponderRelease: (_, gestureState) => {
        if (completedRef.current) return;
        if (gestureState.dx >= maxSlide * 0.72) {
          completedRef.current = true;
          Animated.timing(translateX, {
            toValue: maxSlide,
            duration: 160,
            useNativeDriver: false,
          }).start(() => {
            onGetStarted();
          });
        } else {
          Animated.spring(translateX, {
            toValue: 0,
            friction: 6,
            tension: 60,
            useNativeDriver: false,
          }).start();
        }
      },
    })
  ).current;

  const textOpacity = translateX.interpolate({
    inputRange: [0, maxSlide * 0.55],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const fillWidth = translateX.interpolate({
    inputRange: [0, maxSlide],
    outputRange: [thumbSize + padding * 2, trackWidth],
    extrapolate: 'clamp',
  });

  const handleScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / width);
    setActiveSlide(idx);
  };

  const svgHtml = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    svg {
      width: 100%;
      height: 100%;
      max-width: 100%;
      max-height: 100%;
      display: block;
    }
  </style>
</head>
<body>${GET_STARTED_SVG}</body>
</html>`;

  const currentSlide = SLIDES[activeSlide] || SLIDES[0];

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 14),
          paddingBottom: Math.max(insets.bottom, 14) + 10,
        },
      ]}
    >
      <StatusBar
        barStyle="dark-content"
        {...(Platform.OS === 'android' ? ({ backgroundColor: '#F8FAFC' } as any) : {})}
      />

      {/* Brand Header */}
      <View style={styles.brandSection}>
        <View style={styles.logoBadge}>
          <Image source={ngGlobalLogo} style={styles.logoImg} resizeMode="contain" />
        </View>
        <Text style={styles.appTitle}>NG Global CRM</Text>
        <Text style={styles.appSubtitle}>Smart Workforce Management</Text>
      </View>

      {/* Swipeable 3-Slide Carousel */}
      <View style={styles.carouselWrap}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleScrollEnd}
        >
          {/* Slide 1: gemini-svg.svg */}
          <View style={[styles.slidePage, { width }]}>
            <View style={{ width: svgWidth, height: svgHeight }} pointerEvents="none">
              <WebViewComponent
                originWhitelist={['*']}
                source={{ html: svgHtml }}
                style={{ width: svgWidth, height: svgHeight, backgroundColor: 'transparent' }}
                scrollEnabled={false}
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
                bounces={false}
                androidLayerType="hardware"
              />
            </View>
          </View>

          {/* Slide 2 & 3: Colorful Circular Icon Cards Grid */}
          {SLIDES.slice(1).map((slide) => (
            <View key={slide.key} style={[styles.slidePage, { width }]}>
              <View style={styles.iconGrid}>
                {slide.items?.map((item) => (
                  <View key={item.label} style={styles.iconGridCard}>
                    <View style={[styles.iconCircle, { backgroundColor: item.bg }]}>
                      <AppIcon name={item.icon} size={22} color="#FFFFFF" />
                    </View>
                    <Text style={styles.iconCardLabel}>{item.label}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>

      {/* Working Pagination Dots */}
      <View style={styles.paginationDots}>
        {SLIDES.map((s, idx) => (
          <View
            key={s.key}
            style={idx === activeSlide ? styles.dotActive : styles.dotInactive}
          />
        ))}
      </View>

      {/* Slide Content */}
      <View style={styles.contentSection}>
        <Text style={styles.heading}>{currentSlide.title}</Text>
        <Text style={styles.description}>{currentSlide.description}</Text>
      </View>

      {/* Swipe to Get Started Slider */}
      <View style={styles.bottomSection}>
        <View style={[styles.swipeTrack, { width: trackWidth }]}>
          <Animated.View style={[styles.swipeFill, { width: fillWidth }]} />
          <Animated.Text style={[styles.swipeText, { opacity: textOpacity }]}>
            Swipe to Get Started  →
          </Animated.Text>
          <Animated.View
            style={[
              styles.swipeThumb,
              { transform: [{ translateX }] },
            ]}
            {...panResponder.panHandlers}
          >
            <AppIcon name="arrow-forward" size={22} color="#FFFFFF" />
          </Animated.View>
        </View>
      </View>
    </View>
  );
};
