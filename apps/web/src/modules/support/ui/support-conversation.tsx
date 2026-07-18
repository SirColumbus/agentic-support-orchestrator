'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { z } from 'zod';

import type { Tables } from '../../../types/database.generated';
import { apiRead, apiWrite, ClientApiError } from '../../shared/client-api';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';
import {
  supportTopics,
  supportTopicSchema,
  type SupportMessageResult,
  type SupportTopic,
} from '../domain/contracts';

const conversationStorageKey = 'northstar-support-conversation';
const draftStorageKey = 'northstar-support-draft';
const agentDelayTimeoutMs = 15_000;
const activePollingIntervalMs = 750;
const delayedPollingIntervalMs = 5_000;
const agentDelayMessage =
  'Support is taking longer than expected. Your message is saved, and you can close this chat and return later.';

interface StoredDraft {
  readonly body: string;
  readonly topic: SupportTopic | null;
}

const storedDraftSchema = z
  .object({
    body: z.string().trim().min(1).max(4000),
    topic: supportTopicSchema.nullable(),
  })
  .strict();

interface Snapshot {
  readonly case: {
    readonly case_number: string;
    readonly id: string;
    readonly resolution_code: string | null;
    readonly resolution_summary: string | null;
    readonly state_version: number;
    readonly status: string;
    readonly subject: string;
  } | null;
  readonly caseMessages: readonly Tables<'case_messages'>[];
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
  readonly initialConversationId?: string | undefined;
  readonly inputReference: RefObject<HTMLTextAreaElement | null>;
  readonly onConversationIdChange: (conversationId: string | undefined) => void;
  readonly onConversationTitleChange: (title: string | undefined) => void;
  readonly onStartNewChat: () => void;
  readonly tenantSlug: string | undefined;
}

