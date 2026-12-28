import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { ms } from '../../theme/responsive';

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
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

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
    const timer = setTimeout(measureTarget, 120);
    return () => clearTimeout(timer);
  }, [visible, stepIndex, measureTarget, winWidth, winHeight]);

  if (!visible || !currentStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const accent = currentStep.accentColor || '#C62828';
  const pad = currentStep.padding ?? ms(6);
  const spotRadius = currentStep.borderRadius ?? ms(14);

  const spotX = rect ? Math.max(0, rect.x - pad) : 0;
  const spotY = rect ? Math.max(0, rect.y - pad) : 0;
  const spotW = rect ? Math.min(winWidth - spotX, rect.width + pad * 2) : 0;
  const spotH = rect ? Math.min(winHeight - spotY, rect.height + pad * 2) : 0;

  const hasSpot = Boolean(rect && spotW > 0 && spotH > 0);
  const spotCenterY = hasSpot ? spotY + spotH / 2 : winHeight / 2;
  const showCardBelow = hasSpot ? spotCenterY < winHeight * 0.52 : false;

  const topSafe = Math.max(insets.top, Platform.OS === 'android' ? 24 : 16) + ms(10);
  const bottomSafe = Math.max(insets.bottom, Platform.OS === 'android' ? 20 : 16) + ms(10);

  const cardTop = hasSpot
    ? showCardBelow
      ? Math.min(spotY + spotH + ms(14), winHeight - bottomSafe - ms(220))
      : undefined
    : undefined;

  const cardBottom = hasSpot
    ? !showCardBelow
      ? Math.min(winHeight - spotY + ms(14), winHeight - topSafe - ms(220))
      : undefined
    : undefined;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onFinish}
    >
      <View style={styles.root} pointerEvents="box-none">
        {hasSpot ? (
          <>
            {/* Top dark backdrop */}
            <View
              style={[
                styles.backdrop,
                { top: 0, left: 0, right: 0, height: spotY },
              ]}
            />
            {/* Bottom dark backdrop */}
            <View
              style={[
                styles.backdrop,
                { top: spotY + spotH, left: 0, right: 0, bottom: 0 },
              ]}
            />
            {/* Left dark backdrop */}
            <View
              style={[
                styles.backdrop,
                { top: spotY, left: 0, width: spotX, height: spotH },
              ]}
            />
            {/* Right dark backdrop */}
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
            {/* Highlight ring around target */}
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

        {/* Tooltip Card */}
        <View
          style={[
            styles.cardWrap,
            hasSpot
              ? showCardBelow
                ? { top: cardTop }
                : { bottom: cardBottom }
              : { top: winHeight * 0.3 },
          ]}
        >
          <View style={styles.card}>
            {/* Header Row */}
            <View style={styles.cardHeader}>
              <View style={[styles.iconBadge, { backgroundColor: `${accent}18` }]}>
                <Ionicons name={currentStep.icon} size={ms(20)} color={accent} />
              </View>
              <View style={styles.titleCol}>
                <Text style={styles.stepCounter}>
                  {isHindi
                    ? `चरण ${stepIndex + 1} / ${steps.length}`
                    : `STEP ${stepIndex + 1} OF ${steps.length}`}
                </Text>
                <Text style={styles.cardTitle}>
                  {isHindi ? currentStep.titleHi : currentStep.titleEn}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onSkipAll}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.skipBtn}
              >
                <Text style={styles.skipText}>
                  {isHindi ? 'छोड़ें' : 'Skip'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Description */}
            <Text style={styles.cardDesc}>
              {isHindi ? currentStep.descHi : currentStep.descEn}
            </Text>

            {/* Progress Dots */}
            <View style={styles.dotsRow}>
              {steps.map((s, idx) => (
                <View
                  key={s.id}
                  style={[
                    styles.dot,
                    idx === stepIndex
                      ? [styles.dotActive, { backgroundColor: accent }]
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
                  style={styles.backBtn}
                  activeOpacity={0.75}
                >
                  <Ionicons name="arrow-back" size={ms(16)} color="#475569" />
                  <Text style={styles.backBtnText}>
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
                style={[styles.nextBtn, { backgroundColor: accent }]}
                activeOpacity={0.85}
              >
                <Text style={styles.nextBtnText}>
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
                  size={ms(16)}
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
    left: ms(16),
    right: ms(16),
    zIndex: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: ms(18),
    padding: ms(16),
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
    gap: ms(10),
    marginBottom: ms(10),
  },
  iconBadge: {
    width: ms(40),
    height: ms(40),
    borderRadius: ms(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
  },
  stepCounter: {
    fontSize: ms(10),
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.6,
    marginBottom: ms(2),
  },
  cardTitle: {
    fontSize: ms(15.5),
    fontWeight: '800',
    color: '#0F172A',
  },
  skipBtn: {
    paddingHorizontal: ms(10),
    paddingVertical: ms(5),
    borderRadius: ms(8),
    backgroundColor: '#F1F5F9',
  },
  skipText: {
    fontSize: ms(12),
    fontWeight: '700',
    color: '#64748B',
  },
  cardDesc: {
    fontSize: ms(13.5),
    lineHeight: ms(20),
    color: '#334155',
    marginBottom: ms(12),
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(5),
    marginBottom: ms(14),
  },
  dot: {
    height: ms(6),
    borderRadius: ms(3),
  },
  dotActive: {
    width: ms(18),
  },
  dotInactive: {
    width: ms(6),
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
    gap: ms(4),
    paddingHorizontal: ms(12),
    paddingVertical: ms(9),
    borderRadius: ms(10),
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  backBtnText: {
    fontSize: ms(13),
    fontWeight: '700',
    color: '#475569',
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(6),
    paddingHorizontal: ms(16),
    paddingVertical: ms(10),
    borderRadius: ms(10),
  },
  nextBtnText: {
    fontSize: ms(13.5),
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
