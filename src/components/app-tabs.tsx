import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigator } from 'expo-router';
import {
  TabList,
  type TabListProps,
  TabTrigger,
  type TabTriggerSlotProps,
  Tabs,
} from 'expo-router/ui';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import PagerView, { type PagerViewProps } from 'react-native-pager-view';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useEvent,
  useSharedValue,
} from 'react-native-reanimated';

import { Glass } from '@/components/glass';
import { IconSymbol } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { Accent, Spacing, Type } from '@/constants/theme';
import { TAB_BAR_HEIGHT, useTabBarBottom } from '@/hooks/use-tab-bar-space';
import { useTheme } from '@/hooks/use-theme';
import { keys } from '@/lib/keys';
import { useAuth } from '@/lib/auth-context';
import { hapticTick } from '@/lib/haptics';
import { lensAt } from '@/lib/lens';
import { getUnreadCount, subscribeToNotifications } from '@/lib/notifications';
import { setAppBadge, syncPush } from '@/lib/push';
import { TabPagerProvider } from '@/lib/tab-pager';
import { emitTabReset } from '@/lib/tab-reset';

/**
 * The four tabs, swipeable. `NativeTabs` has no swipe primitive, so this is the
 * headless `Tabs` from `expo-router/ui` plus a `PagerView` holding all four tab
 * screens side by side: the pager owns the horizontal swipe and the navigation
 * state follows it (`onPageSelected` → `JUMP_TO`), while a tab press moves the
 * pager (`state.index` → `setPage`). The bar is ours (ADR 0023): it floats over
 * the pages on glass, and its lens is drawn from the pager's own scroll position
 * on the UI thread, so it follows the finger through a swipe (ADR 0041). Screens
 * pad their scrolling content by `useTabBarSpace()`.
 *
 * Every tab body owns horizontal gestures of its own — swipe-to-log rows in
 * Search, swipe-to-dismiss in the Feed, poster shelves everywhere. They win
 * over the page swipe by threshold: each activates well under ViewPager2's
 * 16dp paging slop, and RNGH's root view sees every touch before the pager
 * does. iOS has no such ordering between two UIKit scroll recognizers, which is
 * what `TabPagerProvider` is for (see `src/lib/tab-pager.tsx`).
 */

/**
 * The bar's order, left to right — and therefore the pager's. The navigator's
 * own `state.routes` is *not* in this order: expo-router sorts a tab
 * navigator's routes with `sortRoutes` (index and group routes first, then by
 * name length), which puts `(library)` before `feed`. The triggers below and
 * the pages in `PagedTabSlot` both follow this list, so a swipe reaches the
 * neighbour the bar shows.
 */
const TAB_ORDER = ['feed', '(library)', 'explore', 'profile'] as const;

const AnimatedPager = Animated.createAnimatedComponent(PagerView);

