import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

import WriteReviewScreen from '@/app/write-review';
import { hapticFailure, hapticSuccess } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import { getRating, setReviewText } from '@/lib/ratings';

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
  setReviewText: jest.fn(() => Promise.resolve()),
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
  expect(setReviewText).toHaveBeenCalledWith('show', 't1', 'Tense to the end.');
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
  jest.mocked(setReviewText).mockRejectedValueOnce(new Error('offline'));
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
  await waitFor(() => expect(setReviewText).toHaveBeenCalledWith('show', 't1', ''));
  await act(async () => {});
});

it('counts only near the limit', async () => {
  await open(null);
  fireEvent.changeText(field(), 'a'.repeat(1700));
  expect(screen.queryByText(/left/)).toBeNull();
  fireEvent.changeText(field(), 'a'.repeat(1950));
  expect(screen.getByText('50 left')).toBeTruthy();
});

it('is not there to type in until your saved review has loaded, and can retry', async () => {
  jest.mocked(getRating).mockRejectedValue(new Error('offline'));
  renderApp(<WriteReviewScreen />);
  expect(screen.queryByLabelText('Your review')).toBeNull();
  const retry = await screen.findByText('Try again');
  jest.mocked(getRating).mockResolvedValue({ id: 'r1', value: 9, review: 'Old text', likeCount: 0 });
  fireEvent.press(retry);
  expect((await screen.findByLabelText('Your review')).props.value).toBe('Old text');
});

it('an edit can be taken back, and a cleared field never becomes a draft', async () => {
  const app = await open('Old text', 'Newer text');
  fireEvent.press(screen.getByText('Undo changes'));
  expect(field().props.value).toBe('Old text');
  expect(screen.queryByText('Undo changes')).toBeNull();
  fireEvent.changeText(field(), '');
  app.unmount();
  expect(draftIn(app)).toBeNull();
});

it('closing while it saves goes back once, and leaves no draft', async () => {
  const app = await open(null);
  let done = () => {};
  jest.mocked(setReviewText).mockReturnValueOnce(new Promise((r) => (done = () => r())));
  fireEvent.changeText(field(), 'Tense');
  fireEvent.press(screen.getByText('Save'));
  fireEvent.press(screen.getByLabelText('Close'));
  app.unmount();
  await act(async () => done());
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(draftIn(app)).toBeNull();
});

it('keeps the draft when the app goes to the background', async () => {
  const listen = jest.spyOn(AppState, 'addEventListener');
  const app = await open(null);
  fireEvent.changeText(field(), 'Half a thought');
  act(() => listen.mock.calls.forEach(([event, tell]) => event === 'change' && tell('background')));
  expect(draftIn(app)).toBe('Half a thought');
});
