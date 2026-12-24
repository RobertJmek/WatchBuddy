import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { keys } from '@/lib/keys';
import { parseSuggestedPeople } from '@/lib/rpc-shape';
import type { UserResult } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { requireViewer } from '@/lib/viewer';

/** Someone the viewer may want to follow, and why (`get_suggested_people`, ADR 0043). */
export type SuggestedPerson = UserResult & {
  follows_you: boolean;
  /** How many people the viewer follows follow them, and up to two of their names. */
  mutuals: number;
  mutual_names: string[];
  /** Titles both have watched; 0 below the server's minimum. */
  shared_titles: number;
};

/** The one reason a row shows: the strongest. */
export function reasonOf(p: SuggestedPerson): string {
  if (p.follows_you) return 'Follows you';
  if (p.mutuals === 0) return `${p.shared_titles} titles in common`;
  const [first, second] = p.mutual_names;
  if (p.mutuals === 1) return `Followed by ${first}`;
  if (p.mutuals === 2) return `Followed by ${first} and ${second}`;
  return `Followed by ${first} and ${p.mutuals - 1} others`;
}

// One key per person, on this device only, like a dismissed Activity row (ADR 0037).
const dismissedKey = (viewerId: string, id: string) => `wb:not-suggested:${viewerId}:${id}`;

async function getSuggestedPeople(): Promise<SuggestedPerson[]> {
  const viewerId = await requireViewer();
  const { data, error } = await supabase.rpc('get_suggested_people');
  if (error) throw error;
  const people = parseSuggestedPeople(data);
  const dismissed = await AsyncStorage.multiGet(people.map((p) => dismissedKey(viewerId, p.id)));
  return people
    .filter((_, i) => dismissed[i][1] === null)
    .map((p) => ({ ...p, is_following: false }));
}

export function useSuggestedPeople() {
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: keys.suggestedPeople(),
    queryFn: getSuggestedPeople,
  });

  async function dismiss(id: string) {
    // From the cache too: Search and the Feed both stay mounted.
    queryClient.setQueryData<SuggestedPerson[]>(keys.suggestedPeople(), (people) =>
      people?.filter((p) => p.id !== id),
    );
    await AsyncStorage.setItem(dismissedKey(await requireViewer(), id), '1');
  }

  return { people: data ?? [], isPending, dismiss };
}
