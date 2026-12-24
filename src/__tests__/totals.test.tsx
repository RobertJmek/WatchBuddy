import { fireEvent, screen } from '@testing-library/react-native';

import { FollowCounts, Totals } from '@/components/totals';

import { renderApp } from './helpers';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

it('counts one follower in the singular, and opens the list', () => {
  renderApp(<FollowCounts userId="u1" followers={1} following={2} />);
  fireEvent.press(screen.getByLabelText('1 follower'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/user/[id]/followers', params: { id: 'u1' } });
  fireEvent.press(screen.getByLabelText('Following 2 people'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/user/[id]/following', params: { id: 'u1' } });
});

it('reads each total as one phrase', () => {
  renderApp(<Totals items={['2 days watched', '1 movie']} />);
  expect(screen.getByLabelText('2 days watched')).toBeTruthy();
  expect(screen.getByLabelText('1 movie')).toBeTruthy();
});
