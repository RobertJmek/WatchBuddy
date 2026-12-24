/* global jest */
require('react-native-gesture-handler/jestSetup');

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-keyboard-controller', () =>
  require('react-native-keyboard-controller/jest'),
);
// There is no navigator, so no header to measure.
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));

// Tests never reach a server: every data module goes through this client.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'http://localhost:1';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'test';
