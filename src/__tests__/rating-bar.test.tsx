import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { RatingBar } from '@/components/rating-bar';
import * as haptics from '@/lib/haptics';
import * as ratings from '@/lib/ratings';
import * as watches from '@/lib/watches';

import { renderApp } from './helpers';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/haptics');
jest.mock('@/lib/ratings', () => ({
  ...jest.requireActual('@/lib/ratings'),
  getRating: jest.fn(),
  setRating: jest.fn(() => Promise.resolve()),
  removeRating: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/watches');

const rated = (value: number, review: string | null = null) => ({
  id: 'r1', value, review, likeCount: 0,
});

async function open(rating: ratings.Rating | null) {
  jest.mocked(ratings.getRating).mockResolvedValue(rating);
  renderApp(<RatingBar titleId="t1" tmdbId={1} mediaType="movie" />);
  const scale = await screen.findByTestId('rating-scale');
  // Ten cells of 30pt.
  fireEvent(scale, 'layout', { nativeEvent: { layout: { width: 300, height: 30, x: 0, y: 0 } } });
  // The detector takes the new handlers on the next microtask.
  await act(async () => {});
}

const drag = (...xs: number[]) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('rating-pan'), [
      { state: State.BEGAN, x: xs[0] },
      { state: State.ACTIVE, x: xs[0] },
      ...xs.slice(1).map((x) => ({ x })),
      { state: State.END, x: xs.at(-1) },
    ]),
  );

afterEach(() => jest.clearAllMocks());

it('saves the number the finger is released on, ticking once per number crossed', async () => {
  await open(null);
  await drag(95, 100, 125, 215); // 4, 4, 5, 8
  await waitFor(() => expect(ratings.setRating).toHaveBeenCalledWith('movie', 't1', 8, ''));
  expect(haptics.hapticTick).toHaveBeenCalledTimes(3);
  expect(haptics.hapticSuccess).toHaveBeenCalledTimes(1);
});

it('clamps a drag that ends outside the scale', async () => {
  await open(null);
  await drag(280, 400);
  await waitFor(() => expect(ratings.setRating).toHaveBeenCalledWith('movie', 't1', 10, ''));
});

it('a drag back to the current rating changes nothing', async () => {
  await open(rated(7));
  await drag(100, 200);
  expect(haptics.hapticTick).toHaveBeenCalledTimes(2); // the drag did happen
  expect(ratings.setRating).not.toHaveBeenCalled();
  expect(ratings.removeRating).not.toHaveBeenCalled();
});

it('a tap on the current rating clears it', async () => {
  await open(rated(7));
  fireEvent.press(screen.getByLabelText('Clear rating of 7'));
  await waitFor(() => expect(ratings.removeRating).toHaveBeenCalledWith('movie', 't1'));
  expect(haptics.hapticUndo).toHaveBeenCalled();
});

it('asks before clearing a rating that has a review', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await open(rated(7, 'Great'));
  fireEvent.press(screen.getByLabelText('Clear rating of 7'));
  expect(alert).toHaveBeenCalled();
  expect(ratings.removeRating).not.toHaveBeenCalled();
});

it('puts the old rating back when the save fails', async () => {
  await open(rated(3));
  jest.mocked(ratings.setRating).mockRejectedValueOnce(new Error('offline'));
  fireEvent.press(screen.getByLabelText('Rate 9 out of 10'));
  await waitFor(() => expect(haptics.hapticFailure).toHaveBeenCalled());
  expect(screen.getByLabelText('Clear rating of 3')).toBeTruthy();
});

it('changing a rating logs nothing', async () => {
  await open(rated(3));
  fireEvent.press(screen.getByLabelText('Rate 9 out of 10'));
  await waitFor(() => expect(ratings.setRating).toHaveBeenCalled());
  await act(async () => {});
  expect(watches.ensureWatched).not.toHaveBeenCalled();
});

it('a first rating logs the movie as watched', async () => {
  await open(null);
  fireEvent.press(screen.getByLabelText('Rate 9 out of 10'));
  await waitFor(() =>
    expect(watches.ensureWatched).toHaveBeenCalledWith(expect.anything(), { onlyIfUntouched: true }),
  );
});

it('says the rating in one large number that follows the finger', async () => {
  await open(rated(7));
  expect(screen.getByLabelText('Your rating: 7 out of 10')).toBeTruthy();
  jest.mocked(ratings.getRating).mockResolvedValue(rated(10));
  await act(() =>
    fireGestureHandler(getByGestureTestId('rating-pan'), [
      { state: State.BEGAN, x: 100 },
      { state: State.ACTIVE, x: 100 },
      { state: State.END, x: 285 },
    ]),
  );
  expect(await screen.findByLabelText('Your rating: 10 out of 10')).toBeTruthy();
});

it('writes the review on its own page', async () => {
  await open(rated(7));
  fireEvent.press(screen.getByText('Write a review'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/write-review',
    params: { titleId: 't1', type: 'movie' },
  });
});
