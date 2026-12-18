import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Animated, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast, ToastType, ToastConfig } from '../../store/toastStore';
import { styles } from './AppToast.styles';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { ms } from '../../theme';
import { useLanguageStore } from '../../store/languageStore';
import { autoTranslateUiText } from '../../i18n/autoTranslate';

const getToastConfig = (type: ToastType) => {
  switch (type) {
    case 'success':
      return { color: '#16A34A', soft: '#DCFCE7', iconName: 'checkmark-circle', label: 'Success' };
    case 'error':
      return { color: '#DC2626', soft: '#FEE2E2', iconName: 'close-circle', label: 'Error' };
    case 'warning':
      return { color: '#E59B25', soft: '#FEF3C7', iconName: 'warning', label: 'Warning' };
    case 'info':
    default:
      return { color: '#C62828', soft: '#FCE8E8', iconName: 'information-circle', label: 'Info' };
  }
};

export const AppToast: React.FC = () => {
  const { activeToast, hideToast } = useToast();
  const language = useLanguageStore((s) => s.language);
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(-60)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const [displayedToast, setDisplayedToast] = useState<ToastConfig | null>(activeToast);

  // Extra top offset to safely clear camera punch-hole / notch on all phones
  const safeTop = Math.max(insets.top + ms(12), Platform.OS === 'android' ? ms(48) : ms(54));

  useEffect(() => {
    if (activeToast) {
      setDisplayedToast(activeToast);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          damping: 18,
          stiffness: 180,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: -60,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setDisplayedToast(null);
        }
      });
    }
  }, [activeToast, translateY, opacity]);

  if (!displayedToast) {
    return null;
  }

  const { color, soft, iconName, label } = getToastConfig(displayedToast.type);
  const rawTitle = displayedToast.title && displayedToast.message ? displayedToast.title : '';
  const rawText = displayedToast.message || displayedToast.title || '';
  const displayTitle = autoTranslateUiText(rawTitle || label, language);
  const displayText = autoTranslateUiText(rawText, language);
  const showText = displayText && displayText !== displayTitle;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          top: safeTop,
          transform: [{ translateY }],
          opacity,
        },
      ]}
      pointerEvents="box-none"
    >
      <TouchableOpacity activeOpacity={0.92} onPress={hideToast} style={[styles.toastCard, { borderColor: `${color}40` }]}>
        <View style={[styles.accentBar, { backgroundColor: color }]} />
        <View style={[styles.iconCircle, { backgroundColor: soft }]}>
          <Ionicons name={iconName} size={ms(20)} color={color} />
        </View>
        <View style={styles.textCol}>
          <Text style={[styles.toastTitle, { color }]} numberOfLines={1}>
            {displayTitle}
          </Text>
          {showText ? (
            <Text style={styles.toastText} numberOfLines={3}>
              {displayText}
            </Text>
          ) : null}
        </View>
        <View style={styles.closeBtn}>
          <Ionicons name="close" size={ms(14)} color="#9CA3AF" />
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};
