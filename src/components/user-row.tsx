import { useRouter } from 'expo-router';
import { memo, useState } from 'react';
import { StyleSheet } from 'react-native';

import { Avatar } from '@/components/avatar';
import { PressScale } from '@/components/press-scale';

import { FollowButton } from '@/components/follow-button';
import { IconSymbol } from '@/components/icon-symbol';
import { useModerationMenu } from '@/components/moderation-menu';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { UserResult } from '@/lib/social';

/**
 * The Unblock pill on a row of the Blocked accounts list. Lifting the block
 * refetches the list, so the row leaves on its own.
 */
function UnblockButton({ user, name }: { user: UserResult; name: string }) {
  const c = useTheme();
  const { unblock } = useModerationMenu();
  const [busy, setBusy] = useState(false);
  return (
    <Pressable
      onPress={async () => {
        if (busy) return;
        setBusy(true);
        await unblock({ id: user.id, username: user.username, name });
        setBusy(false);
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Unblock ${name}`}
      accessibilityState={{ busy }}
      style={({ pressed }) => [
        styles.unblock,
        { borderColor: c.border },
        (pressed || busy) && styles.pressed,
      ]}>
      <ThemedText type="smallBold" style={{ color: c.textSecondary }}>
        Unblock
      </ThemedText>
    </Pressable>
  );
}

/** What to call someone: their name, else their @handle. */
export const nameOf = (user: UserResult) =>
  user.display_name?.trim() || (user.username ? `@${user.username}` : 'User');

/**
 * A person row with avatar, name, @handle and a Follow toggle; taps to profile.
 * `variant="blocked"` swaps the toggle for Unblock (the Blocked accounts list) —
 * a primitive rather than a `trailing` node so the `memo` keeps holding.
 * A suggested person has a `note` (why) in place of the handle, and a × (`onDismiss`).
 */
export const UserRow = memo(function UserRow({
  user,
  variant = 'follow',
  note,
  onDismiss,
}: {
  user: UserResult;
  variant?: 'follow' | 'blocked';
  note?: string;
  onDismiss?: () => void;
}) {
  const router = useRouter();
  const c = useTheme();
  const name = nameOf(user);
  const under = note ?? (user.username ? `@${user.username}` : null);

  return (
    <PressScale
      style={[styles.row, { backgroundColor: c.backgroundElement }]}
      onPress={() =>
        router.push({ pathname: '/user/[id]', params: { id: user.id } })
      }
      accessibilityRole="button"
      // iOS reads the row as one element, so its × is an action on it.
      accessibilityActions={onDismiss && [{ name: 'dismiss', label: "Don't suggest" }]}
      onAccessibilityAction={onDismiss}
      accessibilityLabel={note ? `${name}, ${note}, open profile` : `${name}, open profile`}>
      <Avatar uri={user.avatar_url} name={name} size={44} />
      <ThemedView style={styles.rowText}>
        <ThemedText type="label" numberOfLines={1}>
          {name}
        </ThemedText>
        {under ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {under}
          </ThemedText>
        ) : null}
      </ThemedView>
      {variant === 'blocked' ? (
        <UnblockButton user={user} name={name} />
      ) : (
        <FollowButton userId={user.id} initialFollowing={user.is_following} />
      )}
      {onDismiss && (
        <Pressable
          onPress={onDismiss}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel={`Don't suggest ${name}`}>
          <IconSymbol name="xmark" size={18} tintColor={c.textSecondary} />
        </Pressable>
      )}
    </PressScale>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.three,
    alignItems: 'center',
    padding: 12,
    borderRadius: 24,
  },
  rowText: { flex: 1, gap: Spacing.half, backgroundColor: 'transparent' },
  unblock: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    minWidth: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
