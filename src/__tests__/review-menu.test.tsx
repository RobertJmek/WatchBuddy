import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { ReviewRow } from '@/components/review-row';
import { getRatedEntity, setReviewText, type ReviewItem } from '@/lib/ratings';

import { renderApp } from './helpers';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/haptics');
jest.mock('@/lib/ratings', () => ({
  ...jest.requireActual('@/lib/ratings'),
  getRatedEntity: jest.fn(() => Promise.resolve({ entity_type: 'show', entity_id: 't1' })),
  setReviewText: jest.fn(() => Promise.resolve()),
}));

const review = (over: Partial<ReviewItem>): ReviewItem => ({
  ratingId: 'r1', userId: 'u2', username: 'maya', display_name: 'Maya', avatar_url: null, is_following: false,
  isMine: false, value: 9, review: 'Great.', updated_at: '2026-12-20', likeCount: 0, likedByMe: false, replyCount: 0, ...over,
});
/** The hold menu's choices, as a screen reader gets them: the same list. */
const card = () => screen.getByLabelText(/^Review by/);
const choices = () => card().props.accessibilityActions.map((a: { label: string }) => a.label);
const choose = (name: string) => fireEvent(card(), 'accessibilityAction', { nativeEvent: { actionName: name } });
afterEach(() => jest.clearAllMocks());

it('offers Report and Block on someone else’s review, and no Edit', () => {
  renderApp(<ReviewRow review={review({})} />);
  expect(choices()).toEqual(['Reply', 'Copy text', 'Report', 'Block @maya']);
});

it('replies from any list: the thread opens ready to type', () => {
  renderApp(<ReviewRow review={review({})} />);
  choose('Reply');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/review/[ratingId]', params: { ratingId: 'r1', reply: '1' } });
});

it('edits your own from any list', async () => {
  renderApp(<ReviewRow review={review({ isMine: true })} />);
  expect(choices()).toEqual(['Reply', 'Edit', 'Copy text', 'Delete']);
  choose('Edit');
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/write-review', params: { titleId: 't1', type: 'show' } }),
  );
  expect(getRatedEntity).toHaveBeenCalledWith('r1');
});

it('asks before deleting, and removes only the text', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  renderApp(<ReviewRow review={review({ isMine: true })} />);
  choose('Delete');
  expect(setReviewText).not.toHaveBeenCalled();
  alert.mock.calls[0][2]![1].onPress!();
  await waitFor(() => expect(setReviewText).toHaveBeenCalledWith('show', 't1', null));
});

it('says who liked it', () => {
  renderApp(<ReviewRow review={review({ likeCount: 3 })} />);
  choose('3 likes');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/review/[ratingId]/likes', params: { ratingId: 'r1' } });
});

it('has no three dots left', () => {
  renderApp(<ReviewRow review={review({})} />);
  expect(screen.queryByLabelText('Review options')).toBeNull();
});
