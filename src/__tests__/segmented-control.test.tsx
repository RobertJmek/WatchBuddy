import { fireEvent, render, screen } from '@testing-library/react-native';

import { SegmentedControl } from '@/components/segmented-control';
import { hapticToggle } from '@/lib/haptics';

jest.mock('@/lib/haptics');

const segments = [
  { key: 'activity' as const, label: 'Activity' },
  { key: 'notifications' as const, label: 'Notifications', count: 3, countLabel: '3 unread' },
];

it('switches with a haptic, and does nothing on the segment already shown', () => {
  const onChange = jest.fn();
  render(<SegmentedControl segments={segments} value="activity" onChange={onChange} />);
  fireEvent.press(screen.getByRole('tab', { name: 'Activity' }));
  expect(onChange).not.toHaveBeenCalled();
  expect(hapticToggle).not.toHaveBeenCalled();
  fireEvent.press(screen.getByRole('tab', { name: 'Notifications, 3 unread' }));
  expect(onChange).toHaveBeenCalledWith('notifications');
  expect(hapticToggle).toHaveBeenCalledTimes(1);
});

it('says which segment is selected', () => {
  render(<SegmentedControl segments={segments} value="notifications" onChange={() => {}} />);
  expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(/Notifications/);
});
