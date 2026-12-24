import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState } from 'react';
import { Appearance, useColorScheme as useSystemScheme } from 'react-native';

/**
 * User-chosen theme preference, persisted across launches.
 *
 * 'system' defers to the OS (the default). 'light'/'dark' pin the app via
 * RN's Appearance.setColorScheme(), for what the OS draws (keyboard, alerts).
 *
 * The app's own colours come from `scheme` below, never from RN's
 * useColorScheme(): that one waits for an iOS event, and iOS sends none when it
 * believes nothing changed, which left half a screen in the old theme.
 */
export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'WATCHBUDDY_THEME_PREF';
const CYCLE: ThemePreference[] = ['light', 'dark', 'system'];

function apply(pref: ThemePreference) {
  // 'unspecified' hands control back to the OS (RN 0.85 has no null overload).
  Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
}

type ThemePreferenceValue = {
  pref: ThemePreference;
  /** The one answer every component colours itself by. */
  scheme: 'light' | 'dark';
  loaded: boolean;
  cycle: () => void;
};

const ThemePreferenceContext = createContext<ThemePreferenceValue | undefined>(
  undefined,
);

export function ThemePreferenceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [pref, setPref] = useState<ThemePreference>('system');
  const [loaded, setLoaded] = useState(false);
  const system = useSystemScheme() === 'dark' ? 'dark' : 'light';
  const scheme = pref === 'system' ? system : pref;

  // Load the saved preference once and apply it BEFORE flipping `loaded`, so
  // the gated first paint already reflects the right scheme (no flash).
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        const value: ThemePreference =
          stored === 'light' || stored === 'dark' || stored === 'system'
            ? stored
            : 'system';
        apply(value);
        setPref(value);
      })
      .finally(() => setLoaded(true));
  }, []);

  function cycle() {
    const next = CYCLE[(CYCLE.indexOf(pref) + 1) % CYCLE.length];
    // Before the render, so 'system' reads the OS and not the theme being left.
    apply(next);
    setPref(next);
    AsyncStorage.setItem(STORAGE_KEY, next);
  }

  return (
    <ThemePreferenceContext.Provider value={{ pref, scheme, loaded, cycle }}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

export function useThemePreference() {
  const ctx = useContext(ThemePreferenceContext);
  if (!ctx) {
    throw new Error(
      'useThemePreference must be used within a ThemePreferenceProvider',
    );
  }
  return ctx;
}

/** The scheme in force. Outside the provider (a component test) it is the OS's. */
export function useColorScheme() {
  const system = useSystemScheme() === 'dark' ? 'dark' : 'light';
  return useContext(ThemePreferenceContext)?.scheme ?? system;
}
