import { act, screen } from '@testing-library/react-native';
import { Keyboard, Text, View } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { CardHold, TitleMenuHost } from '@/components/title-menu';
import { hapticHold, hapticTick } from '@/lib/haptics';

import { renderApp } from './helpers';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/haptics');

const edit = jest.fn();
const remove = jest.fn();

/** A card 400pt wide at (0, 100), 80pt tall, in Jest's 750 × 1334 window. */
function open() {
  // The host view's own measuring is a stub under Jest.
  jest.spyOn(View.prototype as never, 'measureInWindow' as never).mockImplementation(((
    done: (...r: number[]) => void,
  ) => done(0, 100, 400, 80)) as never);
  renderApp(
    <>
      <CardHold
        actions={[
          { label: 'Edit', run: edit },
          { label: 'Delete', destructive: true, run: remove },
        ]}>
        <Text>A review</Text>
      </CardHold>
      <TitleMenuHost />
    </>,
  );
}
/** Holds at the card's middle, slides through the points, lets go on the last. */
const hold = (...to: [number, number][]) => {
  const at = ([absoluteX, absoluteY]: [number, number]) => ({ absoluteX, absoluteY, x: 100, y: 40 });
  act(() =>
    fireGestureHandler(getByGestureTestId('hold'), [
      { state: State.BEGAN, ...at([100, 140]) },
      { state: State.ACTIVE, ...at([100, 140]) },
      ...to.map(at),
      { state: State.END, ...at(to.at(-1) ?? [100, 140]) },
    ]),
  );
};
afterEach(() => jest.clearAllMocks());

// The menu starts 12pt under the card (y 192) with 6pt of padding; rows are 52pt.
it('sliding onto a choice and letting go runs it', () => {
  open();
  hold([100, 145], [100, 222], [100, 275]);
  expect(hapticHold).toHaveBeenCalledTimes(1);
  expect(hapticTick).toHaveBeenCalledTimes(2); // Edit, then Delete
  expect(remove).toHaveBeenCalledTimes(1);
  expect(edit).not.toHaveBeenCalled();
});

it('puts the keyboard away, so it never covers the menu', () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  open();
  hold();
  expect(dismiss).toHaveBeenCalled();
});

it('letting go without moving, or past the menu, chooses nothing', () => {
  open();
  hold();
  expect(screen.getByText('Delete')).toBeTruthy(); // it did open
  hold([100, 222], [100, 900]);
  expect(edit).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});