export default function AppTabs() {
  // Unread personal notifications badge the Feed tab (their home).
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { data: unread = 0, dataUpdatedAt } = useQuery({
    queryKey: keys.notifUnread(),
    queryFn: getUnreadCount,
    enabled: !!session,
    // Recounted on every return to the app (a cheap head count), so the icon
    // badge a push left behind is corrected at once.
    staleTime: 0,
  });
  // The icon badge mirrors the Feed badge (ADR 0039). On every fetch, not only
  // on a change: a push sets the icon's number behind the app's back, and the
  // count refetches when the app comes to the foreground.
  useEffect(() => setAppBadge(unread), [unread, dataUpdatedAt]);
  // Re-register this phone on every signed-in start; never prompts.
  useEffect(() => {
    if (session?.user.id) syncPush().catch(() => {});
  }, [session?.user.id]);
  useEffect(() => {
    const uid = session?.user.id;
    if (!uid) return;
    return subscribeToNotifications(uid, () => {
      queryClient.invalidateQueries({ queryKey: keys.notifUnread() });
    });
  }, [session?.user.id, queryClient]);

  /** The pager's position, 0 to 3, fractional while it moves. */
  const position = useSharedValue(1);

  return (
    <Tabs>
      <PagedTabSlot position={position} />
      <TabList asChild>
        <TabBar position={position}>
          <TabTrigger name="feed" href="/feed" asChild>
            <TabButton
              label="Feed"
              icon={(color) => (
                <IconSymbol name="rectangle.stack.fill" size={22} tintColor={color} />
              )}
              badge={unread}
              badgeNoun="unread notifications"
            />
          </TabTrigger>
          {/* `onPress` runs before the switch, on every press — including a
              re-press of the focused tab, which is the one tab-reset reacts to. */}
          <TabTrigger
            name="(library)"
            href="/"
            asChild
            onPress={() => emitTabReset('library')}>
            <TabButton
              label="Library"
              icon={(color) => (
                <IconSymbol name="books.vertical" size={22} tintColor={color} />
              )}
            />
          </TabTrigger>
          <TabTrigger
            name="explore"
            href="/explore"
            asChild
            onPress={() => emitTabReset('explore')}>
            <TabButton
              label="Search"
              icon={(color) => (
                <IconSymbol name="magnifyingglass" size={22} tintColor={color} />
              )}
            />
          </TabTrigger>
          <TabTrigger name="profile" href="/profile" asChild>
            <TabButton
              label="Profile"
              icon={(color) => (
                <IconSymbol name="person.crop.circle" size={22} tintColor={color} />
              )}
            />
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  );
}

/**
 * All tab screens mounted side by side in a pager, in `TAB_ORDER`. Replaces
 * `TabSlot`, which renders only the focused one (the rest `display: none`).
 * A page that is swiped to is not "focused" until the pager settles and
 * dispatches the jump, so `useIsFocused` inside a screen (the Feed badge)
 * still keys on the navigation state, not on what is visible mid-drag.
 *
 * A pager position and a route index are two different numbers here (see
 * `TAB_ORDER`), translated by `pageOf` / `pages[position]` on the way in and
 * out. `settled` holds a pager position.
 */
function PagedTabSlot({ position }: { position: SharedValue<number> }) {
  const { state, navigation, descriptors } = Navigator.useContext();
  const pager = useRef<PagerView>(null);

  // The routes in bar order; one that isn't registered simply has no page.
  const pages = useMemo(
    () =>
      TAB_ORDER.map((name) => state.routes.find((r) => r.name === name)).filter(
        (r) => r !== undefined,
      ),
    [state.routes],
  );
  const pageOf = useCallback(
    (routeIndex: number) =>
      pages.findIndex((r) => r.key === state.routes[routeIndex]?.key),
    [pages, state.routes],
  );
  const page = pageOf(state.index);

  // Where the lens starts. After that only the pager's scroll moves it.
  const [firstPage] = useState(page);
  useEffect(() => position.set(Math.max(firstPage, 0)), [position, firstPage]);
  const onPageScroll = useEvent<{ position: number; offset: number }>(
    (e) => {
      'worklet';
      position.set(e.position + e.offset);
    },
    ['onPageScroll'],
  );

  // The pager reports the page it settled on even when we asked for it, so
  // this ref is what stops a tab press from dispatching a second jump.
  const settled = useRef(page);

  // One tick per real tab change. A press and a swipe both end up here; a
  // re-press of the focused tab (a reset, not a change) and the first render
  // don't.
  const ticked = useRef(page);
  useEffect(() => {
    if (ticked.current === page) return;
    ticked.current = page;
    hapticTick();
  }, [page]);

  // Tab press (or any other navigation) → pager follows.
  useEffect(() => {
    if (page < 0 || settled.current === page) return;
    settled.current = page;
    pager.current?.setPage(page);
  }, [page]);

  const onPageSelected = useCallback<NonNullable<PagerViewProps['onPageSelected']>>(
    (e) => {
      const position = e.nativeEvent.position;
      if (settled.current === position) return;
      settled.current = position;
      const route = pages[position];
      if (!route || state.routes[state.index]?.key === route.key) return;
      // The same action `TabTrigger` dispatches when it has no trigger config.
      navigation.dispatch({ type: 'JUMP_TO', payload: { name: route.name } });
    },
    [navigation, pages, state],
  );

  // The pager's own scroll, as a handler a JS pan inside a page can name — see
  // `src/lib/tab-pager.tsx`. Built once: a new gesture object per render would
  // re-attach the detector on every badge update.
  const native = useMemo(() => Gesture.Native(), []);
  const tabPager = useMemo(
    () => ({
      native,
      setScrollEnabled: (enabled: boolean) => pager.current?.setScrollEnabled(enabled),
    }),
    [native],
  );

  return (
    <TabPagerProvider value={tabPager}>
      <GestureDetector gesture={native}>
        <AnimatedPager
          ref={pager}
          style={styles.pager}
          initialPage={Math.max(page, 0)}
          // Keep all four pages attached. The default lets the pager detach
          // off-screen pages, and the Library page hosts a native Stack —
          // re-attaching one is not a path worth discovering on device. It
          // also matches what NativeTabs did: every tab stayed mounted, so
          // Feed offsets and Search state survive a round trip.
          offscreenPageLimit={3}
          overdrag={false}
          keyboardDismissMode="on-drag"
          onPageScroll={onPageScroll as never}
          onPageSelected={onPageSelected}>
          {pages.map((route) => (
            <View key={route.key} style={styles.page}>
              {descriptors[route.key].render()}
            </View>
          ))}
        </AnimatedPager>
      </GestureDetector>
    </TabPagerProvider>
  );
}

