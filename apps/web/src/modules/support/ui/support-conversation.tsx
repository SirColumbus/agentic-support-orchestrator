'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
  type SyntheticEvent,
} from 'react';

import type { Tables } from '../../../types/database.generated';
import { apiRead, apiWrite } from '../../shared/client-api';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';
import { supportTopics, type SupportMessageResult, type SupportTopic } from '../domain/contracts';

const conversationStorageKey = 'northstar-support-conversation';
const draftStorageKey = 'northstar-support-draft';

interface StoredDraft {
  readonly body: string;
  readonly topic: SupportTopic | null;
}

interface Snapshot {
  readonly case: {
    readonly case_number: string;
    readonly id: string;
    readonly status: string;
  } | null;
  readonly conversation: Tables<'support_conversations'>;
  readonly execution: {
    readonly id: string;
    readonly provider_mode: string;
    readonly status: string;
  } | null;
  readonly messages: readonly Tables<'conversation_messages'>[];
  readonly proposal: {
    readonly amount_minor: number;
    readonly currency: string;
    readonly id: string;
    readonly provider_mode: string;
    readonly status: string;
  } | null;
}

interface LocalMessage {
  readonly body: string;
  readonly id: string;
  readonly role: 'AGENT' | 'CUSTOMER';
}

interface SupportConversationProperties {
  readonly inputReference: RefObject<HTMLTextAreaElement | null>;
  readonly tenantSlug: string | undefined;
}

const readStoredDraft = (): StoredDraft | undefined => {
  const stored = window.sessionStorage.getItem(draftStorageKey);
  if (stored === null) return undefined;
  try {
    const parsed = JSON.parse(stored) as Partial<StoredDraft>;
    if (typeof parsed.body !== 'string' || parsed.body.trim().length === 0) return undefined;
    return {
      body: parsed.body.slice(0, 4000),
      topic: typeof parsed.topic === 'string' ? parsed.topic : null,
    };
  } catch {
    return undefined;
  }
};

const progressLabels: Readonly<Record<string, string>> = {
  ACTION_COMPLETED: 'Approved action completed',
  AGENT_UNAVAILABLE: 'Support agent unavailable',
  CHECKING_ORDER: 'Waiting for an order or transaction reference',
  COMPLETING_ACTION: 'Completing the approved action',
  PREPARING_APPROVAL: 'Waiting for independent approval',
  REQUEST_APPROVED: 'Request approved',
  REVIEWING_POLICY: 'Waiting for specialist policy review',
  UNDERSTANDING_REQUEST: 'Understanding your request',
  WAITING_FOR_SPECIALIST: 'Waiting for a support specialist',
};

