import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import WriteReviewScreen from '@/app/write-review';
import { hapticFailure, hapticSuccess } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import { getRating, setRating } from '@/lib/ratings';

import { renderApp } from './helpers';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ titleId: 't1', type: 'show' }),
  useFocusEffect: () => {},
}));
jest.mock('@/lib/haptics');
jest.mock('@/lib/ratings', () => ({
  ...jest.requireActual('@/lib/ratings'),
  getRating: jest.fn(),
  setRating: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/tmdb', () => ({
  ...jest.requireActual('@/lib/tmdb'),
  getTitleById: () =>
    Promise.resolve({ tmdb_id: 1396, media_type: 'tv', title: 'Breaking Bad', poster_path: '/b.jpg', release_date: '2008-01-20' }),
}));

const open = async (review: string | null, draft?: string) => {
  jest.mocked(getRating).mockResolvedValue({ id: 'r1', value: 9, review, likeCount: 0 });
  const app = renderApp(<WriteReviewScreen />, (client) => {
    if (draft) client.setQueryData(keys.reviewDraft('t1'), draft);
  });
  await screen.findByLabelText('Rated 9 out of 10');
  await screen.findByText('Breaking Bad');
  return app;
};
const field = () => screen.getByLabelText('Your review');
const draftIn = (app: Awaited<ReturnType<typeof open>>) => app.client.getQueryData(keys.reviewDraft('t1'));
afterEach(() => jest.clearAllMocks());

it('asks about the score you gave, and saves what you wrote', async () => {
  const app = await open(null);
  expect(field().props.placeholder).toBe('What made it a 9?');
  expect(screen.getByLabelText('Save').props.accessibilityState.disabled).toBe(true);
  fireEvent.changeText(field(), ' Tense to the end. ');
  fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(setRating).toHaveBeenCalledWith('show', 't1', 9, 'Tense to the end.');
  expect(hapticSuccess).toHaveBeenCalled();
  app.unmount();
  expect(draftIn(app)).toBeNull();
});

it('a starter begins the text and then gets out of the way', async () => {
  await open(null);
  fireEvent.press(screen.getByText('The ending'));
  expect(field().props.value).toBe('The ending ');
  expect(screen.queryByText('The cast')).toBeNull();
});

it('keeps what you typed when you leave without saving', async () => {
  const app = await open(null);
  fireEvent.changeText(field(), 'Half a thought');
  app.unmount();
  expect(draftIn(app)).toBe('Half a thought');
});

it('opens on the draft, before the saved review', async () => {
  await open('Old text', 'Newer text');
  expect(field().props.value).toBe('Newer text');
});

it('keeps you there with your text when saving fails', async () => {
  await open('Old text');
  jest.mocked(setRating).mockRejectedValueOnce(new Error('offline'));
  fireEvent.changeText(field(), 'New text');
  fireEvent.press(screen.getByText('Save'));
  await screen.findByText(/Couldn.t save/);
  expect(hapticFailure).toHaveBeenCalled();
  expect(mockBack).not.toHaveBeenCalled();
  expect(field().props.value).toBe('New text');
});

it('says so when an emptied review will be removed', async () => {
  await open('Old text');
  fireEvent.changeText(field(), ' ');
  fireEvent.press(screen.getByText('Remove review'));
  await waitFor(() => expect(setRating).toHaveBeenCalledWith('show', 't1', 9, ''));
  await act(async () => {});
});

it('counts only near the limit', async () => {
  await open(null);
  fireEvent.changeText(field(), 'a'.repeat(1700));
  expect(screen.queryByText(/left/)).toBeNull();
  fireEvent.changeText(field(), 'a'.repeat(1950));
  expect(screen.getByText('50 left')).toBeTruthy();
});
