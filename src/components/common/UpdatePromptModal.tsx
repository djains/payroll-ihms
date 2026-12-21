import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ActivityIndicator,
} from 'react-native';
import { useUpdateStore } from '../../store/updateStore';
import {
  startInAppUpdate,
  completeInAppUpdate,
} from '../../services/inAppUpdate.service';
import { AppIcon } from './AppIcon';
import { styles } from './UpdatePromptModal.styles';

export const UpdatePromptModal: React.FC = () => {
  const {
    isModalVisible,
    updateInfo,
    isDownloading,
    isDownloaded,
    downloadPercent,
    hideModal,
  } = useUpdateStore();

  if (!isModalVisible && !isDownloaded && !isDownloading) {
    return null;
  }

  const currentVerName = updateInfo?.currentVersionName;
  const currentVerCode = updateInfo?.currentVersionCode;
  const newVerCode = updateInfo?.availableVersionCode;

  const installedLabel = currentVerName
    ? currentVerCode
      ? `v${currentVerName} (${currentVerCode})`
      : `v${currentVerName}`
    : currentVerCode
      ? `Code ${currentVerCode}`
      : '—';
  const playStoreLabel = newVerCode ? `Code ${newVerCode}` : 'Latest';

  const handleUpdatePress = async () => {
    if (isDownloaded) {
      await completeInAppUpdate();
    } else {
      await startInAppUpdate();
    }
  };

  return (
    <Modal
      visible={isModalVisible || isDownloaded}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={hideModal}
    >
      <TouchableWithoutFeedback onPress={isDownloaded ? undefined : hideModal}>
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback>
            <View style={styles.card}>
              {/* Play Store Rocket Badge */}
              <View style={styles.iconWrapper}>
                <AppIcon name={isDownloaded ? 'check' : 'arrowUp'} size={28} color="#C62828" />
              </View>

              {/* Title & Subtitle */}
              <Text style={styles.title}>
                {isDownloaded ? 'Update Ready to Install' : 'Update Available'}
              </Text>
              <Text style={styles.subtitle}>
                {isDownloaded
                  ? 'The update has been downloaded. Restart the app to finish installing.'
                  : 'A newer version of this app is available on Google Play Store. Please update to get the latest release.'}
              </Text>

              {/* Version Comparison Tag */}
              {(currentVerName || currentVerCode || newVerCode) && (
                <View style={styles.versionPillRow}>
                  <Text style={styles.versionPillText}>
                    Installed: <Text style={{ color: '#64748B' }}>{installedLabel}</Text>
                  </Text>
                  <AppIcon name="chevronRight" size={14} color="#94A3B8" />
                  <Text style={styles.versionPillText}>
                    Play Store: <Text style={styles.versionPillHighlight}>{playStoreLabel}</Text>
                  </Text>
                </View>
              )}

              {/* Downloading Progress Bar */}
              {isDownloading && !isDownloaded && (
                <View style={styles.progressContainer}>
                  <View style={styles.progressBarTrack}>
                    <View style={[styles.progressBarFill, { width: `${downloadPercent}%` }]} />
                  </View>
                  <Text style={styles.progressLabel}>
                    Downloading update from Play Store... {downloadPercent}%
                  </Text>
                </View>
              )}

              {/* Downloaded Ready Notice */}
              {isDownloaded && (
                <View style={styles.restartNoticeBox}>
                  <View style={styles.restartNoticeRow}>
                    <AppIcon name="check" size={14} color="#8E1B1B" />
                    <Text style={styles.restartNoticeText}>
                      Download Complete! Tap restart below.
                    </Text>
                  </View>
                </View>
              )}

              {/* Primary Action Button */}
              <TouchableOpacity
                style={[styles.btnPrimary, isDownloading && { opacity: 0.65 }]}
                onPress={handleUpdatePress}
                activeOpacity={0.8}
                disabled={isDownloading}
              >
                {isDownloading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <AppIcon name={isDownloaded ? 'refresh' : 'arrowUp'} size={18} color="#FFFFFF" />
                )}
                <Text style={styles.btnPrimaryText}>
                  {isDownloaded
                    ? 'Restart & Apply Update'
                    : isDownloading
                    ? `Downloading (${downloadPercent}%)`
                    : 'Update Now'}
                </Text>
              </TouchableOpacity>

              {/* Later Dismiss Button (Only if not force downloading) */}
              {!isDownloading && (
                <TouchableOpacity
                  style={styles.btnLater}
                  onPress={hideModal}
                  activeOpacity={0.6}
                >
                  <Text style={styles.btnLaterText}>Remind Me Later</Text>
                </TouchableOpacity>
              )}
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};
