'use client';

import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';

import { apiWrite } from '../../shared/client-api';
import { readFormString } from '../../shared/form-value';
import { useHydrated } from '../../shared/use-hydrated';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';

interface AgentCaseActionsProperties {
  readonly assignedMembershipId: string | null;
  readonly caseId: string;
  readonly currentMembershipId: string;
  readonly orderReference: string;
  readonly stateVersion: number;
  readonly status: string;
  readonly workflowType: string;
}

type ActionPanel = 'close' | 'information' | 'message' | 'note' | 'refund';

const readOnlyCopy: Readonly<Record<string, { readonly body: string; readonly title: string }>> = {
  ACTION_IN_PROGRESS: {
    body: 'The independently approved action is being processed by the controlled worker.',
    title: 'Action in progress',
  },
  CANCELLED: {
    body: 'Cancelled cases remain read-only. A later request must create a linked case.',
    title: 'Case cancelled',
  },
  ESCALATED: {
    body: 'A specialist must resolve the recorded escalation before this case can move forward.',
    title: 'Specialist review required',
  },
  PENDING_APPROVAL: {
    body: 'A different authorized approver must review the proposal. Agents cannot approve their own work.',
    title: 'Independent approval pending',
  },
  RESOLVED: {
    body: 'This case has a recorded terminal outcome and is available for review only.',
    title: 'Case resolved',
  },
  SUBMITTED: {
    body: 'This case is already assigned. Only the assigned agent can continue the workflow.',
    title: 'Assignment required',
  },
};

