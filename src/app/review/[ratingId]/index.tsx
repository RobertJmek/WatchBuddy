import { useLocalSearchParams } from 'expo-router';

import { ReviewThread } from '@/components/review-thread';

// Root screen (covers the tab bar) — reached from a title's review list.
export default function ReviewThreadScreen() {
  const { ratingId, reply } = useLocalSearchParams<{ ratingId: string; reply?: string }>();
  return <ReviewThread ratingId={ratingId} reply={!!reply} />;
}
