import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  StyleSheet,
  Animated,
  Easing,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { AppScreenContainer, AppIcon } from '../../components/common';
import { useNotificationStore, NotificationItem } from '../../store/notificationStore';
import { useAuthStore } from '../../store/authStore';
import { useNavigation } from '../../navigation';
import { styles } from './NotificationsScreen.styles';
import { ms } from '../../theme/responsive';
import { useTranslation } from '../../i18n';

function formatRelativeTime(isoStr: string, isHindi: boolean): string {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  const now = new Date();
  const diffMs = now.getTime() - dt.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return isHindi ? 'अभी' : 'Just now';
  if (diffMins < 60) return isHindi ? `${diffMins} मिनट पहले` : `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return isHindi ? `${diffHours} घंटे पहले` : `${diffHours}h ago`;
  return dt.toLocaleDateString(isHindi ? 'hi-IN' : 'default', { month: 'short', day: 'numeric' });
}

export const NotificationsScreen: React.FC = () => {
  const { isHindi } = useTranslation();
  const { currentUser } = useAuthStore();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotificationsByIds, syncNotifications } =
    useNotificationStore();
  const { goBack, navigate } = useNavigation();

  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'inbox' | 'tasks' | 'notifications'>('inbox');
  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const tabFadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    floatLoop.start();
    pulseLoop.start();
    return () => {
      floatLoop.stop();
      pulseLoop.stop();
    };
  }, [floatAnim, pulseAnim]);

  const handleTabSwitch = (nextTab: 'inbox' | 'tasks' | 'notifications') => {
    if (nextTab === activeTab) return;
    tabFadeAnim.setValue(0.35);
    setActiveTab(nextTab);
    Animated.timing(tabFadeAnim, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  };

  const userEmpCode = String(currentUser?.empCode || currentUser?.username || '').trim().toLowerCase();
  const isCompanyAdmin =
    currentUser?.role === 'COMPANY_ADMIN' ||
    currentUser?.role === 'ADMIN' ||
    currentUser?.role === 'SUPER_ADMIN' ||
    Boolean((currentUser as any)?.isCompanyAdmin);

  const visibleNotifications = notifications.filter((n) => {
    if (!n.empCode) return true;
    if (isCompanyAdmin && (n.category === 'FCM_ALERT' || n.category === 'GEOFENCE')) {
      return true;
    }
    return n.empCode.toLowerCase() === userEmpCode;
  });
  const myUnreadCount = visibleNotifications.filter((n) => !n.read).length;

  // Task FCMs appear ONLY in the Tasks tab; Alerts & reminders appear ONLY in the Alerts tab
  const isTaskNotification = (n: { category: string; targetScreen?: string }) =>
    n.category === 'TASK' || n.targetScreen === 'AssignedTasks';

  const isAlertOrReminder = (n: { category: string; type?: string; targetScreen?: string }) =>
    !isTaskNotification(n) &&
    (n.category === 'GEOFENCE' ||
      n.category === 'PUNCH_IN' ||
      n.category === 'PUNCH_OUT' ||
      n.category === 'FCM_ALERT' ||
      n.type === 'warning');

  const alertNotifications = visibleNotifications.filter(isAlertOrReminder);
  const taskNotifications = visibleNotifications.filter(isTaskNotification);
  const inboxNotifications = visibleNotifications.filter(
    (n) => !isAlertOrReminder(n) && !isTaskNotification(n)
  );

  const displayedList =
    activeTab === 'inbox'
      ? inboxNotifications
      : activeTab === 'tasks'
      ? taskNotifications
      : alertNotifications;

  useEffect(() => {
    syncNotifications(currentUser);
  }, [currentUser]);

  const onRefresh = async () => {
    setRefreshing(true);
    await syncNotifications(currentUser);
    setRefreshing(false);
  };

  const handleCardPress = (item: NotificationItem) => {
    markAsRead(item.id);

    if (item.targetScreen) {
      try {
        navigate(item.targetScreen as any, item.targetParams);
      } catch (err) {
        console.warn('Could not navigate to targetScreen:', item.targetScreen, err);
      }
    }
  };

  return (
    <AppScreenContainer
      scrollable
      backgroundColor="#F8FAFC"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#C62828']} tintColor="#C62828" />}
      contentContainerStyle={[styles.container, { backgroundColor: '#F8FAFC', paddingTop: ms(8), paddingBottom: ms(100) }]}
    >
      {/* Minimal Top Bar (No Header Card): Back + 3 Tabs (Inbox | Tasks | Notifications) + Mark Read */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: ms(8),
          marginBottom: ms(16),
        }}
      >
        <TouchableOpacity
          onPress={goBack}
          activeOpacity={0.75}
          accessibilityLabel="Back"
          style={{
            width: ms(36),
            height: ms(36),
            borderRadius: ms(18),
            backgroundColor: '#FFFFFF',
            borderWidth: 1,
            borderColor: 'rgba(198, 40, 40, 0.18)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="chevron-back" size={ms(20)} color="#C62828" />
        </TouchableOpacity>

        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            backgroundColor: '#FFF5F5',
            borderWidth: 1,
            borderColor: 'rgba(198, 40, 40, 0.16)',
            borderRadius: ms(16),
            padding: ms(3),
            gap: ms(3),
          }}
        >
          {(
            [
              // Badge = UNREAD count only, so it disappears after the header tick (mark all read)
              { key: 'inbox', label: isHindi ? 'इनबॉक्स' : 'Inbox', count: inboxNotifications.filter((n) => !n.read).length },
              { key: 'tasks', label: isHindi ? 'कार्य' : 'Tasks', count: taskNotifications.filter((n) => !n.read).length },
              { key: 'notifications', label: isHindi ? 'सूचनाएं' : 'Alerts', count: alertNotifications.filter((n) => !n.read).length },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.8}
                onPress={() => handleTabSwitch(tab.key)}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: ms(4),
                  paddingVertical: ms(7),
                  paddingHorizontal: ms(4),
                  borderRadius: ms(13),
                  backgroundColor: isActive ? '#C62828' : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontSize: ms(11.5),
                    fontWeight: '700',
                    color: isActive ? '#FFFFFF' : '#4B5563',
                  }}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
                {tab.count > 0 && (
                  <View
                    style={{
                      minWidth: ms(16),
                      height: ms(16),
                      borderRadius: ms(8),
                      paddingHorizontal: ms(4),
                      backgroundColor: isActive ? 'rgba(255,255,255,0.24)' : '#FCE8E8',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: ms(9),
                        fontWeight: '700',
                        color: isActive ? '#FFFFFF' : '#C62828',
                      }}
                    >
                      {tab.count}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {myUnreadCount > 0 && (
          <TouchableOpacity
            onPress={markAllAsRead}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={isHindi ? 'सभी को पढ़ा हुआ चिह्नित करें' : 'Mark all as read'}
            style={{
              width: ms(36),
              height: ms(36),
              borderRadius: ms(18),
              backgroundColor: '#FCE8E8',
              borderWidth: 1,
              borderColor: 'rgba(198, 40, 40, 0.2)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="checkmark-done-outline" size={ms(18)} color="#C62828" />
          </TouchableOpacity>
        )}
      </View>

      {/* Notifications List / Animated Empty Illustration */}
      <Animated.View style={{ opacity: tabFadeAnim }}>
      {displayedList.length === 0 ? (
        <View style={[styles.emptyContainer, { paddingTop: ms(48) }]}>
          {/* Animated Multi-Layer Illustration */}
          <View style={{ width: ms(140), height: ms(140), alignItems: 'center', justifyContent: 'center', marginBottom: ms(14) }}>
            <Animated.View
              style={{
                position: 'absolute',
                width: ms(126),
                height: ms(126),
                borderRadius: ms(63),
                backgroundColor: '#FCE8E8',
                opacity: 0.75,
                transform: [
                  {
                    scale: pulseAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.95, 1.06],
                    }),
                  },
                ],
              }}
            />
            <Animated.View
              style={{
                position: 'absolute',
                top: ms(14),
                right: ms(18),
                width: ms(14),
                height: ms(14),
                borderRadius: ms(7),
                backgroundColor: '#C62828',
                opacity: 0.22,
                transform: [
                  {
                    translateY: floatAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [2, -4],
                    }),
                  },
                ],
              }}
            />
            <Animated.View
              style={{
                position: 'absolute',
                bottom: ms(18),
                left: ms(16),
                width: ms(10),
                height: ms(10),
                borderRadius: ms(5),
                backgroundColor: '#F59E0B',
                opacity: 0.5,
                transform: [
                  {
                    translateY: floatAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-3, 3],
                    }),
                  },
                ],
              }}
            />
            <Animated.View
              style={{
                width: ms(82),
                height: ms(82),
                borderRadius: ms(28),
                backgroundColor: '#FFFFFF',
                borderWidth: 1.5,
                borderColor: 'rgba(198, 40, 40, 0.16)',
                alignItems: 'center',
                justifyContent: 'center',
                elevation: 4,
                shadowColor: '#C62828',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.1,
                shadowRadius: 12,
                transform: [
                  {
                    translateY: floatAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, -7],
                    }),
                  },
                ],
              }}
            >
              <Ionicons
                name={
                  activeTab === 'inbox'
                    ? 'mail-open-outline'
                    : activeTab === 'tasks'
                    ? 'checkbox-outline'
                    : 'notifications-outline'
                }
                size={ms(38)}
                color="#C62828"
              />
            </Animated.View>
          </View>

          <Text style={styles.emptyTitle}>
            {activeTab === 'inbox'
              ? isHindi ? 'इनबॉक्स खाली है' : 'Your Inbox is Clear'
              : activeTab === 'tasks'
              ? isHindi ? 'कोई लंबित कार्य नहीं' : 'No Pending Tasks'
              : isHindi ? 'कोई नई सूचना नहीं' : 'No New Alerts'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {activeTab === 'tasks'
              ? isHindi
                ? 'वेतन पर्ची और अन्य कार्य जिन पर कार्रवाई करनी है, यहाँ दिखेंगे।'
                : 'Salary slips and other items that need your action will appear here.'
              : activeTab === 'inbox'
              ? isHindi
                ? 'वेतन पर्ची, अवकाश अपडेट और सूचनाएं यहाँ दिखाई देंगी।'
                : 'Salary slips, leave updates, and notices will appear here.'
              : isHindi
              ? 'शिफ्ट रिमाइंडर, पंच रिमाइंडर और साइट/जियोफेंस अलर्ट यहाँ दिखाई देंगे।'
              : 'Shift reminders, punch reminders, and site/geofence alerts will appear here.'}
          </Text>
        </View>
      ) : (
        displayedList.map((item) => {
          const isUnread = !item.read;

          // Profile-screen style icon: crimson outline icon in a soft-pink rounded box (one theme for all)
          let iconName = 'notifications-outline';
          let actionLabel = isHindi ? 'विवरण देखें' : 'View Details';

          if (item.category === 'GEOFENCE' || item.category === 'FCM_ALERT') {
            iconName = 'warning-outline';
            actionLabel = item.category === 'GEOFENCE'
              ? isHindi ? 'लोकेशन देखें' : 'View Location'
              : isHindi ? 'विवरण देखें' : 'View Details';
          } else if (item.category === 'PUNCH_IN' || item.category === 'PUNCH_OUT') {
            iconName = 'time-outline';
            actionLabel = isHindi ? 'पंच पर जाएं' : 'Go to Punch';
          } else if (item.category === 'TASK') {
            iconName = 'checkbox-outline';
            actionLabel = isHindi ? 'कार्य देखें' : 'View Task';
          } else if (item.category === 'SALARY') {
            iconName = 'document-text-outline';
            actionLabel = isHindi ? 'वेतन पर्ची देखें' : 'View Salary Slip';
          } else if (item.category === 'LEAVE') {
            iconName = 'calendar-outline';
          }

          return (
            <TouchableOpacity
              key={item.id}
              style={[styles.notifCard, isUnread && styles.notifCardUnread]}
              onPress={() => handleCardPress(item)}
              activeOpacity={0.8}
            >
              {/* Card Header */}
              <View style={styles.cardTopRow}>
                <View style={styles.cardHeaderLeft}>
                  <View style={styles.cardIconWrap}>
                    <Ionicons name={iconName} size={18} color="#C62828" />
                  </View>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                </View>

                <Text style={styles.cardTime}>{formatRelativeTime(item.createdAt, isHindi)}</Text>
              </View>

              {/* Message */}
              <Text style={styles.cardMessage}>{item.message}</Text>

              {/* Card Bottom Meta */}
              <View style={styles.cardBottomRow}>
                <View style={styles.tagWrap}>
                  {item.distanceInfo && (
                    <View style={styles.distanceTag}>
                      <Text style={styles.distanceTagText}>📍 {item.distanceInfo}</Text>
                    </View>
                  )}
                </View>

                {item.targetScreen && (
                  <View style={styles.actionTextBtn}>
                    <Text style={[styles.actionText, { color: '#C62828' }]}>{actionLabel}</Text>
                    <AppIcon name="arrowRight" size={12} color="#C62828" />
                  </View>
                )}
              </View>

              {isUnread && <View style={styles.unreadDot} />}
            </TouchableOpacity>
          );
        })
      )}
      </Animated.View>

      {/* Footer Clear All (Tab-wise) */}
      {displayedList.length > 0 && (
        <View style={styles.footerActions}>
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={() => clearNotificationsByIds(displayedList.map((n) => n.id))}
            activeOpacity={0.7}
          >
            <Text style={styles.clearBtnText}>
              {activeTab === 'inbox'
                ? isHindi
                  ? 'इनबॉक्स खाली करें'
                  : 'Clear Inbox'
                : activeTab === 'tasks'
                ? isHindi
                  ? 'सभी कार्य हटाएं'
                  : 'Clear Tasks'
                : isHindi
                ? 'सभी अलर्ट हटाएं'
                : 'Clear Alerts'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </AppScreenContainer>
  );
};
