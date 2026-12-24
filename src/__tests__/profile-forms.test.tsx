import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import EditProfileScreen from '@/app/edit-profile';
import NotificationSettingsScreen from '@/app/notification-settings';
import OnboardingScreen from '@/app/onboarding';
import { hapticSuccess, hapticToggle } from '@/lib/haptics';
import { saveProfile } from '@/lib/profile';
import { setPushSetting } from '@/lib/push';

import { renderApp } from './helpers';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => mockRouter,
  useFocusEffect: () => {},
  Stack: { Screen: () => null },
}));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-file-system', () => ({}));
jest.mock('@/lib/export', () => ({ buildExport: jest.fn() }));
jest.mock('@/lib/haptics');
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, deleteAccount: jest.fn() }) }));
jest.mock('@/lib/profile', () => ({
  ...jest.requireActual('@/lib/profile'),
  getMyProfile: () => Promise.resolve({ display_name: 'Robert', username: 'robert', bio: '', avatar_url: null }),
  saveProfile: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/push', () => ({
  pushSupported: true,
  syncPush: () => Promise.resolve(),
  usePushPermission: () => ['granted', jest.fn()],
  getPushSettings: () => Promise.resolve({ replies: true, likes: true, follows: true, weekly: true }),
  setPushSetting: jest.fn(() => Promise.resolve()),
}));
afterEach(() => jest.clearAllMocks());

const saved = { display_name: 'Rob', username: 'robert', bio: 'Slow cinema' };

it.each([
  ['Edit profile', EditProfileScreen, 'Save'],
  ['the first run', OnboardingScreen, 'Continue'],
])('%s saves the name, username and bio', async (_name, Screen, button) => {
  renderApp(<Screen />);
  await screen.findByDisplayValue('Robert');
  fireEvent.changeText(screen.getByLabelText('Name'), 'Rob ');
  fireEvent.changeText(screen.getByLabelText('Bio'), 'Slow cinema');
  fireEvent.press(screen.getByRole('button', { name: button }));
  await waitFor(() => expect(saveProfile).toHaveBeenCalledWith(saved, null));
  expect(hapticSuccess).toHaveBeenCalled();
  await act(async () => {});
});

it('shows your profile as friends will see it, while you type', async () => {
  renderApp(<EditProfileScreen />);
  expect(await screen.findByRole('header', { name: 'Robert' })).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('Name'), 'Rob');
  expect(screen.getByRole('header', { name: 'Rob' })).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('Username'), 'robby');
  expect(screen.getByText('@robby')).toBeTruthy();
  expect(screen.getByLabelText('Choose a photo')).toBeTruthy();
});

it('refuses a username that is too short', async () => {
  renderApp(<EditProfileScreen />);
  await screen.findByDisplayValue('Robert');
  fireEvent.changeText(screen.getByLabelText('Username'), 'ab');
  fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(saveProfile).not.toHaveBeenCalled();
});

it('Edit profile leads to your data and blocked accounts', async () => {
  renderApp(<EditProfileScreen />);
  fireEvent.press(await screen.findByRole('button', { name: 'Import your data' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/import-data');
  fireEvent.press(screen.getByRole('button', { name: 'Blocked accounts' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/blocked');
  expect(screen.getByRole('button', { name: 'Export your data' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete account' })).toBeTruthy();
});

it('a notification switch saves and ticks', async () => {
  renderApp(<NotificationSettingsScreen />);
  fireEvent(await screen.findByLabelText('Likes'), 'valueChange', false);
  expect(hapticToggle).toHaveBeenCalledWith(false);
  expect(setPushSetting).toHaveBeenCalledWith('likes', false);
  await act(async () => {});
});
