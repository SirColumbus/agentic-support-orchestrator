'use client';

import { useEffect, useRef, useState } from 'react';

import { CustomerCaseHistory } from './customer-case-history';
import { NewChatIcon } from './new-chat-icon';
import { SupportConversation } from './support-conversation';

interface HelpLauncherProperties {
  readonly autoOpen?: boolean;
  readonly customerTenantSlug: string | undefined;
  readonly initialConversationId?: string | undefined;
  readonly initialView?: 'conversation' | 'history';
}

const conversationStorageKey = 'northstar-support-conversation';
const draftStorageKey = 'northstar-support-draft';

export const HelpLauncher = ({
  autoOpen = false,
  customerTenantSlug,
  initialConversationId,
  initialView = 'conversation',
}: HelpLauncherProperties) => {
  const [intakeKey, setIntakeKey] = useState(0);
  const [isOpen, setIsOpen] = useState(autoOpen);
  const [selectedConversationId, setSelectedConversationId] = useState(initialConversationId);
  const [conversationTitle, setConversationTitle] = useState<string>();
  const [view, setView] = useState<'conversation' | 'history'>(initialView);
  const backReference = useRef<HTMLButtonElement>(null);
  const inputReference = useRef<HTMLTextAreaElement>(null);
  const dialogReference = useRef<HTMLElement>(null);
  const launcherReference = useRef<HTMLButtonElement>(null);

  const close = () => {
    setIsOpen(false);
    window.setTimeout(() => launcherReference.current?.focus(), 0);
  };

  const startNewChat = () => {
    window.sessionStorage.removeItem(conversationStorageKey);
    window.sessionStorage.removeItem(draftStorageKey);
    setSelectedConversationId(undefined);
    setConversationTitle(undefined);
    setIntakeKey((current) => current + 1);
    setView('conversation');
  };

  const openConversation = (conversationId: string) => {
    window.sessionStorage.setItem(conversationStorageKey, conversationId);
    setSelectedConversationId(conversationId);
    setConversationTitle(undefined);
    setIntakeKey((current) => current + 1);
    setView('conversation');
  };

  useEffect(() => {
    if (!isOpen) return;
    if (view === 'history') backReference.current?.focus();
    else if (inputReference.current === null) dialogReference.current?.focus();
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
      ).filter((element) => element.offsetParent !== null);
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
  }, [isOpen, view]);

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
          <div
            className={`help-drawer-controls${view === 'history' ? ' help-history-controls' : ''}`}
          >
            {view === 'history' ? (
              <>
                <button
                  aria-label="Back to conversation"
                  className="help-history-back"
                  onClick={() => {
                    setView('conversation');
                  }}
                  ref={backReference}
                  type="button"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d="m10 5-7 7 7 7M3 12h17" />
                  </svg>
                </button>
                <strong>Chat history</strong>
                <span className="help-history-spacer" />
                <button aria-label="Start a new chat" onClick={startNewChat} type="button">
                  <NewChatIcon />
                </button>
              </>
            ) : (
              <>
                {conversationTitle === undefined ? null : (
                  <strong className="help-conversation-title" title={conversationTitle}>
                    {conversationTitle}
                  </strong>
                )}
                <span className="help-history-spacer" />
                {conversationTitle === undefined ? null : (
                  <button aria-label="Start a new chat" onClick={startNewChat} type="button">
                    <NewChatIcon />
                  </button>
                )}
                <button
                  aria-label="View chat history"
                  className="help-history-trigger"
                  onClick={() => {
                    setView('history');
                  }}
                  type="button"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5M12 7v5l4 2" />
                  </svg>
                </button>
              </>
            )}
            <button aria-label="Close support panel" onClick={close} type="button">
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className="help-drawer-content">
            <div className="help-drawer-view" hidden={view !== 'conversation'}>
              <SupportConversation
                initialConversationId={selectedConversationId}
                inputReference={inputReference}
                key={intakeKey}
                onConversationIdChange={setSelectedConversationId}
                onConversationTitleChange={setConversationTitle}
                onStartNewChat={startNewChat}
                tenantSlug={customerTenantSlug}
              />
            </div>
            <div className="help-drawer-view" hidden={view !== 'history'}>
              <CustomerCaseHistory
                active={view === 'history'}
                activeConversationId={selectedConversationId}
                onNewChat={startNewChat}
                onOpenConversation={openConversation}
                tenantSlug={customerTenantSlug}
              />
            </div>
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
