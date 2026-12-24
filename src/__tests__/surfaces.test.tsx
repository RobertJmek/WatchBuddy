import { fireEvent, render, screen } from '@testing-library/react-native';
import { Switch, Text } from 'react-native';

import { Group, GroupRow } from '@/components/group';
import { Sheet } from '@/components/sheet';

describe('a sheet', () => {
  it('closes from outside, and what it holds stays reachable', () => {
    const onClose = jest.fn();
    render(
      <Sheet visible onClose={onClose} closeLabel="Close filters">
        <Text accessibilityRole="button">Apply</Text>
      </Sheet>,
    );
    const outside = screen.getByLabelText('Close filters');
    fireEvent.press(outside);
    expect(onClose).toHaveBeenCalledTimes(1);
    // Inside the backdrop, a screen reader would see one single button.
    expect(outside.findAllByType(Text)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Apply' })).toBeTruthy();
  });
});

describe('a group of rows', () => {
  it('opens a row, unless it is busy', () => {
    const open = jest.fn();
    const { rerender } = render(<Group><GroupRow label="Export" onPress={open} /></Group>);
    fireEvent.press(screen.getByRole('button', { name: 'Export' }));
    expect(open).toHaveBeenCalledTimes(1);
    rerender(<Group><GroupRow label="Export" onPress={open} busy /></Group>);
    fireEvent.press(screen.getByRole('button', { name: 'Export' }));
    expect(open).toHaveBeenCalledTimes(1);
  });
  it('a row around a switch is not a button', () => {
    render(<Group><GroupRow label="Likes" trailing={<Switch accessibilityLabel="Likes" />} /></Group>);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Likes' })).toBeTruthy();
  });
});
