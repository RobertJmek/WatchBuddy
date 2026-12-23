import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import AppTabs from '@/components/app-tabs';
import { useTabBarSpace } from '@/hooks/use-tab-bar-space';
import { hapticTick } from '@/lib/haptics';
import { getUnreadCount } from '@/lib/notifications';
import { subscribeTabReset } from '@/lib/tab-reset';

const mockSetPage = jest.fn();
jest.mock('react-native-pager-view', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: function Pager({ ref, children, ...props }: any) {
      React.useImperativeHandle(ref, () => ({ setPage: mockSetPage }));
      return <View testID="pager" {...props}>{children}</View>;
    },
  };
});
jest.mock('@/lib/haptics');
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/lib/notifications', () => ({
  getUnreadCount: jest.fn(() => Promise.resolve(0)),
  subscribeToNotifications: () => () => {},
}));
jest.mock('@/lib/push', () => ({ setAppBadge: jest.fn(), syncPush: () => Promise.resolve() }));

async function open(initialUrl = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const screenOf = (name: string) =>
    function Screen() {
      return <Text>{name}</Text>;
    };
  renderRouter(
    {
      _layout: function Layout() {
        return (
          <GestureHandlerRootView>
            <QueryClientProvider client={client}>
              <AppTabs />
            </QueryClientProvider>
          </GestureHandlerRootView>
        );
      },
      feed: screenOf('Feed screen'),
      '(library)/_layout': () => <Slot />,
      '(library)/index': screenOf('Library screen'),
      explore: screenOf('Search screen'),
      profile: screenOf('Profile screen'),
    },
    { initialUrl },
  );
  await act(async () => {});
}

const selected = () => screen.getByRole('tab', { selected: true }).props.accessibilityLabel;

afterEach(() => jest.clearAllMocks());

it('shows Feed, Library, Search, Profile in that order, with every screen mounted', async () => {
  await open();
  expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual([
    'Feed', 'Library', 'Search', 'Profile',
  ]);
  for (const name of ['Feed', 'Library', 'Search', 'Profile']) {
    expect(screen.getByText(`${name} screen`)).toBeTruthy();
  }
  expect(selected()).toBe('Library');
});

it('a tab press moves the pager and ticks once', async () => {
  await open();
  fireEvent.press(screen.getByRole('tab', { name: 'Profile' }));
  expect(selected()).toBe('Profile');
  expect(mockSetPage).toHaveBeenCalledWith(3);
  expect(hapticTick).toHaveBeenCalledTimes(1);
});

it('a swipe between pages selects that tab and ticks once', async () => {
  await open();
  fireEvent(screen.getByTestId('pager'), 'pageSelected', { nativeEvent: { position: 0 } });
  expect(selected()).toBe('Feed');
  expect(hapticTick).toHaveBeenCalledTimes(1);
  expect(mockSetPage).not.toHaveBeenCalled();
});

it('pressing the tab already shown resets it, without a haptic', async () => {
  const reset = jest.fn();
  const stop = subscribeTabReset('library', reset);
  await open();
  fireEvent.press(screen.getByRole('tab', { name: 'Library' }));
  stop();
  expect(reset).toHaveBeenCalledTimes(1);
  expect(hapticTick).not.toHaveBeenCalled();
});

it('badges the Feed tab with the unread count, spoken', async () => {
  jest.mocked(getUnreadCount).mockResolvedValue(3);
  await open();
  expect(await screen.findByRole('tab', { name: 'Feed, 3 unread notifications' })).toBeTruthy();
  expect(screen.getByText('3')).toBeTruthy();
});

it('tells the screens how much room the floating bar takes from them', () => {
  // The mocked phone has no home indicator: 64 for the bar, 12 under it, 16 over it.
  expect(renderHook(() => useTabBarSpace()).result.current).toBe(92);
});
