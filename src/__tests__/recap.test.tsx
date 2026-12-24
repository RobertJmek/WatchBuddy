import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { focusManager } from '@tanstack/react-query';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import RecapScreen from '@/app/recap';
import { hapticFailure } from '@/lib/haptics';
import { parseYearRecap } from '@/lib/rpc-shape';
import { getYearRecap, recapYear, viewerType, type YearRecap } from '@/lib/year-recap';

import { renderApp } from './helpers';

const mockBack = jest.fn();
const mockNavigate = jest.fn();
let mockReduced = false;
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, dismissTo: mockNavigate, canGoBack: () => true }),
  useLocalSearchParams: () => ({ year: '2026' }),
  useFocusEffect: () => {},
  Stack: { Screen: () => null },
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  default: jest.requireActual('react-native-reanimated').default,
  useReducedMotion: () => mockReduced,
}));
jest.mock('@/lib/haptics');
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(() => Promise.resolve('file:///card.jpg')) }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@/lib/year-recap', () => ({ ...jest.requireActual('@/lib/year-recap'), getYearRecap: jest.fn() }));

const title = (n: number, over = {}) => ({
  title_id: `t${n}`, tmdb_id: n, media_type: 'movie' as const, title: `Movie ${n}`, poster_path: `/p${n}.jpg`, ...over,
});
const year: YearRecap = {
  year: 2026, minutes: 18720, episodes: 312, movies: 48, titles: 60, rated_titles: 20, streak: 9,
  months: [10, 20, 30, 5, 5, 5, 90, 5, 5, 5, 5, 5],
  movie_list: Array.from({ length: 30 }, (_, i) => title(i + 1)),
  shows: [{ ...title(101, { media_type: 'tv', title: 'Severance' }), episodes: 62 }, { ...title(102, { media_type: 'tv', title: 'Dark' }), episodes: 26 }],
  rated: [{ ...title(1), value: 10 }, { ...title(2), value: 9 }],
  genres: [{ name: 'Drama', count: 30 }, { name: 'Crime', count: 12 }],
  popular: [{ ...title(1), seen: true }, { ...title(9), seen: false }, { ...title(10), seen: false }],
};
const nothing: YearRecap = {
  ...year, minutes: 0, episodes: 0, movies: 0, titles: 0, rated_titles: 0, streak: 0,
  months: Array(12).fill(0), movie_list: [], shows: [], rated: [], genres: [],
};

const open = async (data = year) => {
  jest.mocked(getYearRecap).mockResolvedValue(data);
  renderApp(<RecapScreen />);
  await screen.findByTestId('recap-card');
};
const card = () => screen.getByTestId('recap-card').props.accessibilityLabel as string;
/** A touch on the story, from one point to another. */
const touch = (from: [number, number], to = from, held = 50) => {
  const at = ([pageX, pageY]: [number, number]) => ({ nativeEvent: { pageX, pageY } });
  fireEvent(screen.getByTestId('recap-card'), 'responderGrant', at(from));
  act(() => jest.advanceTimersByTime(held));
  fireEvent(screen.getByTestId('recap-card'), 'responderRelease', at(to));
};
const next = () => touch([600, 600]);

