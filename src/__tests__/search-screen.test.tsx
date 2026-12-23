import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import SearchScreen from '@/app/(app)/explore';
import { searchUsers } from '@/lib/social';
import { searchTitles } from '@/lib/tmdb';

import { renderApp } from './helpers';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useIsFocused: () => true }));
jest.mock('@/lib/haptics');
jest.mock('@/lib/social', () => ({ ...jest.requireActual('@/lib/social'), searchUsers: jest.fn() }));
jest.mock('@/lib/tmdb', () => ({
  ...jest.requireActual('@/lib/tmdb'),
  searchTitles: jest.fn(),
  getTrending: () => Promise.resolve({ movies: [], tv: [] }),
}));

const box = () => screen.getByLabelText('Search box');
const slow = { timeout: 4000 };

beforeEach(() => {
  jest.mocked(searchTitles).mockResolvedValue([]);
  jest.mocked(searchUsers).mockResolvedValue([]);
});
afterEach(() => jest.clearAllMocks());

it('finds people by name with the People segment, no @ needed', async () => {
  renderApp(<SearchScreen />);
  fireEvent.press(screen.getByRole('tab', { name: 'People' }));
  fireEvent.changeText(box(), 'maya');
  await waitFor(() => expect(searchUsers).toHaveBeenCalledWith('maya'), slow);
  expect(searchTitles).not.toHaveBeenCalled();
});

it('still switches to people when the text starts with @', async () => {
  renderApp(<SearchScreen />);
  fireEvent.changeText(box(), '@maya');
  expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('People');
  await waitFor(() => expect(searchUsers).toHaveBeenCalledWith('maya'), slow);
  expect(searchTitles).not.toHaveBeenCalled();
});

it('going back to Movies & TV searches titles for the same words, without the @', async () => {
  renderApp(<SearchScreen />);
  fireEvent.changeText(box(), '@maya');
  fireEvent.press(screen.getByRole('tab', { name: 'Movies & TV' }));
  expect(box().props.value).toBe('maya');
  await waitFor(() => expect(searchTitles).toHaveBeenCalledWith('maya'), slow);
});

it('never shows the raw error, and never "No results" for a search that failed', async () => {
  jest.mocked(searchTitles).mockRejectedValue(new Error('PGRST301 JWT expired'));
  renderApp(<SearchScreen />);
  fireEvent.changeText(box(), 'dune');
  expect(await screen.findByText("Couldn't search", {}, slow)).toBeTruthy();
  expect(screen.queryByText(/PGRST301/)).toBeNull();
  expect(screen.queryByText('No results')).toBeNull();
});
