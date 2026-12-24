import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { memo } from 'react';
import { Appearance, Text } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { ThemePreferenceProvider, useThemePreference } from '@/lib/theme-preference';

/** Nothing but the theme itself can re-render it, like most of a real screen. */
const Still = memo(function Still() {
  return <ThemedText>Statistics</ThemedText>;
});

function Switch() {
  const { pref, cycle } = useThemePreference();
  return (
    <>
      <Text onPress={cycle}>Theme</Text>
      <Text>{pref}</Text>
    </>
  );
}

const color = () => screen.getByText('Statistics').props.style[0].color;

// iOS announces a theme change only when it thinks there is one. A missed
// announcement once left dark text on light pages.
it('recolours everything on a switch, even when iOS announces nothing', async () => {
  let os: 'light' | 'dark' = 'light';
  jest.spyOn(Appearance, 'getColorScheme').mockImplementation(() => os);
  jest.spyOn(Appearance, 'addChangeListener').mockReturnValue({ remove() {} } as never);
  jest.spyOn(Appearance, 'setColorScheme').mockImplementation((scheme) => {
    os = scheme === 'dark' ? 'dark' : 'light';
  });
  render(
    <ThemePreferenceProvider>
      <Still />
      <Switch />
    </ThemePreferenceProvider>,
  );
  await act(async () => {});
  for (const [pref, scheme] of [
    ['light', 'light'],
    ['dark', 'dark'],
    ['system', 'light'],
  ] as const) {
    fireEvent.press(screen.getByText('Theme'));
    screen.getByText(pref);
    expect(color()).toBe(Colors[scheme].text);
  }
});
