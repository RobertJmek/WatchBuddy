import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { RefreshControl } from 'react-native';

import SearchScreen from '@/app/(app)/explore';
import { ActivityList } from '@/components/activity-list';
import { follow, searchUsers } from '@/lib/social';
import { reasonOf, type SuggestedPerson } from '@/lib/suggested-people';
import { supabase } from '@/lib/supabase';

import { renderApp } from './helpers';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useIsFocused: () => true }));
jest.mock('@/lib/haptics');
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/lib/viewer', () => ({ requireViewer: () => Promise.resolve('me'), currentViewer: () => Promise.resolve('me') }));
jest.mock('@/lib/social', () => ({ ...jest.requireActual('@/lib/social'), searchUsers: jest.fn(), follow: jest.fn() }));
jest.mock('@/lib/tmdb', () => ({ ...jest.requireActual('@/lib/tmdb'), getTrending: () => Promise.resolve({ movies: [], tv: [] }) }));

const person = (id: string, name: string, why: Partial<SuggestedPerson> = {}) => ({
  id, username: name.toLowerCase(), display_name: name, avatar_url: null,
  follows_you: false, mutuals: 0, mutual_names: [] as string[], shared_titles: 0, ...why,
});
const rpc = jest.spyOn(supabase, 'rpc');
const answer = (data: unknown) => rpc.mockResolvedValue({ data, error: null } as never);

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(searchUsers).mockResolvedValue([]);
  jest.mocked(follow).mockResolvedValue();
  answer([person('a', 'Ana', { follows_you: true }), person('b', 'Bo', { shared_titles: 12 })]);
});
afterEach(() => jest.clearAllMocks());

const openPeople = () => {
  renderApp(<SearchScreen />);
  fireEvent.press(screen.getByRole('tab', { name: 'People' }));
};
const feed = (props: { followsNobody?: boolean; items?: never[] } = {}) =>
  renderApp(
    <ActivityList items={[]} isLoading={false} followsNobody visible onEndReached={() => {}}
      refreshControl={<RefreshControl refreshing={false} />} {...props} />,
  );
const row = {
  key: 'k', createdAt: '2026-12-20T10:00:00Z', type: 'movie_watch',
  actor: { id: 'u', username: 'maya', display_name: 'Maya', avatar_url: null },
  title: { tmdbId: 1, mediaType: 'movie', name: 'Dune', posterPath: null },
} as never;

it.each([
  [{ follows_you: true, mutuals: 3 }, 'Follows you'],
  [{ mutuals: 1, mutual_names: ['Maya'] }, 'Followed by Maya'],
  [{ mutuals: 2, mutual_names: ['Maya', 'Tom'] }, 'Followed by Maya and Tom'],
  [{ mutuals: 5, mutual_names: ['Maya', 'Tom'], shared_titles: 9 }, 'Followed by Maya and 4 others'],
  [{ shared_titles: 12 }, '12 titles in common'],
])('says why: %j', (why, text) => {
  expect(reasonOf(person('a', 'Ana', why) as SuggestedPerson)).toBe(text);
});

it('Search shows people to follow before anything is typed, and results after', async () => {
  openPeople();
  await screen.findByText('Follows you');
  screen.getByText('12 titles in common');
  fireEvent.press(screen.getByLabelText('Ana, Follows you, open profile'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/user/[id]', params: { id: 'a' } });
  fireEvent.changeText(screen.getByLabelText('Search box'), 'maya');
  expect(screen.queryByText('Follows you')).toBeNull();
});

it.each([['nobody to suggest', () => answer([])], ['the server failed', () => rpc.mockResolvedValue({ data: null, error: new Error('no such function') } as never)]])(
  'Search keeps its hint when there is %s', async (_, given) => {
    given();
    openPeople();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('get_suggested_people'));
    await screen.findByText('Type a name or username.');
  });

it('a removed person stays away, also after a fresh answer from the server', async () => {
  openPeople();
  fireEvent.press(await screen.findByLabelText("Don't suggest Ana"));
  await waitFor(() => expect(screen.queryByText('Ana')).toBeNull());
  screen.getByText('Bo');
  await waitFor(async () => expect(await AsyncStorage.getItem('wb:not-suggested:me:a')).toBe('1'));
  screen.unmount();
  openPeople();
  await screen.findByText('Bo');
  expect(screen.queryByText('Ana')).toBeNull();
});

it('someone you follow stays in the list as Following, so it can be undone', async () => {
  openPeople();
  await screen.findByText('Ana');
  await act(async () => fireEvent.press(screen.getAllByText('Follow')[0]));
  expect(follow).toHaveBeenCalledWith('a');
  screen.getByText('Ana');
  screen.getByText('Following');
});

it('an empty Feed offers people', async () => {
  feed();
  await screen.findByText('Follows you');
  screen.getByText('Your feed is empty');
});

it('a Feed with activity gets one row of people, which × puts away for good', async () => {
  feed({ followsNobody: false, items: [row] });
  await screen.findByText('Suggested for you');
  fireEvent.press(screen.getByLabelText('Hide suggestions'));
  await waitFor(() => expect(screen.queryByText('Suggested for you')).toBeNull());
  await waitFor(async () => expect(await AsyncStorage.getItem('wb:tip-done:feed-suggestions')).toBe('1'));
  screen.unmount();
  feed({ followsNobody: false, items: [row] });
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
  await act(async () => {});
  expect(screen.queryByText('Suggested for you')).toBeNull();
});
