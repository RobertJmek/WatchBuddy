import { useQuery } from '@tanstack/react-query';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { EmptyState } from '@/components/empty-state';
import { IconSymbol } from '@/components/icon-symbol';
import { PressScale } from '@/components/press-scale';
import { Pressable } from '@/components/pressable';
import { recapCards, RecapPage, type RecapCard } from '@/components/recap-cards';
import { ThemedView } from '@/components/themed-view';
import { BarButton } from '@/components/bottom-bar';
import { Hero, Spacing, Type } from '@/constants/theme';
import { useBottomGap } from '@/hooks/use-bottom-gap';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticTick } from '@/lib/haptics';
import { keys } from '@/lib/keys';
import { getYearRecap, recapYear } from '@/lib/year-recap';

/** How long a card stays before the next one comes by itself. */
const CARD_MS = 7000;
/** A touch longer than this is reading, not a tap. */
const HOLD_MS = 300;
/** When everything on a card has arrived and its number has finished counting. */
const SETTLED_MS = 2000;
/** How far a finger travels before it is a swipe. */
const SWIPE = 50;

/**
 * The viewer's year as a full-screen story (ADR 0042), opened by January's push
 * and by the card on Profile: tap right or left to move, hold to stop, pull down
 * to close.
 */
export default function RecapScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const c = useTheme();
  const params = useLocalSearchParams<{ year?: string }>();
  const year = Number(params.year) || recapYear();
  const recap = useQuery({
    queryKey: keys.yearRecap(year),
    queryFn: () => getYearRecap(year),
  });
  const cards = useMemo(() => recap.data && recapCards(recap.data), [recap.data]);
  const failed = !cards && recap.isError;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={styles.screen}>
      <StatusBar barStyle={failed ? 'default' : 'light-content'} />
      {cards ? (
        <Story
          cards={cards}
          onClose={close}
          onLog={recap.data?.titles === 0 ? () => router.dismissTo('/explore') : undefined}
        />
      ) : (
        failed && (
          <ThemedView style={styles.error}>
            <EmptyState
              icon="calendar"
              title="Couldn’t load your year"
              hint="Check your connection and try again."
            />
            <BarButton title="Try again" onPress={() => void recap.refetch()} />
          </ThemedView>
        )
      )}
      <Pressable
        style={[styles.close, { top: insets.top + 20 }]}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Close">
        <IconSymbol name="xmark" size={24} tintColor={failed ? c.text : Hero.text} />
      </Pressable>
    </View>
  );
}

