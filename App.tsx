import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';
import { OfflineBanner } from './src/components/common/OfflineBanner';
import { AppToast } from './src/components/common/AppToast';
import { LiveShiftTracker } from './src/components/common/LiveShiftTracker';
import { UpdatePromptModal } from './src/components/common/UpdatePromptModal';
import { checkForInAppUpdate } from './src/services/inAppUpdate.service';
import { useLanguageStore } from './src/store/languageStore';

export default function App() {
  useEffect(() => {
    useLanguageStore.getState().hydrateLanguage();
    checkForInAppUpdate();
  }, []);

  return (
    <SafeAreaProvider>
      <RootNavigator />
      <LiveShiftTracker />
      <OfflineBanner />
      <UpdatePromptModal />
      <AppToast />
    </SafeAreaProvider>
  );
}
