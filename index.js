/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { registerBackgroundFcmHandler } from './src/services/fcmNotificationService';

registerBackgroundFcmHandler();

AppRegistry.registerComponent(appName, () => App);
