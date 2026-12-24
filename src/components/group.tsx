import { Children, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { IconSymbol } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Rows that belong together, in one card with a hairline between them. */
export function Group({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: c.backgroundElement }]}>
      {Children.toArray(children).map((row, i) => (
        <View key={i} style={i > 0 && [styles.divided, { borderTopColor: c.border }]}>
          {row}
        </View>
      ))}
    </View>
  );
}

/**
 * One row of a `Group`: a label, an optional note under it, and what sits at the
 * end (a chevron when it opens something). Without `onPress` the row is only
 * the frame around its own control, like a switch.
 */
export function GroupRow({
  label,
  note,
  trailing,
  onPress,
  busy,
  disabled,
  danger,
  accessibilityRole = 'button',
  accessibilityLabel = label,
  accessibilityHint,
}: {
  label: string;
  note?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
  accessibilityRole?: 'button' | 'link';
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const c = useTheme();
  const body = (
    <>
      <View style={styles.text}>
        <ThemedText type="label" themeColor={danger ? 'danger' : undefined}>
          {label}
        </ThemedText>
        {note && (
          <ThemedText type="small" themeColor="textSecondary">
            {note}
          </ThemedText>
        )}
      </View>
      {busy ? (
        <ActivityIndicator size="small" />
      ) : (
        (trailing ??
        (onPress && !danger && (
          <IconSymbol name="chevron.right" size={18} tintColor={c.textSecondary} />
        )))
      )}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  const inactive = busy || disabled;
  return (
    <Pressable
      style={styles.row}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: 28, paddingHorizontal: 20 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  row: {
    minHeight: 56,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  text: { flex: 1, gap: Spacing.half },
});
