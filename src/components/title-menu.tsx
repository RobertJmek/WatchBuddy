import { useQuery, useQueryClient } from '@tanstack/react-query';
import { requireOptionalNativeModule } from 'expo';
import { BlurTargetView, BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { createRef, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Platform,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MenuAction } from '@/components/action-menu';
import { IconSymbol } from '@/components/icon-symbol';
import { ThemedText } from '@/components/themed-text';
import { seriesPassesOptions, type Passes } from '@/components/tv-watch-bar';
import { Accent, AccentText, PlaceholderBg, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import {
  hapticFailure,
  hapticHold,
  hapticSuccess,
  hapticTick,
  hapticToggle,
} from '@/lib/haptics';
import { invalidateWatches, keys } from '@/lib/keys';
import { markTipDone } from '@/lib/onboarding';
import {
  getFavorite,
  getLibrary,
  getLibraryStatus,
  LIBRARY_STATUSES,
  removeFromLibrary,
  setFavorite,
  setLibraryStatus,
  type LibraryStatus,
  type MyLibraryEntry,
} from '@/lib/library';
import { openTitle, type TitleRef } from '@/lib/navigation';
import { imageUrl, titleQueryOptions } from '@/lib/tmdb';
import { logTitleWatch } from '@/lib/use-search-log';
import { ensureWatched, getMovieWatches, type MovieWatch } from '@/lib/watches';

/** How long a finger rests on a title before it lifts. */
const HOLD_MS = 350;
/** The lifted poster. */
const POSTER_W = 128;
const POSTER_H = 192;
const MENU_W = 296;
const ROW_H = 52;
/** The menu's own padding: rows sit inset, so the lit one reads as a pill. */
const MENU_PAD = 6;
const GAP = 12;
/** Rows the menu has from the moment it opens: `useActions` always returns these. */
const ROWS = 5;
/** The second block: every Library status but Watchlist (that one is a row), side by side. */
const STATUSES = LIBRARY_STATUSES.filter((x) => x.value !== 'watchlist');
const STATUS_H = 44;
const BLOCK_GAP = 8;
const MENU_H = ROW_H * ROWS + MENU_PAD * 2;
const STATUS_TOP = MENU_H + BLOCK_GAP;
const STATUS_BLOCK_H = STATUS_H + MENU_PAD * 2;
const CELL_W = (MENU_W - MENU_PAD * 2) / STATUSES.length;
/**
 * A binary built before expo-blur was added has no blur view, and rendering
 * one there is a red screen. Those builds get a plain dim instead.
 */
const CAN_BLUR =
  requireOptionalNativeModule('ExpoBlur') != null &&
  // Android blurs in real time only from 12 on; older ones get the plain dim too.
  !(Platform.OS === 'android' && Platform.Version < 31);
/**
 * iOS blurs whatever is behind a BlurView. Android blurs one named view, and
 * without it a BlurView is only a wash of colour: the root layout wraps the
 * navigator in `TitleMenuPage`, and every blur here points at it.
 */
const page = createRef<View>();
const BLUR =
  Platform.OS === 'android'
    ? ({ blurTarget: page, blurMethod: 'dimezisBlurView' } as const)
    : {};
const EDGE = Spacing.three;
/** How far outside the menu's sides the finger still counts as on a row. */
const SIDE_SLOP = 24;
/**
 * The finger has to travel this far before any row can light. The menu may open
 * under the finger, and letting go without moving must never choose anything.
 */
const ARM_DISTANCE = 24;
/** The chosen row stays lit this long before everything settles back. */
const CONFIRM_MS = 140;
const CLOSE_MS = 180;

type Rect = { x: number; y: number; width: number; height: number };

/** What a held title needs: where it goes, and the poster that lifts. */
type HeldTitle = TitleRef & { posterPath: string | null };

type Options = {
  /** The screen's own log (Search keeps its ✓ and swipe-left undo this way). */
  onLog?: () => void;
};

/**
 * One choice in the hold menu. To add a row, add an entry in `useActions`
 * before the statuses (and count it in `ROWS`): the menu sizes itself and
 * hit-tests from the list. The status cells come last and carry no icon.
 */
type Action = MenuAction & {
  /** Small text at the row's far end (how often the title was watched). */
  detail?: string;
  /** A status cell: this is the title's status right now. */
  current?: boolean;
};

/** What the finger is on: a title, or a card that brings its own choices. */
type Held =
  | { title: HeldTitle; options: Options }
  | { title?: undefined; actions: MenuAction[]; preview: ReactNode };

type Host = {
  open: (held: Held, source: Rect) => void;
  move: (x: number, y: number) => void;
  /** The finger left the screen: choose the lit row, or settle back. */
  end: () => void;
};

let host: Host | null = null;

// The gesture's callbacks go through these and never name `host` themselves:
// a gesture callback keeps the values it closed over when it was created, and
// a poster in a memoized list is created before the host has mounted.
//
// Where the box is comes from the touch itself (finger on screen minus finger
// in the box), the same coordinates the rows are hit-tested in. Android's
// measureInWindow can leave the status bar out, and the poster then lifted
// from a spot above the real one: it jumped. Only the size is measured.
// Set while a swipe row (`swipe-row.tsx`) is being dragged. On iOS the hold's
// timer can still fire once the row has taken the touch, and the menu would
// open in the middle of a swipe with no release to close it (#148).
let rowDragging = false;
export function setRowDragging(value: boolean) {
  rowDragging = value;
}

function holdStart(box: View | null, held: Held, x: number, y: number) {
  if (rowDragging || (!held.title && held.actions.length === 0)) return;
  // The menu is laid out on the whole screen; an open keyboard would cover it.
  Keyboard.dismiss();
  box?.measureInWindow((_x, _y, width, height) =>
    host?.open(held, { x, y, width, height }),
  );
}
function holdMove(x: number, y: number) {
  host?.move(x, y);
}
function holdEnd() {
  host?.end();
}

/**
 * Wraps a poster or a title row. Hold it and the poster lifts out of a blurred
 * page with its menu underneath; slide onto an option and let go to choose it,
 * or let go anywhere else to settle back. One continuous touch.
 *
 * The pan only activates after the hold, so a tap still reaches the child and
 * a scroll that starts sooner still wins.
 */
export function TitleHold({
  title,
  onLog,
  children,
}: { title: HeldTitle; children: ReactNode } & Options) {
  return <Hold held={{ title, options: { onLog } }}>{children}</Hold>;
}

/**
 * The same hold for a card with its own choices (a review, a reply): the card
 * itself lifts. A screen reader can't hold and slide, so the card's Pressable
 * also takes `a11yActions(actions)`.
 */
export function CardHold({
  actions,
  children,
}: {
  actions: MenuAction[];
  children: ReactNode;
}) {
  return <Hold held={{ actions, preview: children }}>{children}</Hold>;
}

export const a11yActions = (actions: MenuAction[]) => ({
  accessibilityActions: actions.map(({ label }) => ({ name: label, label })),
  onAccessibilityAction: (e: AccessibilityActionEvent) =>
    actions.find((a) => a.label === e.nativeEvent.actionName)?.run(),
});

function Hold({ held, children }: { held: Held; children: ReactNode }) {
  const box = useRef<View>(null);

  // Rebuilt each render (the compiler memoizes it while the props hold still);
  // GestureDetector re-attaches the callbacks, not the native handler.
  /* eslint-disable react-hooks/refs -- the ref is read when the hold fires,
     in a gesture callback, never while rendering. */
  const gesture = Gesture.Pan()
    .runOnJS(true)
    .withTestId('hold')
    .activateAfterLongPress(HOLD_MS)
    // Only the hold may activate this pan. Without a distance criterion, iOS
    // lets the underlying UIPanGestureRecognizer begin on its own after ~10pt,
    // which took the drag from a swipe row around the poster and could open the
    // menu at the end of a slow drag (#148).
    .minDistance(Number.MAX_SAFE_INTEGER)
    .onStart((e) => holdStart(box.current, held, e.absoluteX - e.x, e.absoluteY - e.y))
    .onUpdate((e) => holdMove(e.absoluteX, e.absoluteY))
    // Ended or cancelled, the finger is gone either way.
    .onFinalize(() => holdEnd());
  /* eslint-enable react-hooks/refs */

  return (
    <GestureDetector gesture={gesture}>
      <View ref={box} collapsable={false}>
        {children}
      </View>
    </GestureDetector>
  );
}

/** Wraps the navigator in the root layout: the page the hold menu blurs on Android. */
export function TitleMenuPage({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'android' || !CAN_BLUR) return children;
  return (
    <BlurTargetView ref={page} style={{ flex: 1 }}>
      {children}
    </BlurTargetView>
  );
}

/** Everything the open menu is made of, laid out once when the hold fires. */
type Open = Held & {
  /** What lifts: the poster, or the card at its own size. */
  size: { width: number; height: number };
  /** Rows in the first block, and the height of the whole menu. */
  rows: number;
  menuHeight: number;
  /** Where the lift starts from: the poster the finger is on. */
  from: Rect;
  lifted: { left: number; top: number };
  /**
   * `above`: the menu sits over the poster and reads bottom-up, so its first
   * row is still the one nearest the poster and the finger.
   */
  menu: { left: number; top: number; above: boolean };
};

/** The menu's rows for a title. Add an option here. */
function useActions(open: Open | null): Action[] {
  const queryClient = useQueryClient();
  // The Library list is already on the device (the Library tab keeps it, and
  // it is persisted), and it says what each title's status and heart are. The
  // rows read it first, so they are right from the frame the menu opens and
  // never change under the finger; the per-title queries below only confirm.
  // Read-only here: a hold never downloads the whole Library.
  const libraryQ = useQuery({
    queryKey: keys.library(),
    queryFn: getLibrary,
    enabled: false,
  });
  const titleQ = useQuery({
    ...titleQueryOptions(open?.title?.tmdbId ?? 0, open?.title?.mediaType ?? 'movie'),
    enabled: !!open?.title,
  });
  const titleId = open?.title ? titleQ.data?.title.id : undefined;
  const favQ = useQuery({
    queryKey: keys.favorite(titleId ?? ''),
    queryFn: () => getFavorite(titleId!),
    enabled: !!titleId,
  });
  const statusQ = useQuery({
    queryKey: keys.libraryStatus(titleId ?? ''),
    queryFn: () => getLibraryStatus(titleId!),
    enabled: !!titleId,
  });
  const isMovie = open?.title?.mediaType === 'movie';
  // The movie watch bar's own query, so a log from either shows in both.
  const watchesQ = useQuery({
    queryKey: keys.movieWatches(titleId ?? ''),
    queryFn: () => getMovieWatches(titleId!),
    enabled: !!titleId && isMovie,
  });
  const passesQ = useQuery({
    ...seriesPassesOptions(
      titleId ?? '',
      open?.title?.tmdbId ?? 0,
      titleQ.data?.seasons ?? [],
    ),
    enabled: !!titleId && !isMovie && (titleQ.data?.seasons.length ?? 0) > 0,
  });
  const router = useRouter();
  if (!open) return [];
  if (!open.title) return open.actions;
  const { title: held, options } = open;
  const mine = libraryQ.data?.find(
    (e) => e.title?.tmdb_id === held.tmdbId && e.title.media_type === held.mediaType,
  );
  // No list on the device yet: unknown until the queries answer.
  const local = libraryQ.data
    ? { favorite: mine?.is_favorite ?? false, status: mine?.status ?? null }
    : undefined;
  const favorite = favQ.data ?? local?.favorite;
  // null is an answer here (not in the Library), so no `??`.
  const status = statusQ.data !== undefined ? statusQ.data : local?.status;
  const watched = isMovie ? watchesQ.data?.length : passesQ.data?.passes;

  const { tmdbId, mediaType, name } = held;
  /**
   * Puts the title in `next` (null takes it out of the Library), optimistically.
   * Completed means watched (ADR 0024), as on the title page.
   */
  const setStatus = (pick: (was: LibraryStatus | null) => LibraryStatus | null) => {
    (async () => {
      const { title } = await queryClient.fetchQuery(
        titleQueryOptions(tmdbId, mediaType),
      );
      const key = keys.libraryStatus(title.id);
      const was = await queryClient.fetchQuery({
        queryKey: key,
        queryFn: () => getLibraryStatus(title.id),
      });
      const next = pick(was);
      if (next === was) return;
      hapticToggle(next !== null);
      queryClient.setQueryData(key, next); // optimistic
      try {
        if (next === null) await removeFromLibrary(title.id);
        else await setLibraryStatus(title.id, next);
        if (next === 'completed')
          await ensureWatched(
            { id: title.id, tmdbId, mediaType },
            { onlyIfUntouched: false },
          );
        refresh(title.id);
        queryClient.invalidateQueries({ queryKey: keys.favorite(title.id) });
      } catch (e) {
        queryClient.setQueryData(key, was);
        throw e;
      }
    })().catch(hapticFailure);
  };
  const refresh = (id: string) => {
    void invalidateWatches(queryClient);
    for (const queryKey of [
      keys.library(),
      keys.libraryStatus(id),
      keys.movieWatches(id),
    ]) {
      queryClient.invalidateQueries({ queryKey });
    }
  };

  return [
    {
      icon: 'plus',
      label: mediaType === 'tv' ? 'Log whole series' : 'Log watch',
      detail: watched ? `×${watched}` : undefined,
      run: () => {
        hapticSuccess();
        // A whole series takes seconds to write. Everything on screen that
        // the log changes moves now; the refetch that follows replaces it
        // with the truth, which on a failure is the state before.
        const { posterPath } = held;
        const viaScreen = !!options.onLog;
        queryClient
          .fetchQuery(titleQueryOptions(tmdbId, mediaType))
          .then(({ title }) => {
            const at = new Date().toISOString();
            queryClient.setQueryData(keys.libraryStatus(title.id), 'completed');
            // In the Library already: it changes shelf. Not yet (a title held in
            // Search or Hot): it joins Completed as a stand-in row.
            queryClient.setQueryData<MyLibraryEntry[]>(keys.library(), (list) =>
              !list
                ? list
                : list.some((e) => e.title?.id === title.id)
                  ? list.map((e) =>
                      e.title?.id === title.id ? { ...e, status: 'completed' } : e,
                    )
                  : [
                      {
                        id: `pending-${title.id}`,
                        status: 'completed',
                        is_favorite: false,
                        created_at: at,
                        title: {
                          id: title.id,
                          tmdb_id: tmdbId,
                          media_type: mediaType,
                          title: title.title,
                          poster_path: posterPath,
                          release_date: title.release_date,
                        },
                        genreIds: [],
                        myRating: null,
                      },
                      ...list,
                    ],
            );
            // Not through Search's own log: it never refreshes this key, and
            // the placeholder row would outlive the write.
            if (isMovie && !viaScreen)
              queryClient.setQueryData<MovieWatch[]>(keys.movieWatches(title.id), (w) => [
                { id: `pending-${at}`, watched_at: at },
                ...(w ?? []),
              ]);
            else if (!isMovie)
              queryClient.setQueryData<Passes>(
                keys.seriesPasses(title.id),
                (p) => p && { ...p, passes: p.passes + 1, lastAt: at },
              );
          })
          .catch(() => {});
        if (options.onLog) return options.onLog();
        logTitleWatch(tmdbId, mediaType).then(
          (rows) => refresh(rows.titleId),
          () => {
            hapticFailure();
            if (titleId) refresh(titleId);
          },
        );
      },
    },
    {
      icon: 'heart',
      // Never a third, neutral label that turns into one of these: unknown
      // reads as not favorited, which is what almost every held title is.
      label: favorite ? 'Remove from favorites' : 'Add to favorites',
      run: () => {
        (async () => {
          const { title } = await queryClient.fetchQuery(
            titleQueryOptions(tmdbId, mediaType),
          );
          const key = keys.favorite(title.id);
          const was = await queryClient.fetchQuery({
            queryKey: key,
            queryFn: () => getFavorite(title.id),
          });
          hapticToggle(!was);
          queryClient.setQueryData(key, !was); // optimistic
          try {
            await setFavorite(title.id, !was);
            refresh(title.id);
          } catch (e) {
            queryClient.setQueryData(key, was);
            throw e;
          }
        })().catch(hapticFailure);
      },
    },
    {
      icon: 'bookmark',
      label: status === 'watchlist' ? 'Remove from Watchlist' : 'Add to Watchlist',
      // Only a title that is on the Watchlist leaves it; any other status moves.
      run: () => setStatus((was) => (was === 'watchlist' ? null : 'watchlist')),
    },
    {
      icon: 'star',
      label: 'Rate',
      run: () => openTitle(router, { tmdbId, mediaType, name }),
    },
    {
      icon: 'square.and.arrow.up',
      label: 'Share',
      run: () => {
        Share.share({
          message: `${name}\nhttps://www.themoviedb.org/${mediaType}/${tmdbId}`,
        }).catch(() => {});
      },
    },
    ...STATUSES.map(({ value, label }): Action => ({
      label,
      current: status === value,
      run: () => setStatus(() => value),
    })),
  ];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Mounted once in the root layout, above the navigator; `TitleHold` drives it. */
export function TitleMenuHost() {
  const c = useTheme();
  const scheme = useColorScheme();
  const tint = scheme === 'dark' ? 'dark' : 'light';
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Open | null>(null);
  const [active, setActive] = useState(-1);
  const actions = useActions(open);
  /** 0 = on the page, 1 = lifted. Drives every animated layer. */
  const lift = useSharedValue(0);

  // What the gesture callbacks read. They outlive a render, so they go through
  // a ref rather than closing over state.
  const live = useRef({ open, active, actions, width, height, insets });
  useEffect(() => {
    live.current = { open, active, actions, width, height, insets };
  });

  useEffect(() => {
    let closing: ReturnType<typeof setTimeout> | undefined;
    // Where this hold's finger was first seen, and whether it has moved since.
    let start: { x: number; y: number } | null = null;
    let armed = false;

    host = {
      open(held, source) {
        clearTimeout(closing);
        const { width: w, height: h, insets: i } = live.current;
        // A row is wider than tall; its poster is the thumb at its left edge.
        const lo = i.top + EDGE;
        const hi = h - i.bottom - EDGE;
        const rows = held.title ? ROWS : held.actions.length;
        const menuHeight = held.title
          ? STATUS_TOP + STATUS_BLOCK_H
          : ROW_H * rows + MENU_PAD * 2;
        // A long review shows as much of itself as fits over its menu.
        const size = held.title
          ? { width: POSTER_W, height: POSTER_H }
          : {
              width: source.width,
              height: Math.min(source.height, hi - lo - GAP - menuHeight),
            };
        const stack = size.height + GAP + menuHeight;
        const from: Rect = !held.title
          ? { ...source, height: size.height }
          : source.width > source.height
            ? {
                x: source.x + Spacing.two,
                y: source.y + Spacing.two,
                width: ((source.height - Spacing.three) * 2) / 3,
                height: source.height - Spacing.three,
              }
            : source;
        const left = clamp(
          from.x + from.width / 2 - size.width / 2,
          EDGE,
          w - EDGE - size.width,
        );
        // The poster lifts where it is. The menu goes under it, or over it when
        // the title sits low; only when neither fits does the poster give way,
        // by the smaller of the two moves.
        const want = clamp(
          from.y + from.height / 2 - size.height / 2,
          lo,
          hi - size.height,
        );
        const under = Math.min(want, hi - stack); // poster top with the menu below
        const over = Math.max(want, lo + stack - size.height); // …with the menu above
        const below = want - under <= over - want;
        const top = below ? under : over;
        // Sharing the poster's edge on the side it sits on.
        const menuLeft =
          left + size.width / 2 <= w / 2 ? left : left + size.width - MENU_W;
        const next: Open = {
          ...held,
          size,
          rows,
          menuHeight,
          from,
          lifted: { left, top },
          menu: {
            left: clamp(menuLeft, EDGE, w - EDGE - MENU_W),
            top: below ? top + size.height + GAP : top - GAP - menuHeight,
            above: !below,
          },
        };
        hapticHold();
        markTipDone(held.title ? 'hold-menu' : 'review-hold'); // they have found it
        start = null;
        armed = false;
        live.current.open = next; // moves can arrive before React re-renders
        live.current.active = -1;
        if (!held.title) live.current.actions = held.actions;
        setActive(-1);
        setOpen(next);
        lift.value = 0;
        // Critically damped: it arrives, it does not bounce.
        lift.value = withSpring(1, { damping: 32, stiffness: 260 });
      },
      move(x, y) {
        const { open: o, active: was } = live.current;
        if (!o) return;
        start ??= { x, y };
        armed ||= Math.hypot(x - start.x, y - start.y) >= ARM_DISTANCE;
        if (!armed) return;
        const inside =
          x >= o.menu.left - SIDE_SLOP && x <= o.menu.left + MENU_W + SIDE_SLOP;
        // Measured away from the poster, so one test serves both directions.
        const dy = o.menu.above ? o.menu.top + o.menuHeight - y : y - o.menu.top;
        const row = Math.floor((dy - MENU_PAD) / ROW_H);
        const cell = Math.floor((x - o.menu.left - MENU_PAD) / CELL_W);
        // The status row keeps answering a little past itself: it is the last
        // thing on the way, and the finger hides it.
        const onStatus =
          !!o.title && dy >= STATUS_TOP && dy < STATUS_TOP + STATUS_BLOCK_H + SIDE_SLOP;
        const next = !inside
          ? -1
          : row >= 0 && row < o.rows
            ? row
            : onStatus
              ? ROWS + clamp(cell, 0, STATUSES.length - 1)
              : -1;
        if (next === was) return;
        if (next >= 0) hapticTick();
        live.current.active = next;
        setActive(next);
      },
      end() {
        const { open: o, active: index, actions: rows } = live.current;
        if (!o) return;
        live.current.open = null; // no more moves, no second end
        const chosen = rows[index];
        chosen?.run();
        // A chosen row stays lit for a beat, then everything settles back.
        closing = setTimeout(
          () => {
            lift.value = withTiming(0, { duration: CLOSE_MS });
            closing = setTimeout(() => setOpen(null), CLOSE_MS);
          },
          chosen ? CONFIRM_MS : 0,
        );
      },
    };
    return () => {
      host = null;
      clearTimeout(closing);
    };
  }, [lift]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: lift.value }));
  const posterStyle = useAnimatedStyle(() => {
    if (!open) return {};
    const { from, lifted, size } = open;
    // From the poster under the finger to the lifted one, about its centre.
    const dx = from.x + from.width / 2 - (lifted.left + size.width / 2);
    const dy = from.y + from.height / 2 - (lifted.top + size.height / 2);
    return {
      opacity: interpolate(lift.value, [0, 0.15], [0, 1], 'clamp'),
      transform: [
        { translateX: interpolate(lift.value, [0, 1], [dx, 0]) },
        { translateY: interpolate(lift.value, [0, 1], [dy, 0]) },
        { scale: interpolate(lift.value, [0, 1], [from.width / size.width, 1]) },
      ],
    };
  });
  const menuStyle = useAnimatedStyle(() => ({
    opacity: lift.value,
    transform: [
      { translateY: interpolate(lift.value, [0, 1], [-GAP, 0]) },
      { scale: interpolate(lift.value, [0, 1], [0.94, 1]) },
    ],
  }));

  if (!open) return null;
  return (
    // The finger that opened this is still down and owned by the gesture, so
    // nothing here takes touches.
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        {CAN_BLUR && (
          <BlurView
            style={StyleSheet.absoluteFill}
            intensity={50}
            tint={tint}
            {...BLUR}
          />
        )}
        <View style={[StyleSheet.absoluteFill, CAN_BLUR ? styles.dim : styles.dimOnly]} />
      </Animated.View>

      <Animated.View style={[styles.poster, open.lifted, open.size, posterStyle]}>
        {open.title ? (
          <Image
            style={styles.posterImage}
            source={{ uri: imageUrl(open.title.posterPath, 'w342') ?? undefined }}
            contentFit="cover"
          />
        ) : (
          <View style={styles.card}>{open.preview}</View>
        )}
      </Animated.View>

      <Animated.View
        style={[
          styles.menu,
          {
            left: open.menu.left,
            top:
              open.menu.top +
              (open.menu.above && open.title ? STATUS_BLOCK_H + BLOCK_GAP : 0),
            flexDirection: open.menu.above ? 'column-reverse' : 'column',
          },
          !CAN_BLUR && { backgroundColor: c.backgroundElement },
          menuStyle,
        ]}>
        {/* The menu is a sheet of material, like the system's own. */}
        {CAN_BLUR && (
          <BlurView
            style={StyleSheet.absoluteFill}
            intensity={90}
            {...BLUR}
            tint={
              scheme === 'dark' ? 'systemThickMaterialDark' : 'systemThickMaterialLight'
            }
          />
        )}
        {actions.slice(0, open.rows).map((action, i) => {
          const on = i === active;
          // The lit row is a teal fill: a finger covers most of it, so the
          // edge that shows has to be unmistakable.
          const ink = on ? AccentText : action.destructive ? c.danger : c.text;
          return (
            <View
              key={action.label}
              style={[styles.row, on && { backgroundColor: Accent }]}>
              {action.icon && <IconSymbol name={action.icon} size={20} tintColor={ink} />}
              <ThemedText
                type="label"
                style={[styles.rowLabel, { color: ink }]}
                numberOfLines={1}>
                {action.label}
              </ThemedText>
              {action.detail && (
                <ThemedText
                  type="smallBold"
                  style={{ color: on ? AccentText : c.textSecondary }}>
                  {action.detail}
                </ThemedText>
              )}
            </View>
          );
        })}
      </Animated.View>

      {/* The Library statuses, as one row of their own under the menu. */}
      {open.title && (
        <Animated.View
          style={[
            styles.menu,
            styles.statuses,
            {
              left: open.menu.left,
              top: open.menu.top + (open.menu.above ? 0 : STATUS_TOP),
            },
            !CAN_BLUR && { backgroundColor: c.backgroundElement },
            menuStyle,
          ]}>
          {CAN_BLUR && (
            <BlurView
              style={StyleSheet.absoluteFill}
              intensity={90}
              {...BLUR}
              tint={
                scheme === 'dark' ? 'systemThickMaterialDark' : 'systemThickMaterialLight'
              }
            />
          )}
          {actions.slice(ROWS).map((action, i) => {
            const on = ROWS + i === active;
            return (
              <View
                key={action.label}
                style={[
                  styles.cell,
                  // The status the title has now: the page's ink as a fill, the
                  // strongest mark there is short of the teal under a finger.
                  action.current && { backgroundColor: c.text },
                  on && { backgroundColor: Accent },
                ]}>
                <ThemedText
                  type="smallBold"
                  style={{
                    color: on ? AccentText : action.current ? c.background : c.text,
                    fontSize: 13,
                  }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}>
                  {action.label}
                </ThemedText>
              </View>
            );
          })}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.35)' },
  dimOnly: { backgroundColor: 'rgba(0,0,0,0.6)' },
  poster: {
    position: 'absolute',
    borderRadius: 16,
    // Android's elevation shadow is a hard box, and it shows through the
    // poster while it fades in; a drawn shadow fades with it.
    ...Platform.select({
      android: { boxShadow: '0px 12px 24px rgba(0,0,0,0.45)' },
      default: {
        shadowColor: '#000',
        shadowOpacity: 0.45,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 12 },
      },
    }),
  },
  card: { flex: 1, borderRadius: 24, overflow: 'hidden' },
  posterImage: { flex: 1, borderRadius: 16, backgroundColor: PlaceholderBg },
  menu: {
    position: 'absolute',
    width: MENU_W,
    padding: MENU_PAD,
    borderRadius: 20,
    overflow: 'hidden',
  },
  statuses: { flexDirection: 'row' },
  cell: {
    width: CELL_W,
    height: STATUS_H,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  rowLabel: { flex: 1 },
  row: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: 14,
  },
});
