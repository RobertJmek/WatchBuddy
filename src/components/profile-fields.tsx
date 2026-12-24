import type { ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { IconSymbol } from '@/components/icon-symbol';
import { Pressable } from '@/components/pressable';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { PROFILE_LIMITS } from '@/lib/profile';

/** The photo, for a page without a cover: the first run. */
export function PhotoPicker({
  uri,
  name,
  onPick,
  disabled,
}: {
  uri: string | null;
  name: string;
  onPick: () => void;
  disabled: boolean;
}) {
  const c = useTheme();
  const label = uri ? 'Change photo' : 'Choose a photo';
  return (
    <Pressable
      style={styles.photo}
      onPress={onPick}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}>
      {uri ? (
        <Avatar uri={uri} name={name} size={104} />
      ) : (
        <View style={[styles.photoEmpty, { borderColor: c.textSecondary }]}>
          <IconSymbol name="camera" size={28} tintColor={c.textSecondary} />
        </View>
      )}
      <View style={[styles.photoChip, { backgroundColor: c.backgroundElement }]}>
        <ThemedText type="smallBold">{label}</ThemedText>
      </View>
    </Pressable>
  );
}

/**
 * Name, username and bio in one card. Shared by the first-run profile step and
 * Edit Profile (ADR 0030), which own the state and the save.
 */
export function ProfileFields({
  username,
  displayName,
  bio,
  onUsername,
  onDisplayName,
  onBio,
  saving,
  error,
}: {
  username: string;
  displayName: string;
  bio: string;
  onUsername: (v: string) => void;
  onDisplayName: (v: string) => void;
  onBio: (v: string) => void;
  saving: boolean;
  error: string | null;
}) {
  const c = useTheme();
  const input = {
    style: [styles.input, { color: c.text }],
    placeholderTextColor: c.textSecondary,
    editable: !saving,
  };
  return (
    <>
      <View style={[styles.card, { backgroundColor: c.backgroundElement }]}>
        <Field label="Name">
          <TextInput
            {...input}
            placeholder="Your name"
            maxLength={PROFILE_LIMITS.displayName}
            value={displayName}
            onChangeText={onDisplayName}
            textContentType="name"
            autoComplete="name"
            accessibilityLabel="Name"
          />
        </Field>
        <Field label="Username" note="3 to 20 letters, numbers or _" divided>
          <ThemedText style={[styles.prefix, { color: c.textSecondary }]}>@</ThemedText>
          <TextInput
            {...input}
            placeholder="username"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="username"
            maxLength={PROFILE_LIMITS.username}
            value={username}
            onChangeText={onUsername}
            accessibilityLabel="Username"
          />
        </Field>
        <Field label="Bio" note={`${bio.length} of ${PROFILE_LIMITS.bio}`} divided>
          <TextInput
            {...input}
            style={[input.style, styles.bio]}
            placeholder="What do you like to watch?"
            maxLength={PROFILE_LIMITS.bio}
            multiline
            value={bio}
            onChangeText={onBio}
            accessibilityLabel="Bio"
          />
        </Field>
      </View>

      {error && (
        <ThemedText themeColor="danger" accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      )}
    </>
  );
}

function Field({
  label,
  note,
  divided,
  children,
}: {
  label: string;
  note?: string;
  divided?: boolean;
  children: ReactNode;
}) {
  const c = useTheme();
  return (
    <View style={[styles.field, divided && [styles.divided, { borderTopColor: c.border }]]}>
      <View style={styles.labels}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {label}
        </ThemedText>
        {note && (
          <ThemedText type="small" themeColor="textSecondary">
            {note}
          </ThemedText>
        )}
      </View>
      <View style={styles.line}>{children}</View>
    </View>
  );
}

/** The bio box's minimum height; screens clear it when scrolling to the caret. */
export const BIO_MIN_HEIGHT = 72;

const styles = StyleSheet.create({
  photo: { alignSelf: 'center', alignItems: 'center', gap: 12 },
  photoChip: { height: 36, borderRadius: 18, paddingHorizontal: Spacing.three, justifyContent: 'center' },
  photoEmpty: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderRadius: 28, paddingHorizontal: 20 },
  field: { paddingVertical: 14, gap: 2 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  prefix: { fontFamily: Type.medium, fontSize: 18 },
  input: { flex: 1, fontFamily: Type.medium, fontSize: 18, paddingVertical: 6, paddingHorizontal: 0 },
  bio: { minHeight: BIO_MIN_HEIGHT, textAlignVertical: 'top', lineHeight: 26 },
});
