'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { apiRead } from '../../shared/client-api';
import type { CustomerCaseHistoryItem } from '../domain/contracts';
import { NewChatIcon } from './new-chat-icon';

interface CustomerCaseHistoryProperties {
  readonly active: boolean;
  readonly activeConversationId: string | undefined;
  readonly onNewChat: () => void;
  readonly onOpenConversation: (conversationId: string) => void;
  readonly tenantSlug: string | undefined;
}

interface HistoryGroup {
  readonly items: readonly CustomerCaseHistoryItem[];
  readonly label: string;
}

const groupHistory = (items: readonly CustomerCaseHistoryItem[]): readonly HistoryGroup[] => {
  const now = Date.now();
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  const recent: CustomerCaseHistoryItem[] = [];
  const previous: CustomerCaseHistoryItem[] = [];
  const older: CustomerCaseHistoryItem[] = [];

  for (const item of items) {
    const age = now - new Date(item.updatedAt).getTime();
    if (age <= sevenDays) recent.push(item);
    else if (age <= thirtyDays) previous.push(item);
    else older.push(item);
  }

  return [
    { items: recent, label: 'Last 7 days' },
    { items: previous, label: 'Last 30 days' },
    { items: older, label: 'Older' },
  ].filter((group) => group.items.length > 0);
};

export const CustomerCaseHistory = ({
  active,
  activeConversationId,
  onNewChat,
  onOpenConversation,
  tenantSlug,
}: CustomerCaseHistoryProperties) => {
  const [errorMessage, setErrorMessage] = useState<string>();
  const [history, setHistory] = useState<readonly CustomerCaseHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    if (tenantSlug === undefined) return;
    setIsLoading(true);
    setErrorMessage(undefined);
    try {
      const data = await apiRead<readonly CustomerCaseHistoryItem[]>(
        `/api/support/conversations?tenantSlug=${encodeURIComponent(tenantSlug)}`,
      );
      setHistory(data);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Your chat history could not be loaded.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [tenantSlug]);

  useEffect(() => {
    if (active) void loadHistory();
  }, [active, loadHistory]);

  const groups = useMemo(() => groupHistory(history), [history]);

  return (
    <div className="case-history">
      <button className="case-history-new" onClick={onNewChat} type="button">
        <NewChatIcon />
        <span>New chat</span>
      </button>

      {tenantSlug === undefined ? (
        <div className="case-history-state">
          <strong>Sign in to view chat history</strong>
          <span>Your case conversations are available after you sign in.</span>
          <a
            className="button primary case-history-sign-in"
            href="/auth/sign-in?next=%2F%3Fsupport%3Dhistory"
          >
            Sign in
          </a>
        </div>
      ) : isLoading && history.length === 0 ? (
        <div className="case-history-state" role="status">
          <strong>Loading chat history…</strong>
        </div>
      ) : errorMessage !== undefined ? (
        <div className="case-history-state" role="alert">
          <strong>Chat history is temporarily unavailable</strong>
          <span>{errorMessage}</span>
          <button className="button secondary" onClick={() => void loadHistory()} type="button">
            Try again
          </button>
        </div>
      ) : groups.length === 0 ? (
        <div className="case-history-state">
          <strong>No case history yet</strong>
          <span>Cases that need follow-up will appear here.</span>
        </div>
      ) : (
        <div className="case-history-groups">
          {groups.map((group) => (
            <section
              aria-labelledby={`history-${group.label.replaceAll(' ', '-').toLowerCase()}`}
              key={group.label}
            >
              <h2 id={`history-${group.label.replaceAll(' ', '-').toLowerCase()}`}>
                {group.label}
              </h2>
              <div className="case-history-list">
                {group.items.map((item) => (
                  <button
                    aria-current={item.conversationId === activeConversationId ? 'true' : undefined}
                    aria-label={`Open ${item.subject}, ${item.status.replaceAll('_', ' ').toLowerCase()}`}
                    className="case-history-row"
                    key={item.caseId}
                    onClick={() => {
                      onOpenConversation(item.conversationId);
                    }}
                    type="button"
                  >
                    {item.subject}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
