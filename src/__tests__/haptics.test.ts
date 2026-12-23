import * as Haptics from 'expo-haptics';

jest.mock('expo-haptics', () => ({
  ...jest.requireActual('expo-haptics'),
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
}));

function load(os: 'ios' | 'android') {
  let mod!: typeof import('@/lib/haptics');
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: os } }));
    jest.doMock('expo-haptics', () => Haptics);
    mod = jest.requireActual('@/lib/haptics');
  });
  return mod;
}

const EVERY = ['hapticTick', 'hapticHold', 'hapticToggle', 'hapticSuccess', 'hapticUndo', 'hapticFailure'] as const;

afterEach(() => {
  jest.clearAllMocks();
});

describe.each(EVERY)('%s', (name) => {
  it('buzzes on Android with a semantic effect', () => {
    load('android')[name](true);
    expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledTimes(1);
  });

  it('buzzes on iOS with a UIKit generator', () => {
    load('ios')[name](true);
    const calls = [Haptics.selectionAsync, Haptics.impactAsync, Haptics.notificationAsync]
      .map((f) => jest.mocked(f as () => Promise<void>).mock.calls.length)
      .reduce((a, b) => a + b, 0);
    expect(calls).toBe(1);
    expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();
  });
});

it('never throws when the native module is missing', () => {
  jest.mocked(Haptics.selectionAsync).mockImplementationOnce(() => {
    throw new Error('no native module');
  });
  expect(() => load('ios').hapticTick()).not.toThrow();
});
