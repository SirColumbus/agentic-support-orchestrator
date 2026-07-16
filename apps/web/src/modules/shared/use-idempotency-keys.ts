'use client';

import { useRef } from 'react';

export const useIdempotencyKeys = () => {
  const keys = useRef(new Map<string, string>());

  return {
    clear: (intent: string): void => {
      keys.current.delete(intent);
    },
    get: (intent: string): string => {
      const existing = keys.current.get(intent);
      if (existing !== undefined) return existing;
      const created = crypto.randomUUID();
      keys.current.set(intent, created);
      return created;
    },
  } as const;
};