const readStoredDraft = (): StoredDraft | undefined => {
  const stored = window.sessionStorage.getItem(draftStorageKey);
  if (stored === null) return undefined;
  try {
    const parsed = storedDraftSchema.safeParse(JSON.parse(stored) as unknown);
    return parsed.success ? parsed.data : undefined;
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
  initialConversationId,
  inputReference,
  onConversationIdChange,
  onConversationTitleChange,
  onStartNewChat,
  tenantSlug,
}: SupportConversationProperties) => {
  const idempotencyKeys = useIdempotencyKeys();
  const [conversationId, setConversationId] = useState<string>();
  const [draft, setDraft] = useState('');
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isAgentDelayed, setIsAgentDelayed] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [localMessages, setLocalMessages] = useState<readonly LocalMessage[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<SupportTopic | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const resumedDraftReference = useRef(false);
  const snapshotRequestSequence = useRef(0);

  const loadSnapshot = useCallback(
    async (id: string) => {
      const requestSequence = ++snapshotRequestSequence.current;
      try {
        const data = await apiRead<Snapshot>(`/api/support/conversations/${id}`);
        if (requestSequence !== snapshotRequestSequence.current) return data;
        setSnapshot(data);
        setErrorMessage(undefined);
        if (data.conversation.status !== 'WAITING_FOR_AGENT') setIsAgentDelayed(false);
        return data;
      } catch (error) {
        if (requestSequence !== snapshotRequestSequence.current) return undefined;
        if (error instanceof ClientApiError && error.code === 'RESOURCE_NOT_FOUND') {
          window.sessionStorage.removeItem(conversationStorageKey);
          setConversationId(undefined);
          onConversationIdChange(undefined);
          setSnapshot(undefined);
          setErrorMessage(undefined);
          return undefined;
        }
        setErrorMessage(
          error instanceof Error ? error.message : 'The conversation could not be refreshed.',
        );
        return undefined;
      }
    },
    [onConversationIdChange],
  );

  const send = useCallback(
    async (body: string, topic: SupportTopic | null) => {
      const trimmed = body.trim();
      if (trimmed.length === 0 || trimmed.length > 4000 || tenantSlug === undefined) return;
      setIsSending(true);
      setIsAgentDelayed(false);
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
        onConversationIdChange(result.conversationId);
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
    [conversationId, idempotencyKeys, loadSnapshot, onConversationIdChange, tenantSlug],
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
    const storedConversationId =
      initialConversationId ?? window.sessionStorage.getItem(conversationStorageKey);
    if (storedConversationId !== null) {
      window.sessionStorage.setItem(conversationStorageKey, storedConversationId);
      setConversationId(storedConversationId);
      onConversationIdChange(storedConversationId);
      void loadSnapshot(storedConversationId);
      return;
    }
    if (resumedDraftReference.current) return;
    resumedDraftReference.current = true;
    const storedDraft = readStoredDraft();
    if (storedDraft !== undefined) void send(storedDraft.body, storedDraft.topic);
  }, [initialConversationId, loadSnapshot, onConversationIdChange, send, tenantSlug]);

  const isWaitingForAgent = snapshot?.conversation.status === 'WAITING_FOR_AGENT';

  useEffect(() => {
    if (!isWaitingForAgent) return;
    const timeout = window.setTimeout(() => {
      setIsAgentDelayed(true);
    }, agentDelayTimeoutMs);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [conversationId, isWaitingForAgent]);

  const shouldPoll = isWaitingForAgent || snapshot?.case?.status === 'ACTION_IN_PROGRESS';

  useEffect(() => {
    if (conversationId === undefined || !shouldPoll) return;
    let cancelled = false;
    let timeout: number | undefined;
    const pollingInterval = isAgentDelayed ? delayedPollingIntervalMs : activePollingIntervalMs;
    const scheduleNextPoll = () => {
      timeout = window.setTimeout(() => {
        void loadSnapshot(conversationId).finally(() => {
          if (!cancelled) scheduleNextPoll();
        });
      }, pollingInterval);
    };
    scheduleNextPoll();
    return () => {
      cancelled = true;
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [conversationId, isAgentDelayed, loadSnapshot, shouldPoll]);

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
    if (conversationId !== undefined && snapshot?.case?.status === 'NEEDS_INFO') {
      const trimmed = draft.trim();
      const supportCase = snapshot.case;
      setIsSending(true);
      setErrorMessage(undefined);
      setLocalMessages((current) => [
        ...current,
        { body: trimmed, id: crypto.randomUUID(), role: 'CUSTOMER' },
      ]);
      const intent = `case-information-${supportCase.id}-${supportCase.state_version.toString()}`;
      void apiWrite(`/api/cases/${supportCase.id}/provide-information`, {
        caseId: supportCase.id,
        expectedStateVersion: supportCase.state_version,
        idempotencyKey: idempotencyKeys.get(intent),
        responseText: trimmed,
      })
        .then(async () => {
          idempotencyKeys.clear(intent);
          setDraft('');
          setLocalMessages([]);
          await loadSnapshot(conversationId);
        })
        .catch((error: unknown) => {
          setErrorMessage(
            error instanceof Error ? error.message : 'The information could not be sent.',
          );
        })
        .finally(() => {
          setIsSending(false);
        });
      return;
    }
    void send(draft, selectedTopic);
  };

  const messages = snapshot?.messages ?? [];
  const caseMessages = snapshot?.caseMessages ?? [];
  const conversationTitle =
    messages.find((message) => message.role === 'CUSTOMER')?.body ??
    localMessages.find((message) => message.role === 'CUSTOMER')?.body;
  useEffect(() => {
    onConversationTitleChange(conversationTitle);
  }, [conversationTitle, onConversationTitleChange]);
  const transcriptItems = useMemo(
    () =>
      [
        ...messages.map((message) => ({
          createdAt: message.created_at,
          message,
          type: 'conversation' as const,
        })),
        ...caseMessages.map((message) => ({
          createdAt: message.created_at,
          message,
          type: 'case' as const,
        })),
      ].toSorted((left, right) =>
        left.createdAt === right.createdAt
          ? left.message.id.localeCompare(right.message.id)
          : left.createdAt.localeCompare(right.createdAt),
      ),
    [caseMessages, messages],
  );
  const hasConversation = transcriptItems.length > 0 || localMessages.length > 0;
  const isClosed = snapshot?.case?.status === 'RESOLVED' || snapshot?.case?.status === 'CANCELLED';
  const inlineMessage = isOffline
    ? 'You are offline. Reconnect to send this message.'
    : (errorMessage ?? (isAgentDelayed ? agentDelayMessage : undefined));
  const inlineMessageRole = isOffline || errorMessage !== undefined ? 'alert' : 'status';

  return (
    <div className="support-conversation">
      <div
        aria-label="Support conversation messages"
        aria-live="polite"
        aria-relevant="additions text"
        className="support-transcript"
        role="log"
        tabIndex={0}
      >
        {!hasConversation ? (
          <div className="support-welcome">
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
        {transcriptItems.map((item) => {
          if (item.type === 'conversation') {
            const message = item.message;
            return message.role === 'PROGRESS' ? (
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
            );
          }

          const message = item.message;
          const isCustomer = message.kind === 'INFORMATION_RESPONSE';
          return (
            <article
              className={`support-bubble support-bubble-${isCustomer ? 'customer' : 'agent'}`}
              key={message.id}
            >
              <span>{isCustomer ? 'You' : 'Northstar'}</span>
              <p>{message.body}</p>
            </article>
          );
        })}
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
          <div className="support-case-card" role="status">
            <span>Trackable case · {snapshot.case.case_number}</span>
            <strong>{snapshot.case.subject}</strong>
            <small>Status: {snapshot.case.status.replaceAll('_', ' ').toLocaleLowerCase()}</small>
          </div>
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
        {snapshot?.case?.resolution_summary === null ||
        snapshot?.case?.resolution_summary === undefined ? null : (
          <div className="support-resolution-card" role="status">
            <span>Case outcome</span>
            <strong>{snapshot.case.resolution_summary}</strong>
            {snapshot.case.resolution_code === null ? null : (
              <small>{snapshot.case.resolution_code.replaceAll('_', ' ').toLowerCase()}</small>
            )}
          </div>
        )}
      </div>
      <div className="support-composer-region">
        {inlineMessage === undefined ? null : (
          <p
            className={`support-inline-alert${inlineMessageRole === 'status' ? ' support-inline-status' : ''}`}
            role={inlineMessageRole}
          >
            {inlineMessage}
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
        {isClosed ? (
          <div className="support-closed-case">
            <span>This case is closed. Start a new chat if you need anything else.</span>
            <button onClick={onStartNewChat} type="button">
              New chat
            </button>
          </div>
        ) : (
          <form className="support-composer" onSubmit={submit}>
            <span aria-hidden="true" className="support-composer-add">
              +
            </span>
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
        )}
        <p className="support-disclosure">
          {tenantSlug === undefined
            ? 'Sign in is required before the agent can access or save account context.'
            : 'AI can recommend and organize evidence. It cannot approve or execute refunds.'}
        </p>
      </div>
    </div>
  );
};
