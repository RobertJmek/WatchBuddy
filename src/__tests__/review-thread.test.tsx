import { TextInput } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { ReviewThread } from '@/components/review-thread';
import { hapticToggle } from '@/lib/haptics';
import { likeReview } from '@/lib/ratings';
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
const open = async (isMine = false, reply = false) => {
  jest.mocked(getReviewThread).mockResolvedValue(thread(isMine) as never);
  renderApp(<ReviewThread ratingId="r1" reply={reply} />);
  await screen.findByText('A slow burn.');
};
/** The hold menu's choices, as a screen reader gets them: the same list. */
const choose = (on: string | RegExp, name: string) =>
  fireEvent(screen.getByLabelText(on), 'accessibilityAction', { nativeEvent: { actionName: name } });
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
  choose('Tom: Agreed.', 'Reply');
  expect(screen.getByText('Replying to @tom')).toBeTruthy();
  fireEvent.changeText(screen.getByPlaceholderText(/reply/i), 'Yes');
  fireEvent.press(screen.getByLabelText('Send reply'));
  await waitFor(() => expect(addReply).toHaveBeenCalledWith('r1', 'Yes', 'p1'));
  await act(async () => {});
});

it('answers the review itself, even after picking a reply, with the field ready', async () => {
  await open();
  const field = screen.UNSAFE_getByType(TextInput).instance as unknown as { focus: () => void };
  const focus = jest.spyOn(field, 'focus');
  choose('Tom: Agreed.', 'Reply');
  expect(focus).toHaveBeenCalledTimes(1);
  choose('Review by Maya', 'Reply');
  expect(focus).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Replying to @tom')).toBeNull();
});

it('opens ready to type only when it was opened to reply', async () => {
  await open(false, true);
  expect(screen.getByPlaceholderText(/reply/i).props.autoFocus).toBe(true);
  screen.unmount();
  await open();
  expect(screen.getByPlaceholderText(/reply/i).props.autoFocus).toBe(false);
});

it('offers what fits: your own review can be edited, someone else’s reported', async () => {
  await open(true);
  const names = () =>
    screen.getByLabelText('Review by Maya').props.accessibilityActions.map((a: { name: string }) => a.name);
  expect(names()).toEqual(['Reply', 'Edit', 'Copy text', 'Delete']);
  screen.unmount();
  await open(false);
  expect(names()).toEqual(['Reply', 'Copy text', 'Report', 'Block @maya']);
});
