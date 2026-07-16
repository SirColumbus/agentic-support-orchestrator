'use client';

import { useEffect, useRef, useState } from 'react';

import { SupportConversation } from './support-conversation';

interface HelpLauncherProperties {
  readonly autoOpen?: boolean;
  readonly customerTenantSlug: string | undefined;
}

export const HelpLauncher = ({ autoOpen = false, customerTenantSlug }: HelpLauncherProperties) => {
  const [intakeKey, setIntakeKey] = useState(0);
  const [isOpen, setIsOpen] = useState(autoOpen);
  const inputReference = useRef<HTMLTextAreaElement>(null);
  const dialogReference = useRef<HTMLElement>(null);
  const launcherReference = useRef<HTMLButtonElement>(null);

  const close = () => {
    setIsOpen(false);
    window.setTimeout(() => launcherReference.current?.focus(), 0);
  };

  useEffect(() => {
    if (!isOpen) return;
    if (inputReference.current === null) dialogReference.current?.focus();
    else inputReference.current.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        window.setTimeout(() => launcherReference.current?.focus(), 0);
        return;
      }
      if (event.key !== 'Tab') return;

      const dialog = dialogReference.current;
      if (dialog === null) return;
      const focusableElements = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)',
        ),
      );
      const firstElement = focusableElements.at(0);
      const lastElement = focusableElements.at(-1);
      if (firstElement === undefined || lastElement === undefined) return;

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <>
      {isOpen ? (
        <section
          id="northstar-help-drawer"
          aria-label="Northstar Support"
          aria-modal="true"
          className="help-drawer"
          ref={dialogReference}
          role="dialog"
          tabIndex={-1}
        >
          <div className="help-drawer-controls">
            <button
              aria-label="Start over"
              onClick={() => {
                window.sessionStorage.removeItem('northstar-support-conversation');
                window.sessionStorage.removeItem('northstar-support-draft');
                setIntakeKey((current) => current + 1);
              }}
              type="button"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M4 8V4m0 0h4M4 4l4 4a7 7 0 1 1-1.5 7" />
              </svg>
            </button>
            <button aria-label="Close support panel" onClick={close} type="button">
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className="help-drawer-content">
            <SupportConversation
              inputReference={inputReference}
              key={intakeKey}
              tenantSlug={customerTenantSlug}
            />
          </div>
        </section>
      ) : null}
      {isOpen ? null : (
        <button
          aria-controls="northstar-help-drawer"
          aria-expanded="false"
          aria-label="Open support panel"
          className="help-launcher-button"
          onClick={() => {
            setIsOpen(true);
          }}
          ref={launcherReference}
          type="button"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M12 4a8 8 0 0 0-8 8v5.5l3-1.4A8 8 0 1 0 12 4Z" />
            <circle cx="9" cy="12" r=".8" />
            <circle cx="12" cy="12" r=".8" />
            <circle cx="15" cy="12" r=".8" />
          </svg>
        </button>
      )}
    </>
  );
};