function Story({
  cards,
  onClose,
  onLog,
}: {
  cards: RecapCard[];
  onClose: () => void;
  /** Nothing was logged: the last card offers a start instead of a picture. */
  onLog?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const bottom = useBottomGap();
  const [at, setIndex] = useState(0);
  // A refetch may answer with fewer cards than the one on screen.
  const index = Math.min(at, cards.length - 1);
  const [paused, setPaused] = useState(false);
  const last = index === cards.length - 1;
  const page = useRef<View>(null);
  const touch = useRef({ x: 0, y: 0, at: 0 });
  const shown = useRef(0);
  useEffect(() => {
    shown.current = Date.now();
  }, [index]);

  // Someone listening to a card, or who asked for less motion, moves on their own.
  const reduced = useReducedMotion();
  const [reader, setReader] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setReader);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => sub.remove();
  }, []);
  const auto = !reduced && !reader && !last;

  const go = (step: number) => setIndex(Math.min(cards.length - 1, Math.max(0, index + step)));

  // What is left of the card's time, so a hold stops the clock instead of restarting it.
  const clock = useRef({ index: -1, left: CARD_MS });
  const progress = useSharedValue(0);
  useEffect(() => {
    if (clock.current.index !== index) {
      clock.current = { index, left: CARD_MS };
      progress.set(0);
    }
    if (!auto) return progress.set(1);
    if (paused) return cancelAnimation(progress);
    const { left } = clock.current;
    const start = Date.now();
    progress.set(withTiming(1, { duration: left, easing: Easing.linear }));
    const timer = setTimeout(() => setIndex(index + 1), left);
    return () => {
      clearTimeout(timer);
      if (clock.current.index === index) clock.current.left = left - (Date.now() - start);
    };
  }, [index, paused, auto, progress]);
  const filled = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  function release({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) {
    setPaused(false);
    const { x, y, at } = touch.current;
    const dx = pageX - x;
    const dy = pageY - y;
    if (dy > SWIPE * 2 && dy > Math.abs(dx)) return onClose();
    if (Math.abs(dx) > SWIPE) return go(dx < 0 ? 1 : -1);
    if (Date.now() - at < HOLD_MS) go(pageX < width / 3 ? -1 : 1);
  }

  async function share() {
    hapticTick();
    setPaused(true);
    try {
      for (let wait; (wait = shown.current + SETTLED_MS - Date.now()) > 0;)
        await new Promise((done) => setTimeout(done, wait));
      const file = await captureRef(page, {
        format: 'jpg',
        quality: 0.92,
        fileName: 'WatchBuddy-year-',
      });
      await Sharing.shareAsync(file, { mimeType: 'image/jpeg', UTI: 'public.jpeg' });
    } catch {
      hapticFailure();
    }
    setPaused(false);
  }

  return (
    <>
      <View
        testID="recap-card"
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={cards[index].label}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        onAccessibilityEscape={onClose}
        onStartShouldSetResponder={() => true}
        onResponderGrant={({ nativeEvent: { pageX, pageY } }) => {
          touch.current = { x: pageX, y: pageY, at: Date.now() };
          setPaused(true);
        }}
        onResponderRelease={release}
        onResponderTerminate={() => setPaused(false)}>
        <Animated.View key={index} entering={FadeIn.duration(250)} style={StyleSheet.absoluteFill}>
          <View ref={page} collapsable={false} style={StyleSheet.absoluteFill}>
            <RecapPage card={cards[index]} bottom={bottom} />
          </View>
        </Animated.View>
      </View>

      <View style={[styles.bars, { top: insets.top + 8 }]} pointerEvents="none">
        {cards.map((_, i) => (
          <View key={i} style={styles.bar}>
            {i < index && <View style={styles.full} />}
            {i === index && <Animated.View style={[styles.full, filled]} />}
          </View>
        ))}
      </View>

      <View style={[styles.actions, { bottom }]} pointerEvents="box-none">
        {last && !onLog && <Pill title="Replay" quiet onPress={() => setIndex(0)} />}
        {last && onLog ? (
          <Pill title="Log something" onPress={onLog} />
        ) : (
          <Pill title="Share" label="Share this card" onPress={share} />
        )}
      </View>
    </>
  );
}

function Pill({
  title,
  label = title,
  quiet,
  onPress,
}: {
  title: string;
  label?: string;
  quiet?: boolean;
  onPress: () => void;
}) {
  return (
    <PressScale
      style={[styles.pill, quiet && styles.quiet]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Text style={[styles.pillText, quiet && { color: Hero.text }]}>{title}</Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Hero.letterbox },
  error: { flex: 1, justifyContent: 'center', gap: Spacing.four, padding: Spacing.four },
  close: {
    position: 'absolute',
    right: Spacing.three,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bars: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    flexDirection: 'row',
    gap: 4,
  },
  bar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  full: { width: '100%', height: 3, borderRadius: 2, backgroundColor: Hero.text },
  actions: { position: 'absolute', right: Spacing.four, flexDirection: 'row', gap: Spacing.two },
  pill: {
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 20,
    justifyContent: 'center',
    backgroundColor: Hero.text,
  },
  quiet: { backgroundColor: 'rgba(255,255,255,0.18)' },
  pillText: { fontFamily: Type.semibold, fontSize: 16, lineHeight: 22, color: Hero.letterbox },
});