beforeEach(() => {
  jest.useFakeTimers();
  mockReduced = true;
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

it('tells the year in order, with the numbers the server counted', async () => {
  await open();
  const story = [card()];
  while (!screen.queryByText('Replay')) {
    next();
    story.push(card());
  }
  expect(story).toEqual([
    'Your 2026 in movies and TV',
    '312 hours watched. That’s 13 full days. 48 movies and 312 episodes.',
    '48 movies this year, among them Movie 1, Movie 2 and Movie 3.',
    'The show you watched most: Severance, 62 episodes. Then Dark, 26 episodes.',
    'Your highest rated: Movie 1, 10 out of 10. Movie 2, 9 out of 10.',
    'Your top genres: Drama, 30 titles. Crime, 12 titles.',
    'July was your biggest month. Your longest streak: 9 days.',
    'Popular on WatchBuddy in 2026: Movie 1, Movie 9, Movie 10. You watched 1 of them.',
    'You’re a Marathoner. You watched 62 episodes of Severance.',
    'Your 2026: 312 hours, 48 movies, 312 episodes. Top show Severance. Top movie Movie 1. Top genre Drama. You’re a Marathoner.',
  ]);
});

it('leaves out what a quiet year has nothing to say about', async () => {
  await open(nothing);
  expect(card()).toBe('2026 on WatchBuddy');
  next();
  expect(card()).toMatch(/^Popular on WatchBuddy in 2026/);
  next();
  expect(card()).toBe('Your 2027 starts now. Log what you watch and your year will be here.');
  fireEvent.press(screen.getByText('Log something'));
  expect(mockNavigate).toHaveBeenCalledWith('/explore');
});

it('goes back on the left, by swipe both ways, and closes with a pull down or ×', async () => {
  await open();
  const first = card();
  next();
  const second = card();
  touch([40, 600]);
  expect(card()).toBe(first);
  touch([40, 600]); // nothing before the first
  expect(card()).toBe(first);
  touch([500, 600], [300, 610]);
  expect(card()).toBe(second);
  touch([300, 600], [500, 610]);
  expect(card()).toBe(first);
  touch([300, 300], [310, 500]);
  expect(mockBack).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('Close'));
  expect(mockBack).toHaveBeenCalledTimes(2);
});

it('moves on by itself, waits while held, and stops on the last card', async () => {
  mockReduced = false;
  await open();
  const first = card();
  act(() => jest.advanceTimersByTime(5000));
  touch([600, 600], [600, 600], 20000); // held: reading, not skipping
  expect(card()).toBe(first);
  act(() => jest.advanceTimersByTime(1500));
  expect(card()).toBe(first);
  act(() => jest.advanceTimersByTime(1500));
  expect(card()).not.toBe(first);
  for (let i = 0; i < 20; i++) act(() => jest.advanceTimersByTime(8000));
  expect(card()).toMatch(/^Your 2026: /);
});

it('stays still with reduced motion', async () => {
  await open();
  const first = card();
  act(() => jest.advanceTimersByTime(60000));
  expect(card()).toBe(first);
});

it('gives a screen reader next and previous', async () => {
  await open();
  const first = card();
  const go = (actionName: string) => fireEvent(screen.getByTestId('recap-card'), 'accessibilityAction', { nativeEvent: { actionName } });
  go('increment');
  expect(card()).not.toBe(first);
  go('decrement');
  expect(card()).toBe(first);
});

it('shares the card as a picture, and says so when it can’t', async () => {
  await open();
  fireEvent.press(screen.getByLabelText('Share this card'));
  await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///card.jpg', expect.objectContaining({ mimeType: 'image/jpeg' })));
  jest.mocked(Sharing.shareAsync).mockRejectedValueOnce(new Error('no'));
  await act(async () => {});
  fireEvent.press(screen.getByLabelText('Share this card'));
  await waitFor(() => expect(hapticFailure).toHaveBeenCalled());
});

it('waits for a card to finish arriving before taking its picture', async () => {
  await open();
  next();
  fireEvent.press(screen.getByLabelText('Share this card'));
  await act(() => jest.advanceTimersByTimeAsync(1500));
  expect(captureRef).not.toHaveBeenCalled(); // the number is still counting
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(captureRef).toHaveBeenCalledTimes(1);
});

it('stays open when the year comes back with fewer cards', async () => {
  await open();
  while (!screen.queryByText('Replay')) next();
  jest.mocked(getYearRecap).mockResolvedValue({ ...year, popular: [], genres: [] });
  await act(async () => {
    focusManager.setFocused(false);
    jest.advanceTimersByTime(120_000);
    focusManager.setFocused(true);
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(getYearRecap).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Replay')).toBeTruthy(); // the last card there is now
  focusManager.setFocused(undefined);
});

it('offers another try when the year can’t load', async () => {
  jest.mocked(getYearRecap).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(year);
  renderApp(<RecapScreen />);
  fireEvent.press(await screen.findByText('Try again'));
  await screen.findByTestId('recap-card');
});

it('looks back at last year in January, at this one before', () => {
  expect(recapYear(new Date(2027, 0, 1))).toBe(2026);
  expect(recapYear(new Date(2026, 11, 31))).toBe(2026);
});

it('names the kind of viewer from the numbers', () => {
  const type = (over: Partial<YearRecap>) => viewerType({ ...year, shows: [], ...over })?.name;
  expect(type({ titles: 4 })).toBeUndefined(); // too little to say
  expect(type({ rated_titles: 50 })).toBe('Critic');
  expect(type({ titles: 60, movies: 50 })).toBe('Film Buff');
  expect(type({ titles: 60, movies: 10 })).toBe('Series Regular');
  expect(type({ titles: 60, movies: 30 })).toBe('All-Rounder');
});

it('refuses a malformed answer before it reaches the cache', () => {
  expect(parseYearRecap(year)).toBe(year);
  expect(() => parseYearRecap({ ...year, months: [1] })).toThrow(/months/);
  expect(() => parseYearRecap({ ...year, popular: [{}] })).toThrow(/popular/);
  expect(() => parseYearRecap(null)).toThrow();
});
