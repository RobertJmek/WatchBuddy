import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { SwipeToDismissRow } from '@/components/swipe-to-dismiss-row';
import { SwipeToLogRow } from '@/components/swipe-to-log-row';

import { renderApp } from './helpers';

jest.mock('@/components/title-menu', () => ({ setRowDragging: jest.fn() }));

// The test window is 750pt wide: 22% is 165, 45% is 337.
const swipe = (dx: number, end: typeof State.END | typeof State.CANCELLED = State.END) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('swipe-row'), [
      { state: State.BEGAN, translationX: 0 },
      { state: State.ACTIVE, translationX: dx / 2 },
      { translationX: dx, velocityX: 0 },
      { state: end, translationX: dx, velocityX: 0 },
    ]),
  );

function logRow(props: { longLog?: boolean; undo?: boolean } = {}) {
  const onLog = jest.fn();
  const onUndo = jest.fn();
  renderApp(
    <SwipeToLogRow onLog={onLog} onUndo={props.undo ? onUndo : undefined} logLabel="Log" longLog={props.longLog}>
      <Text>Row</Text>
    </SwipeToLogRow>,
  );
  expect(screen.getByText('Row')).toBeTruthy();
  return { onLog, onUndo };
}

it('swiping right past the threshold logs once', async () => {
  const { onLog } = logRow();
  await swipe(200);
  expect(onLog).toHaveBeenCalledTimes(1);
});

it('a short swipe does nothing', async () => {
  const { onLog } = logRow();
  await swipe(100);
  expect(onLog).not.toHaveBeenCalled();
});

it('a whole series needs the long swipe', async () => {
  const { onLog } = logRow({ longLog: true });
  await swipe(200);
  expect(onLog).not.toHaveBeenCalled();
  await swipe(400);
  expect(onLog).toHaveBeenCalledTimes(1);
});

it('swiping left undoes, only when there is something to undo', async () => {
  const { onLog, onUndo } = logRow({ undo: true });
  await swipe(-200);
  expect(onUndo).toHaveBeenCalledTimes(1);
  expect(onLog).not.toHaveBeenCalled();
});

it('a cancelled swipe never commits', async () => {
  const { onLog } = logRow();
  await swipe(300, State.CANCELLED);
  expect(onLog).not.toHaveBeenCalled();
});

it('swiping a feed row right dismisses it', async () => {
  const onDismiss = jest.fn();
  renderApp(
    <SwipeToDismissRow onDismiss={onDismiss}>
      <Text>Row</Text>
    </SwipeToDismissRow>,
  );
  await swipe(200);
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