function TabBar({
  children,
  position,
  // `TabList` hands down an in-flow row; the bar floats and lays itself out.
  style: _style,
  ...props
}: TabListProps & { position: SharedValue<number> }) {
  const c = useTheme();
  const bottom = useTabBarBottom();
  const stop = useSharedValue(0);
  const onLayout = (e: LayoutChangeEvent) => {
    stop.value = e.nativeEvent.layout.width / TAB_ORDER.length;
  };
  const lens = useAnimatedStyle(() => {
    const { left, width } = lensAt(position.value, stop.value);
    return { width, transform: [{ translateX: left }] };
  });
  return (
    <View pointerEvents="box-none" style={[styles.float, { bottom }]}>
      <Glass style={styles.bar}>
        <View {...props} accessibilityRole="tablist" style={styles.row} onLayout={onLayout}>
          <Animated.View
            pointerEvents="none"
            style={[styles.lens, { backgroundColor: c.lens }, lens]}
          />
          {children}
        </View>
      </Glass>
    </View>
  );
}

type TabButtonProps = TabTriggerSlotProps & {
  label: string;
  icon: (color: string) => ReactNode;
  badge?: number;
  /** Spoken after the badge count — the caller names the thing (ADR 0018). */
  badgeNoun?: string;
};

function TabButton({
  label,
  icon,
  badge = 0,
  badgeNoun,
  isFocused,
  // `TabTrigger` hands down a row-direction style meant for its own
  // Pressable; the button lays itself out.
  style: _style,
  ...props
}: TabButtonProps) {
  const c = useTheme();
  const color = isFocused ? c.tint : c.text;
  const spoken = badge > 0 && badgeNoun ? `${label}, ${badge} ${badgeNoun}` : label;
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={spoken}
      accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
      <View>
        {icon(color)}
        {badge > 0 && (
          <View style={[styles.badge, { backgroundColor: Accent }]}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : String(badge)}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

const BAR_INSET = 4;

const styles = StyleSheet.create({
  pager: { flex: 1 },
  page: { flex: 1 },
  float: { position: 'absolute', left: Spacing.three + 4, right: Spacing.three + 4 },
  bar: {
    height: TAB_BAR_HEIGHT,
    borderRadius: TAB_BAR_HEIGHT / 2,
    padding: BAR_INSET,
    boxShadow: '0px 8px 24px rgba(0,0,0,0.22)',
  },
  row: { flex: 1, flexDirection: 'row' },
  lens: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: TAB_BAR_HEIGHT / 2 - BAR_INSET,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pressed: { opacity: 0.6 },
  label: { fontFamily: Type.medium, fontSize: 11 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontFamily: Type.bold, fontSize: 10 },
});