export const SupportConversation = ({
  inputReference,
  tenantSlug,
}: SupportConversationProperties) => {
  const idempotencyKeys = useIdempotencyKeys();
  const [conversationId, setConversationId] = useState<string>();
  const [draft, setDraft] = useState('');
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isOffline, setIsOffline] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [localMessages, setLocalMessages] = useState<readonly LocalMessage[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<SupportTopic | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const resumedDraftReference = useRef(false);

  const loadSnapshot = useCallback(async (id: string) => {
    try {
      const data = await apiRead<Snapshot>(`/api/support/conversations/${id}`);
      setSnapshot(data);
      setErrorMessage(undefined);
      return data;
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'The conversation could not be refreshed.',
      );
      return undefined;
    }
  }, []);

  const send = useCallback(
    async (body: string, topic: SupportTopic | null) => {
      const trimmed = body.trim();
      if (trimmed.length === 0 || trimmed.length > 4000 || tenantSlug === undefined) return;
      setIsSending(true);
      setErrorMessage(undefined);
      setLocalMessages((current) => [
        ...current,
        { body: trimmed, id: crypto.randomUUID(), role: 'CUSTOMER' },
      ]);
      const intent = `support-message-${conversationId ?? 'new'}`;
      try {
        const result = await apiWrite<SupportMessageResult>('/api/support/messages', {
          body: trimmed,
          conversationId: conversationId ?? null,
          idempotencyKey: idempotencyKeys.get(intent),
          tenantSlug,
          topic,
        });
        idempotencyKeys.clear(intent);
        window.sessionStorage.setItem(conversationStorageKey, result.conversationId);
        window.sessionStorage.removeItem(draftStorageKey);
        setConversationId(result.conversationId);
        setDraft('');
        setSelectedTopic(null);
        setLocalMessages([]);
        await loadSnapshot(result.conversationId);
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : 'The message could not be sent.');
      } finally {
        setIsSending(false);
      }
    },
    [conversationId, idempotencyKeys, loadSnapshot, tenantSlug],
  );

  useEffect(() => {
    const updateOnlineState = () => {
      setIsOffline(!navigator.onLine);
    };
    updateOnlineState();
    window.addEventListener('offline', updateOnlineState);
    window.addEventListener('online', updateOnlineState);
    return () => {
      window.removeEventListener('offline', updateOnlineState);
      window.removeEventListener('online', updateOnlineState);
    };
  }, []);

  useEffect(() => {
    if (tenantSlug === undefined) return;
    const storedConversationId = window.sessionStorage.getItem(conversationStorageKey);
    if (storedConversationId !== null) {
      setConversationId(storedConversationId);
      void loadSnapshot(storedConversationId);
      return;
    }
    if (resumedDraftReference.current) return;
    resumedDraftReference.current = true;
    const storedDraft = readStoredDraft();
    if (storedDraft !== undefined) void send(storedDraft.body, storedDraft.topic);
  }, [loadSnapshot, send, tenantSlug]);

  useEffect(() => {
    if (conversationId === undefined || snapshot === undefined) return;
    const shouldPoll =
      snapshot.conversation.status === 'WAITING_FOR_AGENT' ||
      snapshot.case?.status === 'ACTION_IN_PROGRESS';
    if (!shouldPoll) return;
    const interval = window.setInterval(() => {
      void loadSnapshot(conversationId);
    }, 750);
    return () => {
      window.clearInterval(interval);
    };
  }, [conversationId, loadSnapshot, snapshot]);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isOffline || isSending || draft.trim().length === 0) return;
    if (tenantSlug === undefined) {
      const storedDraft: StoredDraft = { body: draft.trim(), topic: selectedTopic };
      window.sessionStorage.setItem(draftStorageKey, JSON.stringify(storedDraft));
      setLocalMessages([
        { body: storedDraft.body, id: crypto.randomUUID(), role: 'CUSTOMER' },
        {
          body: 'Please sign in so I can save this conversation and create a trackable case if one is needed.',
          id: crypto.randomUUID(),
          role: 'AGENT',
        },
      ]);
      setDraft('');
      return;
    }
    void send(draft, selectedTopic);
  };

  const messages = snapshot?.messages ?? [];
  const hasConversation = messages.length > 0 || localMessages.length > 0;

  return (
    <div className="support-conversation">
      <div className="support-transcript" aria-live="polite" aria-relevant="additions text">
        {!hasConversation ? (
          <div className="support-welcome">
            <span className="support-agent-mark" aria-hidden="true">
              N
            </span>
            <p className="eyebrow">Northstar Support</p>
            <h2 id="contact-title">How can we help?</h2>
            <p>
              Ask naturally. The support agent can organize context and recommend next steps, but
              people approve consequential actions.
            </p>
            <div className="support-topic-chips" aria-label="Common support topics">
              {supportTopics.map((topic) => (
                <button
                  aria-pressed={selectedTopic === topic.value}
                  key={topic.label}
                  onClick={() => {
                    setSelectedTopic(topic.value);
                    setDraft(`I need help with ${topic.label.toLocaleLowerCase()}.`);
                    inputReference.current?.focus();
                  }}
                  type="button"
                >
                  {topic.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {messages.map((message) =>
          message.role === 'PROGRESS' ? (
            <div className="support-progress" key={message.id} role="status">
              <span aria-hidden="true" />
              {progressLabels[message.progress_code ?? ''] ?? message.body}
            </div>
          ) : (
            <article
              className={`support-bubble support-bubble-${message.role.toLocaleLowerCase()}`}
              key={message.id}
            >
              <span>{message.role === 'CUSTOMER' ? 'You' : 'Northstar'}</span>
              <p>{message.body}</p>
            </article>
          ),
        )}
        {localMessages.map((message) => (
          <article
            className={`support-bubble support-bubble-${message.role.toLocaleLowerCase()}`}
            key={message.id}
          >
            <span>{message.role === 'CUSTOMER' ? 'You' : 'Northstar'}</span>
            <p>{message.body}</p>
          </article>
        ))}
        {snapshot?.case === null || snapshot?.case === undefined ? null : (
          <a
            className="support-case-card"
            href={`/${tenantSlug ?? ''}/support/cases/${snapshot.case.id}`}
          >
            <span>Trackable case</span>
            <strong>{snapshot.case.case_number}</strong>
            <small>{snapshot.case.status.replaceAll('_', ' ').toLocaleLowerCase()}</small>
          </a>
        )}
        {snapshot?.proposal === null || snapshot?.proposal === undefined ? null : (
          <div className="support-action-card">
            <span>Refund proposal · fixture provider</span>
            <strong>{snapshot.proposal.status.replaceAll('_', ' ').toLocaleLowerCase()}</strong>
            <small>
              {(snapshot.proposal.amount_minor / 100).toLocaleString('en', {
                currency: snapshot.proposal.currency,
                style: 'currency',
              })}
            </small>
          </div>
        )}
      </div>
      <div className="support-composer-region">
        {errorMessage === undefined && !isOffline ? null : (
          <p className="support-inline-alert" role="alert">
            {isOffline ? 'You are offline. Reconnect to send this message.' : errorMessage}
          </p>
        )}
        {tenantSlug === undefined && localMessages.length > 0 ? (
          <a
            className="button primary support-sign-in"
            href="/auth/sign-in?next=%2F%3Fsupport%3Dopen"
          >
            Sign in to continue
          </a>
        ) : null}
        <form className="support-composer" onSubmit={submit}>
          <label>
            <span className="sr-only">Message Northstar Support</span>
            <textarea
              disabled={isSending}
              maxLength={4000}
              onChange={(event) => {
                setDraft(event.target.value);
              }}
              placeholder="Message Northstar Support…"
              ref={inputReference}
              rows={1}
              value={draft}
            />
          </label>
          <button
            aria-label={isSending ? 'Sending message' : 'Send message'}
            disabled={isOffline || isSending || draft.trim().length === 0}
            type="submit"
          >
            {isSending ? '…' : '↑'}
          </button>
        </form>
        <p className="support-disclosure">
          {tenantSlug === undefined
            ? 'Sign in is required before the agent can access or save account context.'
            : 'AI can recommend and organize evidence. It cannot approve or execute refunds.'}
        </p>
      </div>
    </div>
  );
};
