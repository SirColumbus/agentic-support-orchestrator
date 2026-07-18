'use client';

import { useSyncExternalStore } from 'react';

const subscribeToHydration = () => () => undefined;

export const useHydrated = () =>
  useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