export const AgentCaseActions = ({
  assignedMembershipId,
  caseId,
  currentMembershipId,
  orderReference,
  stateVersion,
  status,
  workflowType,
}: AgentCaseActionsProperties) => {
  const idempotencyKeys = useIdempotencyKeys();
  const isHydrated = useHydrated();
  const router = useRouter();
  const [activePanel, setActivePanel] = useState<ActionPanel>('message');
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const isAssigned = assignedMembershipId === currentMembershipId;
  const canCommunicate = isAssigned && ['IN_REVIEW', 'NEEDS_INFO'].includes(status);
  const canReview = isAssigned && status === 'IN_REVIEW';

  const command = async (
    path: string,
    body: Readonly<Record<string, unknown>>,
  ): Promise<boolean> => {
    setErrorMessage(undefined);
    setIsBusy(true);
    try {
      await apiWrite(path, {
        ...body,
        expectedStateVersion: stateVersion,
        idempotencyKey: idempotencyKeys.get(path),
      });
      idempotencyKeys.clear(path);
      router.refresh();
      return true;
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'The request could not be completed.',
      );
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const submitText = async (
    event: SyntheticEvent<HTMLFormElement>,
    path: string,
    field: string,
    extra?: Record<string, unknown>,
  ) => {
    event.preventDefault();
    const form = event.currentTarget;
    const succeeded = await command(path, {
      ...extra,
      [field]: readFormString(new FormData(form), field),
    });
    if (succeeded) form.reset();
  };

  const closeCase = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await command(`/api/operations/cases/${caseId}/close`, {
      resolutionCode: readFormString(form, 'resolutionCode'),
      resolutionSummary: readFormString(form, 'resolutionSummary'),
    });
  };

  const prepareRefund = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = readFormString(form, 'amount');
    setErrorMessage(undefined);
    if (!/^\d+(?:\.\d{1,2})?$/u.test(amount) || Number(amount) <= 0) {
      setErrorMessage('Enter a positive amount with no more than two decimal places.');
      return;
    }
    await command(`/api/operations/cases/${caseId}/refund-proposals`, {
      amountMinor: Math.round(Number(amount) * 100),
      currency: readFormString(form, 'currency'),
      reasonCode: readFormString(form, 'reasonCode'),
      transactionReference: readFormString(form, 'transactionReference'),
    });
  };

  const actionButtons: readonly {
    readonly label: string;
    readonly panel: ActionPanel;
  }[] = [
    { label: 'Reply', panel: 'message' },
    { label: 'Internal note', panel: 'note' },
    ...(canReview
      ? [
          { label: 'Request info', panel: 'information' as const },
          ...(workflowType === 'REFUND'
            ? [{ label: 'Refund proposal', panel: 'refund' as const }]
            : []),
          { label: 'Close', panel: 'close' as const },
        ]
      : []),
  ];

  const readOnlyState = readOnlyCopy[status] ?? {
    body: 'No case action is available in the current workflow state.',
    title: 'Review only',
  };

  return (
    <section className="agent-actions" aria-labelledby="agent-actions-title" id="case-actions">
      <div className="agent-actions-heading">
        <div>
          <span>Workflow</span>
          <h2 id="agent-actions-title">Case actions</h2>
        </div>
        {isAssigned ? <span className="agent-owner-badge">Assigned to you</span> : null}
      </div>

      {status === 'SUBMITTED' && assignedMembershipId === null ? (
        <div className="agent-action-state">
          <span className="agent-action-symbol" aria-hidden="true">
            +
          </span>
          <h3>Take ownership</h3>
          <p>Claim this case to unlock customer communication and review actions.</p>
          <button
            className="button primary"
            disabled={!isHydrated || isBusy}
            onClick={() => {
              void command(`/api/operations/cases/${caseId}/claim`, {});
            }}
            type="button"
          >
            {isBusy ? 'Claiming…' : 'Claim case'}
          </button>
        </div>
      ) : null}

      {canCommunicate ? (
        <>
          <p className="agent-actions-intro">
            Choose the action that moves this case forward. Customer replies and internal notes
            remain separate.
          </p>
          <div aria-label="Available case actions" className="agent-action-picker">
            {actionButtons.map((action) => (
              <button
                aria-pressed={activePanel === action.panel}
                className={activePanel === action.panel ? 'is-active' : undefined}
                disabled={isBusy}
                key={action.panel}
                onClick={() => {
                  setActivePanel(action.panel);
                }}
                type="button"
              >
                {action.label}
              </button>
            ))}
          </div>

          <form
            className="stack-form case-action-form"
            hidden={activePanel !== 'message'}
            onSubmit={(event) => {
              void submitText(event, `/api/cases/${caseId}/messages`, 'body', {
                internal: false,
              });
            }}
          >
            <div className="case-action-form-heading">
              <h3>Reply to customer</h3>
              <span>Customer visible</span>
            </div>
            <label>
              Customer-visible message
              <textarea maxLength={4_000} minLength={1} name="body" required rows={4} />
            </label>
            <button className="button primary" disabled={isBusy} type="submit">
              {isBusy ? 'Sending…' : 'Send message'}
            </button>
          </form>

          <form
            className="stack-form case-action-form case-action-internal"
            hidden={activePanel !== 'note'}
            onSubmit={(event) => {
              void submitText(event, `/api/cases/${caseId}/messages`, 'body', {
                internal: true,
              });
            }}
          >
            <div className="case-action-form-heading">
              <h3>Add internal note</h3>
              <span>Staff only</span>
            </div>
            <p>This note is never included in the customer-visible conversation.</p>
            <label>
              Internal note
              <textarea maxLength={4_000} minLength={1} name="body" required rows={4} />
            </label>
            <button className="button secondary" disabled={isBusy} type="submit">
              {isBusy ? 'Adding…' : 'Add note'}
            </button>
          </form>

          {canReview && workflowType === 'REFUND' ? (
            <form
              className="stack-form case-action-form case-action-refund"
              hidden={activePanel !== 'refund'}
              onSubmit={(event) => {
                void prepareRefund(event);
              }}
            >
              <div className="case-action-form-heading">
                <h3>Prepare refund proposal</h3>
                <span>Independent approval</span>
              </div>
              <p>
                This fixture-provider proposal cannot execute until a different approver accepts it.
              </p>
              <label>
                Transaction reference
                <input
                  defaultValue={orderReference}
                  maxLength={100}
                  minLength={3}
                  name="transactionReference"
                  required
                />
              </label>
              <div className="form-row">
                <label>
                  Amount
                  <input inputMode="decimal" name="amount" placeholder="49.99" required />
                </label>
                <label>
                  Currency
                  <select defaultValue="USD" name="currency">
                    <option value="USD">USD</option>
                    <option value="GBP">GBP</option>
                    <option value="NGN">NGN</option>
                  </select>
                </label>
              </div>
              <label>
                Policy reason
                <select name="reasonCode">
                  <option value="NOT_RECEIVED">Not received</option>
                  <option value="DUPLICATE_CHARGE">Duplicate charge</option>
                  <option value="DEFECTIVE_NOT_AS_DESCRIBED">Defective / not as described</option>
                  <option value="SERVICE_NOT_DELIVERED">Service not delivered</option>
                  <option value="CANCELLED_BEFORE_FULFILLMENT">Cancelled before fulfillment</option>
                  <option value="COURTESY">Courtesy</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
              <button className="button primary" disabled={isBusy} type="submit">
                {isBusy ? 'Preparing…' : 'Send for independent approval'}
              </button>
            </form>
          ) : null}

          {canReview ? (
            <form
              className="stack-form case-action-form"
              hidden={activePanel !== 'information'}
              onSubmit={(event) => {
                void submitText(
                  event,
                  `/api/operations/cases/${caseId}/request-information`,
                  'requestText',
                );
              }}
            >
              <div className="case-action-form-heading">
                <h3>Request information</h3>
                <span>Customer visible</span>
              </div>
              <p>The case will wait for the customer after this request is sent.</p>
              <label>
                Specific information needed
                <textarea maxLength={1_000} minLength={3} name="requestText" required rows={4} />
              </label>
              <button className="button primary" disabled={isBusy} type="submit">
                {isBusy ? 'Sending…' : 'Send request'}
              </button>
            </form>
          ) : null}

          {canReview ? (
            <form
              className="stack-form case-action-form case-action-close"
              hidden={activePanel !== 'close'}
              onSubmit={(event) => {
                void closeCase(event);
              }}
            >
              <div className="case-action-form-heading">
                <h3>Close without action</h3>
                <span>Terminal action</span>
              </div>
              <p>Closing records a final outcome and makes this case read-only.</p>
              <label>
                Reason
                <select name="resolutionCode">
                  <option value="ANSWERED">Question answered</option>
                  <option value="DUPLICATE_CASE">Duplicate case</option>
                  <option value="NO_ACTION_REQUIRED">No action required</option>
                </select>
              </label>
              <label>
                Customer-safe summary
                <textarea
                  maxLength={1_000}
                  minLength={3}
                  name="resolutionSummary"
                  required
                  rows={4}
                />
              </label>
              <button className="button danger-quiet" disabled={isBusy} type="submit">
                {isBusy ? 'Closing…' : 'Close case'}
              </button>
            </form>
          ) : null}
        </>
      ) : null}

      {assignedMembershipId !== null && !isAssigned ? (
        <div className="agent-action-state is-read-only">
          <span className="agent-action-symbol" aria-hidden="true">
            ·
          </span>
          <h3>Assigned to another agent</h3>
          <p>You can review this record, but only the assigned agent can change it.</p>
        </div>
      ) : null}

      {!canCommunicate &&
      !(status === 'SUBMITTED' && assignedMembershipId === null) &&
      !(assignedMembershipId !== null && !isAssigned) ? (
        <div className="agent-action-state is-read-only">
          <span className="agent-action-symbol" aria-hidden="true">
            ·
          </span>
          <h3>{readOnlyState.title}</h3>
          <p>{readOnlyState.body}</p>
        </div>
      ) : null}

      {errorMessage === undefined ? null : (
        <p className="form-alert" role="alert">
          {errorMessage}
        </p>
      )}
    </section>
  );
};
