import React, { useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TouchableWithoutFeedback,
} from 'react-native';
import { AppIcon } from './AppIcon';
import { showToast } from '../../store/toastStore';
import { useLanguageStore } from '../../store/languageStore';
import { autoTranslateUiText } from '../../i18n/autoTranslate';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { ms } from '../../theme/responsive';
import { brand, HEADING_FONT } from '../../theme/brand';

const CRIMSON = brand.crimson;
const SOFT_PINK = brand.softPink;
const TEXT_DARK = brand.textDark;

export interface CustomAlertButton {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
  icon?: string;
}

export interface CustomAlertModalProps {
  visible: boolean;
  title: string;
  message?: string;
  type?: 'info' | 'warning' | 'success' | 'danger' | 'choose';
  buttons?: CustomAlertButton[];
  onClose?: () => void;
  children?: React.ReactNode;
  verticalButtons?: boolean;
  /** Optional Ionicons name for the header icon (defaults by type) */
  icon?: string;
}

export const CustomAlertModal: React.FC<CustomAlertModalProps> = ({
  visible,
  title,
  message,
  type = 'info',
  buttons = [{ text: 'OK' }],
  onClose,
  children,
  verticalButtons,
  icon,
}) => {
  // If the modal has custom interactive children, a camera/photo picker ('choose'),
  // or is a critical confirmation dialog (e.g. Logout, Delete with 2 buttons where user must confirm/cancel),
  // we render the confirmation Modal.
  // BUT for pure informational / success / warning / error alerts (1 single dismiss button like OK/Done),
  // user explicitly requested: "alert modal mat dikho sirf toast message dikaho".
  // So we trigger a toast and auto-dismiss without showing intrusive modal!
  
  const language = useLanguageStore((s) => s.language);
  const hasMultipleButtons = buttons && buttons.length > 1;
  const isActionDialog = type === 'choose' || !!children || hasMultipleButtons;
  const hasTriggeredToastRef = useRef<boolean>(false);

  useEffect(() => {
    if (visible && !isActionDialog) {
      if (!hasTriggeredToastRef.current) {
        hasTriggeredToastRef.current = true;
        const toastType =
          type === 'danger' ? 'error' : type === 'warning' ? 'warning' : type === 'success' ? 'success' : 'info';
        
        showToast({
          type: toastType,
          title: title || undefined,
          message: message || title || '',
          duration: 3500,
        });

        // Trigger the confirm/dismiss callback after firing toast
        const dismissBtn = buttons?.[0];
        if (dismissBtn?.onPress) {
          dismissBtn.onPress();
        } else if (onClose) {
          onClose();
        }
      }
    } else if (!visible) {
      hasTriggeredToastRef.current = false;
    }
  }, [visible, isActionDialog, type, title, message, buttons, onClose]);

  // If it's a simple notification alert (not action/interactive dialog), do not render the modal overlay at all!
  if (!isActionDialog) {
    return null;
  }

  const getIconConfig = () => {
    switch (type) {
      case 'success':
        return { name: 'checkmark', color: '#16A34A', halo: '#DCFCE7' };
      case 'warning':
        return { name: 'alert', color: '#E59B25', halo: '#FEF3C7' };
      case 'danger':
        return { name: 'alert-circle-outline', color: '#DC2626', halo: '#FEE2E2' };
      case 'choose':
        return { name: 'camera-outline', color: CRIMSON, halo: SOFT_PINK };
      default:
        return { name: 'information', color: CRIMSON, halo: SOFT_PINK };
    }
  };

  const iconCfg = getIconConfig();
  const headerIcon = icon || iconCfg.name;
  const isChoose = type === 'choose';
  const isVertical = verticalButtons || isChoose || buttons.length > 2;
  // In 'choose' mode, options render as list rows and the cancel button stays at the bottom
  const optionButtons = isChoose ? buttons.filter((b) => b.style !== 'cancel') : [];
  const footerButtons = isChoose ? buttons.filter((b) => b.style === 'cancel') : buttons;

  const pressButton = (btn: CustomAlertButton) => {
    if (btn.onPress) btn.onPress();
    if (onClose) onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback>
            <View style={styles.cardContainer}>
              {/* Decorative bubbles */}
              <View pointerEvents="none" style={styles.decorWrap}>
                <View style={[styles.decorBubble, { width: ms(120), height: ms(120), borderRadius: ms(60), top: -ms(56), right: -ms(40), backgroundColor: `${iconCfg.color}14` }]} />
                <View style={[styles.decorBubble, { width: ms(70), height: ms(70), borderRadius: ms(35), top: -ms(22), left: -ms(26), borderWidth: 1.5, borderColor: `${iconCfg.color}26` }]} />
                <View style={[styles.decorBubble, { width: ms(12), height: ms(12), borderRadius: ms(6), top: ms(18), left: ms(46), backgroundColor: `${iconCfg.color}30` }]} />
                <View style={[styles.decorBubble, { width: ms(8), height: ms(8), borderRadius: ms(4), top: ms(64), right: ms(34), backgroundColor: `${iconCfg.color}38` }]} />
              </View>

              <View style={[styles.iconHalo, { backgroundColor: iconCfg.halo }]}>
                <View style={[styles.iconCircle, { backgroundColor: iconCfg.color }]}>
                  <Ionicons name={headerIcon} size={ms(26)} color="#FFFFFF" />
                </View>
              </View>

              <Text style={styles.titleText}>{autoTranslateUiText(title, language)}</Text>
              {message ? <Text style={styles.messageText}>{autoTranslateUiText(message, language)}</Text> : null}

              {children}

              {optionButtons.length > 0 && (
                <View style={styles.optionList}>
                  {optionButtons.map((btn, idx) => {
                    const isDestructive = btn.style === 'destructive';
                    const tint = isDestructive ? '#DC2626' : CRIMSON;
                    return (
                      <TouchableOpacity
                        key={`opt-${idx}`}
                        style={[styles.optionRow, isDestructive && styles.optionRowDanger]}
                        activeOpacity={0.75}
                        onPress={() => pressButton(btn)}
                      >
                        <View style={[styles.optionIcon, { backgroundColor: isDestructive ? '#FEE2E2' : SOFT_PINK }]}>
                          <AppIcon name={btn.icon || 'check'} size={ms(18)} color={tint} />
                        </View>
                        <Text style={[styles.optionText, { color: isDestructive ? '#DC2626' : TEXT_DARK }]} numberOfLines={1}>
                          {autoTranslateUiText(btn.text, language)}
                        </Text>
                        <Ionicons name="chevron-forward" size={ms(16)} color="#9CA3AF" />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {footerButtons.length > 0 && (
                <View style={[styles.buttonRow, isVertical && styles.buttonColumn]}>
                  {footerButtons.map((btn, idx) => {
                    const isCancel = btn.style === 'cancel';
                    const isDestructive = btn.style === 'destructive';
                    return (
                      <TouchableOpacity
                        key={idx}
                        style={[
                          styles.btn,
                          isVertical && styles.btnFullWidth,
                          isCancel && styles.btnCancel,
                          isDestructive && styles.btnDestructive,
                          !isCancel && !isDestructive && styles.btnPrimary,
                        ]}
                        activeOpacity={0.8}
                        onPress={() => pressButton(btn)}
                      >
                        {btn.icon ? (
                          <AppIcon name={btn.icon} size={ms(17)} color={isCancel ? '#4B5563' : '#FFFFFF'} />
                        ) : null}
                        <Text
                          style={[
                            styles.btnText,
                            isCancel && styles.btnTextCancel,
                            !isCancel && styles.btnTextPrimary,
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.8}
                        >
                          {autoTranslateUiText(btn.text, language)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: ms(22),
  },
  cardContainer: {
    width: '100%',
    maxWidth: ms(360),
    backgroundColor: '#FFFFFF',
    borderRadius: ms(24),
    paddingHorizontal: ms(20),
    paddingTop: ms(24),
    paddingBottom: ms(18),
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.16)',
    overflow: 'hidden',
    shadowColor: '#7F1D1D',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 18,
  },
  decorWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  decorBubble: {
    position: 'absolute',
  },
  iconHalo: {
    width: ms(76),
    height: ms(76),
    borderRadius: ms(38),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ms(14),
  },
  iconCircle: {
    width: ms(54),
    height: ms(54),
    borderRadius: ms(27),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  titleText: {
    fontSize: ms(18),
    fontWeight: '800',
    fontFamily: HEADING_FONT,
    color: TEXT_DARK,
    textAlign: 'center',
    marginBottom: ms(6),
  },
  messageText: {
    fontSize: ms(13),
    fontWeight: '500',
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: ms(19),
    marginBottom: ms(16),
    paddingHorizontal: ms(6),
  },
  optionList: {
    width: '100%',
    gap: ms(8),
    marginBottom: ms(10),
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F2C6C6',
    borderRadius: ms(14),
    paddingHorizontal: ms(10),
    paddingVertical: ms(9),
  },
  optionRowDanger: {
    borderColor: '#FECACA',
  },
  optionIcon: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    flex: 1,
    fontSize: ms(14),
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ms(10),
    width: '100%',
    marginTop: ms(4),
  },
  buttonColumn: {
    flexDirection: 'column',
    width: '100%',
    gap: ms(10),
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: ms(8),
    minHeight: ms(48),
    paddingVertical: ms(12),
    paddingHorizontal: ms(14),
    borderRadius: ms(14),
  },
  btnFullWidth: {
    flex: 0,
    width: '100%',
  },
  btnPrimary: {
    backgroundColor: CRIMSON,
  },
  btnCancel: {
    backgroundColor: '#F6F7F9',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  btnDestructive: {
    backgroundColor: '#DC2626',
  },
  btnText: {
    fontSize: ms(14),
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  btnTextPrimary: {
    color: '#FFFFFF',
  },
  btnTextCancel: {
    color: '#4B5563',
  },
});
