import { renderHook } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';

import { syncPush, usePushTaps } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { updateMine } from '@/lib/viewer';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-notifications', () => ({
  AndroidImportance: {},
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: () => Promise.resolve({ status: 'granted' }),
  getExpoPushTokenAsync: () => Promise.resolve({ data: 'ExponentPushToken[x]' }),
  clearLastNotificationResponseAsync: () => Promise.resolve(),
  useLastNotificationResponse: jest.fn(),
}));
jest.mock('@/lib/viewer', () => ({ updateMine: jest.fn() }));

it('tells the server this phone can open the recap, without undoing a switch turned off', async () => {
  jest.spyOn(supabase, 'rpc').mockResolvedValue({ error: null } as never);
  const is = jest.fn(() => Promise.resolve({ error: null }));
  const eq = jest.fn(() => ({ is }));
  jest.mocked(updateMine).mockResolvedValue({ q: { eq } } as never);
  await syncPush();
  expect(updateMine).toHaveBeenCalledWith('push_tokens', { yearly: true });
  expect(eq).toHaveBeenCalledWith('token', 'ExponentPushToken[x]');
  expect(is).toHaveBeenCalledWith('yearly', null); // only while nobody has chosen
});

it.each([
  ['/recap?year=2026', true],
  ['/your-week', true],
  ['/recap?year=2026&x=/sign-in', false],
  ['/settings', false],
])('a tapped push with %s opens it: %s', (url, opens) => {
  mockPush.mockClear();
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
    notification: { request: { identifier: url, content: { data: { url } } } },
  } as never);
  renderHook(() => usePushTaps(true));
  expect(mockPush.mock.calls).toEqual(opens ? [[url]] : []);
});
