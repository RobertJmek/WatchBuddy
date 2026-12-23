import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

/** Renders under a fresh query cache, without retries or a garbage timer. */
export function renderApp(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return {
    client,
    ...render(
      <GestureHandlerRootView>
        <QueryClientProvider client={client}>{ui}</QueryClientProvider>
      </GestureHandlerRootView>,
    ),
  };
}
