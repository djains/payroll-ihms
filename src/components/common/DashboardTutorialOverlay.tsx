import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  Platform,
  LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useResponsive } from '../../theme/responsive';

export interface DashboardTutorialStep {
  id: string;
  targetRef?: React.RefObject<any>;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
  icon: string;
  accentColor?: string;
  padding?: number;
  borderRadius?: number;
}

interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DashboardTutorialOverlayProps {
  visible: boolean;
  steps: DashboardTutorialStep[];
  isHindi: boolean;
  onFinish: () => void;
  onSkipAll: () => void;
}

const BACKDROP_COLOR = 'rgba(15, 23, 42, 0.76)';

export const DashboardTutorialOverlay: React.FC<DashboardTutorialOverlayProps> = ({
  visible,
  steps,
  isHindi,
  onFinish,
  onSkipAll,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [cardHeight, setCardHeight] = useState(210);
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isSmallDevice, isTablet, isLandscape, ms: dynamicMs } = useResponsive();

  const currentStep = steps[stepIndex];

  const measureTarget = useCallback(() => {
    if (!visible || !currentStep?.targetRef?.current) {
      setRect(null);
      return;
    }
    const node = currentStep.targetRef.current;
    if (typeof node.measureInWindow !== 'function') {
      setRect(null);
      return;
    }
    node.measureInWindow((x: number, y: number, width: number, height: number) => {
      if (width > 0 && height > 0) {
        setRect({ x, y, width, height });
      } else {
        setRect(null);
      }
    });
  }, [visible, currentStep]);

  useEffect(() => {
    if (!visible) {
      setStepIndex(0);
      setRect(null);
      return;
    }
    const timer = setTimeout(measureTarget, 140);
    return () => clearTimeout(timer);
  }, [visible, stepIndex, measureTarget, winWidth, winHeight]);

  if (!visible || !currentStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const accent = currentStep.accentColor || '#C62828';
  const pad = currentStep.padding ?? dynamicMs(6);
  const spotRadius = currentStep.borderRadius ?? dynamicMs(14);

  const spotX = rect ? Math.max(0, rect.x - pad) : 0;
  const spotY = rect ? Math.max(0, rect.y - pad) : 0;
  const spotW = rect ? Math.min(winWidth - spotX, rect.width + pad * 2) : 0;
  const spotH = rect ? Math.min(winHeight - spotY, rect.height + pad * 2) : 0;

  const hasSpot = Boolean(rect && spotW > 0 && spotH > 0);
  const topSafe = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16) + dynamicMs(8);
  const bottomSafe = Math.max(insets.bottom, Platform.OS === 'android' ? 20 : 16) + dynamicMs(8);
  const gap = isLandscape ? dynamicMs(8) : dynamicMs(12);

  const spaceBelow = hasSpot ? winHeight - (spotY + spotH + gap) - bottomSafe : 0;
  const spaceAbove = hasSpot ? spotY - gap - topSafe : 0;
  const showCardBelow = hasSpot ? spaceBelow >= spaceAbove : false;

  const availableHeight = Math.max(180, winHeight - topSafe - bottomSafe);
  const sideSpace = showCardBelow ? spaceBelow : spaceAbove;
  const cardMaxHeight = hasSpot
    ? Math.min(availableHeight, Math.max(180, sideSpace))
    : availableHeight;

  const measuredH = Math.min(cardMaxHeight, Math.max(150, cardHeight));
  const cardTop = hasSpot
    ? showCardBelow
      ? Math.max(topSafe, Math.min(spotY + spotH + gap, winHeight - bottomSafe - measuredH))
      : undefined
    : undefined;

  const cardBottom = hasSpot
    ? !showCardBelow
      ? Math.max(bottomSafe, Math.min(winHeight - spotY + gap, winHeight - topSafe - measuredH))
      : undefined
    : undefined;

  const sideMargin = isSmallDevice ? 12 : dynamicMs(16);
  const cardMaxWidth = isTablet ? (isLandscape ? 480 : 460) : isLandscape ? 440 : undefined;

  const handleCardLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 0 && Math.abs(h - cardHeight) > 2) {
      setCardHeight(h);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onFinish}
    >
      <View style={styles.root} pointerEvents="box-none">
        {hasSpot ? (
          <>
            <View
              style={[
                styles.backdrop,
                { top: 0, left: 0, right: 0, height: spotY },
              ]}
            />
            <View
              style={[
                styles.backdrop,
                { top: spotY + spotH, left: 0, right: 0, bottom: 0 },
              ]}
            />
            <View
              style={[
                styles.backdrop,
                { top: spotY, left: 0, width: spotX, height: spotH },
              ]}
            />
            <View
              style={[
                styles.backdrop,
                {
                  top: spotY,
                  left: spotX + spotW,
                  right: 0,
                  height: spotH,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.highlightRing,
                {
                  top: spotY,
                  left: spotX,
                  width: spotW,
                  height: spotH,
                  borderRadius: spotRadius,
                  borderColor: '#FFFFFF',
                },
              ]}
            />
          </>
        ) : (
          <View style={[styles.backdrop, StyleSheet.absoluteFill]} />
        )}

        {/* Responsive Tooltip Card */}
        <View
          onLayout={handleCardLayout}
          style={[
            styles.cardWrap,
            {
              left: sideMargin,
              right: sideMargin,
              alignItems: 'center',
            },
            hasSpot
              ? showCardBelow
                ? { top: cardTop }
                : { bottom: cardBottom }
              : { top: Math.max(topSafe, (winHeight - measuredH) / 2) },
          ]}
        >
          <View
            style={[
              styles.card,
              {
                width: '100%',
                maxWidth: cardMaxWidth,
                maxHeight: cardMaxHeight,
                borderRadius: dynamicMs(18),
                padding: isSmallDevice ? 13 : dynamicMs(16),
              },
            ]}
          >
            {/* Header Row */}
            <View style={[styles.cardHeader, { gap: dynamicMs(10), marginBottom: dynamicMs(10) }]}>
              <View
                style={[
                  styles.iconBadge,
                  {
                    width: dynamicMs(38),
                    height: dynamicMs(38),
                    borderRadius: dynamicMs(12),
                    backgroundColor: `${accent}18`,
                  },
                ]}
              >
                <Ionicons name={currentStep.icon} size={dynamicMs(20)} color={accent} />
              </View>
              <View style={styles.titleCol}>
                <Text style={[styles.stepCounter, { fontSize: dynamicMs(10) }]}>
                  {isHindi
                    ? `चरण ${stepIndex + 1} / ${steps.length}`
                    : `STEP ${stepIndex + 1} OF ${steps.length}`}
                </Text>
                <Text style={[styles.cardTitle, { fontSize: isSmallDevice ? 14.5 : dynamicMs(15.5) }]}>
                  {isHindi ? currentStep.titleHi : currentStep.titleEn}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onSkipAll}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.skipBtn}
              >
                <Text style={[styles.skipText, { fontSize: dynamicMs(12) }]}>
                  {isHindi ? 'छोड़ें' : 'Skip'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Description (scrollable on very compact/landscape screens) */}
            <ScrollView
              style={{ flexShrink: 1, marginBottom: dynamicMs(12) }}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <Text
                style={[
                  styles.cardDesc,
                  {
                    fontSize: isSmallDevice ? 12.5 : dynamicMs(13.5),
                    lineHeight: isSmallDevice ? 18.5 : dynamicMs(20),
                  },
                ]}
              >
                {isHindi ? currentStep.descHi : currentStep.descEn}
              </Text>
            </ScrollView>

            {/* Progress Dots */}
            <View style={[styles.dotsRow, { gap: dynamicMs(5), marginBottom: dynamicMs(14) }]}>
              {steps.map((s, idx) => (
                <View
                  key={s.id}
                  style={[
                    styles.dot,
                    idx === stepIndex
                      ? { width: dynamicMs(18), backgroundColor: accent }
                      : styles.dotInactive,
                  ]}
                />
              ))}
            </View>

            {/* Action Buttons */}
            <View style={styles.actionsRow}>
              {!isFirst ? (
                <TouchableOpacity
                  onPress={() => setStepIndex((i) => Math.max(0, i - 1))}
                  style={[
                    styles.backBtn,
                    {
                      paddingHorizontal: dynamicMs(12),
                      paddingVertical: dynamicMs(9),
                      borderRadius: dynamicMs(10),
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  <Ionicons name="arrow-back" size={dynamicMs(16)} color="#475569" />
                  <Text style={[styles.backBtnText, { fontSize: dynamicMs(13) }]}>
                    {isHindi ? 'पीछे' : 'Back'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <View />
              )}

              <TouchableOpacity
                onPress={() => {
                  if (isLast) {
                    onFinish();
                  } else {
                    setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                  }
                }}
                style={[
                  styles.nextBtn,
                  {
                    backgroundColor: accent,
                    paddingHorizontal: dynamicMs(16),
                    paddingVertical: dynamicMs(10),
                    borderRadius: dynamicMs(10),
                  },
                ]}
                activeOpacity={0.85}
              >
                <Text style={[styles.nextBtnText, { fontSize: dynamicMs(13.5) }]}>
                  {isLast
                    ? isHindi
                      ? 'समझ गया, शुरू करें'
                      : 'Got It, Let’s Start'
                    : isHindi
                    ? 'आगे'
                    : 'Next'}
                </Text>
                <Ionicons
                  name={isLast ? 'checkmark-circle' : 'arrow-forward'}
                  size={dynamicMs(16)}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  backdrop: {
    position: 'absolute',
    backgroundColor: BACKDROP_COLOR,
  },
  highlightRing: {
    position: 'absolute',
    borderWidth: 2.5,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 6,
  },
  cardWrap: {
    position: 'absolute',
    zIndex: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
  },
  stepCounter: {
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  cardTitle: {
    fontWeight: '800',
    color: '#0F172A',
  },
  skipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  skipText: {
    fontWeight: '700',
    color: '#64748B',
  },
  cardDesc: {
    color: '#334155',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  dotInactive: {
    width: 6,
    backgroundColor: '#E2E8F0',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  backBtnText: {
    fontWeight: '700',
    color: '#475569',
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nextBtnText: {
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
