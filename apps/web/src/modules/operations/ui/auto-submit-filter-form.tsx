'use client';

import { type ReactEventHandler, type ReactNode, useEffect, useRef } from 'react';

import { useHydrated } from '../../shared/use-hydrated';

interface AutoSubmitFilterFormProperties {
  readonly children: ReactNode;
}

const searchSubmitDelayMilliseconds = 350;

export const AutoSubmitFilterForm = ({ children }: AutoSubmitFilterFormProperties) => {
  const isHydrated = useHydrated();
  const scheduledSubmit = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      if (scheduledSubmit.current !== undefined) {
        window.clearTimeout(scheduledSubmit.current);
      }
    },
    [],
  );

  const clearScheduledSubmit = () => {
    if (scheduledSubmit.current === undefined) return;
    window.clearTimeout(scheduledSubmit.current);
    scheduledSubmit.current = undefined;
  };

  const handleInput: ReactEventHandler<HTMLFormElement> = (event) => {
    if (event.target instanceof HTMLSelectElement) {
      clearScheduledSubmit();
      event.currentTarget.requestSubmit();
      return;
    }
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'search') return;
    clearScheduledSubmit();
    const form = event.currentTarget;
    scheduledSubmit.current = window.setTimeout(() => {
      form.requestSubmit();
    }, searchSubmitDelayMilliseconds);
  };

  return (
    <form
      aria-busy={!isHydrated}
      aria-label="Filter cases"
      className="filter-bar case-inbox-filters"
      inert={!isHydrated}
      method="get"
      onInput={handleInput}
      onSubmit={clearScheduledSubmit}
    >
      {children}
    </form>
  );
};
