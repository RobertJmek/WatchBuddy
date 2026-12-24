import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Accent, AccentText } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFailure, hapticToggle } from '@/lib/haptics';
import { follow, unfollow, type UserResult } from '@/lib/social';
import { keys } from '@/lib/keys';

/**
 * Optimistic Follow/Following pill. Callers pass the known initial state (lists
 * and profiles already fetch it) so there's no per-button network round-trip.
 * `onChange` lets a parent adjust follower counts immediately.
 */
export function FollowButton({
  userId,
  initialFollowing,
  onChange,
}: {
  userId: string;
  initialFollowing: boolean;
  onChange?: (following: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const c = useTheme();
  const [following, setFollowing] = useState(initialFollowing);
  const [saving, setSaving] = useState(false);

  // Keep in sync if the row is recycled / refetched with a new state.
  /* eslint-disable-next-line react-hooks/set-state-in-effect -- `following` is
     optimistic local state that moves before the server answers, so it cannot
     be derived; re-seeding it on a new prop is how a recycled row recovers. */
  useEffect(() => setFollowing(initialFollowing), [initialFollowing]);

  async function toggle() {
    if (saving) return;
    const next = !following;
    setFollowing(next); // optimistic
    hapticToggle(next);
    setSaving(true);
    onChange?.(next);
    try {
      if (next) await follow(userId);
      else await unfollow(userId);
      queryClient.invalidateQueries({ queryKey: keys.follow(userId) });
      queryClient.invalidateQueries({ queryKey: keys.followCounts() });
      queryClient.invalidateQueries({ queryKey: keys.feed() });
      // Marked, not refetched: a suggested person stays in place as Following.
      queryClient.setQueryData<UserResult[]>(keys.suggestedPeople(), (people) =>
        people?.map((p) => (p.id === userId ? { ...p, is_following: next } : p)),
      );
    } catch {
      setFollowing(!next); // revert
      onChange?.(!next);
      hapticFailure();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Pressable
      onPress={toggle}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: following, busy: saving }}
      style={({ pressed }) => [
        styles.pill,
        following
          ? { borderColor: c.border, borderWidth: 1 }
          : { backgroundColor: Accent },
        pressed && styles.pressed,
      ]}>
      <ThemedText
        type="smallBold"
        style={{ color: following ? c.textSecondary : AccentText }}>
        {following ? 'Following' : 'Follow'}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 96,
  },
  pressed: { opacity: 0.6 },
});
