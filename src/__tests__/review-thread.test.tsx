import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import { ReviewThread } from '@/components/review-thread';
import { hapticToggle } from '@/lib/haptics';
import { likeReview, setReviewText } from '@/lib/ratings';
import { addReply, getReviewThread } from '@/lib/replies';

import { renderApp } from './helpers';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
  useNavigation: () => ({ isFocused: () => true }),
  Stack: { Screen: () => null },
}));
jest.mock('@/lib/haptics');
jest.mock('@/lib/ratings', () => ({
  ...jest.requireActual('@/lib/ratings'),
  likeReview: jest.fn(() => Promise.resolve()),
  unlikeReview: jest.fn(() => Promise.resolve()),
  setReviewText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/replies', () => ({
  ...jest.requireActual('@/lib/replies'),
  getReviewThread: jest.fn(),
  addReply: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/tmdb', () => ({
  ...jest.requireActual('@/lib/tmdb'),
  getTitleById: () =>
    Promise.resolve({ tmdb_id: 1396, media_type: 'tv', title: 'Breaking Bad', poster_path: '/b.jpg', release_date: '2008-01-20' }),
}));

const thread = (isMine: boolean) => ({
  review: {
    ratingId: 'r1', userId: 'u2', username: 'maya', display_name: 'Maya', avatar_url: null, entityType: 'show' as const,
    entityId: 't1', value: 10, review: 'A slow burn.', updated_at: '2026-12-20', likeCount: 2, likedByMe: false, isMine,
  },
  replies: [
    { id: 'p1', userId: 'u3', username: 'tom', display_name: 'Tom', avatar_url: null, body: 'Agreed.', created_at: '2026-12-21', parentReplyId: null, level: 0 as const, replyToUsername: null, isMine: false, isDeleted: false },
    { id: 'p2', userId: 'u2', username: 'maya', display_name: 'Maya', avatar_url: null, body: 'Thanks.', created_at: '2026-12-21', parentReplyId: 'p1', level: 1 as const, replyToUsername: 'tom', isMine: false, isDeleted: false },
  ],
});
const open = async (isMine = false) => {
  jest.mocked(getReviewThread).mockResolvedValue(thread(isMine) as never);
  renderApp(<ReviewThread ratingId="r1" />);
  await screen.findByText('A slow burn.');
};
const choose = (label: string) =>
  jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((o, done) => done(o.options.indexOf(label)));
afterEach(() => jest.clearAllMocks());

it('says which title it is about and what it scored, and opens the title', async () => {
  await open();
  expect(screen.getByLabelText('Rated 10 out of 10')).toBeTruthy();
  fireEvent.press(await screen.findByLabelText('Breaking Bad, open title'));
  expect(mockPush).toHaveBeenCalled();
});

it('likes the review with a haptic', async () => {
  await open();
  fireEvent.press(screen.getByLabelText('Like review'));
  expect(hapticToggle).toHaveBeenCalledWith(true);
  expect(likeReview).toHaveBeenCalledWith('r1');
  expect(screen.getByLabelText('Unlike review')).toBeTruthy();
  await act(async () => {});
});

it('sends a reply, and nothing while the field is empty', async () => {
  await open();
  expect(screen.getByLabelText('Send reply').props.accessibilityState.disabled).toBe(true);
  fireEvent.changeText(screen.getByPlaceholderText(/reply/i), '  Same here ');
  fireEvent.press(screen.getByLabelText('Send reply'));
  await waitFor(() => expect(addReply).toHaveBeenCalledWith('r1', 'Same here', undefined));
  await waitFor(() => expect(screen.getByPlaceholderText(/reply/i).props.value).toBe(''));
});

it('answers one reply', async () => {
  await open();
  choose('Reply');
  fireEvent.press(screen.getAllByLabelText('Reply options')[0]);
  expect(screen.getByText('Replying to @tom')).toBeTruthy();
  fireEvent.changeText(screen.getByPlaceholderText(/reply/i), 'Yes');
  fireEvent.press(screen.getByLabelText('Send reply'));
  await waitFor(() => expect(addReply).toHaveBeenCalledWith('r1', 'Yes', 'p1'));
  await act(async () => {});
});

it('edits your own review in place', async () => {
  await open(true);
  choose('Edit');
  fireEvent.press(screen.getByLabelText('Review options'));
  fireEvent.changeText(screen.getByDisplayValue('A slow burn.'), 'Even better twice.');
  fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(setReviewText).toHaveBeenCalledWith('show', 't1', 'Even better twice.'));
  await act(async () => {});
});
