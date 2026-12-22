import { registerRootComponent } from 'expo';

import App from './App';
// Defines the background task that keeps phone reminders up to date; it must load at start.
import './src/localReminders';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
