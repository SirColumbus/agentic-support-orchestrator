'use client';

import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';

import { apiWrite } from '../../shared/client-api';
import { readFormString } from '../../shared/form-value';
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
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const isAssigned = assignedMembershipId === currentMembershipId;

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

  return (
    <section className="agent-actions" aria-labelledby="agent-actions-title">
      <h2 id="agent-actions-title">Case actions</h2>
      {status === 'SUBMITTED' && assignedMembershipId === null ? (
        <div className="action-card">
          <h3>Take ownership</h3>
          <p>Claim this case before reviewing or messaging the customer.</p>
          <button
            className="button primary"
            disabled={isBusy}
            onClick={() => {
              void command(`/api/operations/cases/${caseId}/claim`, {});
            }}
            type="button"
          >
            Claim case
          </button>
        </div>
      ) : null}
      {isAssigned && ['IN_REVIEW', 'NEEDS_INFO'].includes(status) ? (
        <>
          <form
            className="stack-form action-card"
            onSubmit={(event) => {
              void submitText(event, `/api/cases/${caseId}/messages`, 'body', {
                internal: false,
              });
            }}
          >
            <h3>Message customer</h3>
            <label>
              Customer-visible message
              <textarea maxLength={4_000} minLength={1} name="body" required rows={3} />
            </label>
            <button className="button secondary" disabled={isBusy} type="submit">
              Send message
            </button>
          </form>
          <form
            className="stack-form action-card internal-card"
            onSubmit={(event) => {
              void submitText(event, `/api/cases/${caseId}/messages`, 'body', {
                internal: true,
              });
            }}
          >
            <h3>Add internal note</h3>
            <p>Only assigned support staff can see this note.</p>
            <label>
              Internal note
              <textarea maxLength={4_000} minLength={1} name="body" required rows={3} />
            </label>
            <button className="button secondary" disabled={isBusy} type="submit">
              Add note
            </button>
          </form>
        </>
      ) : null}
      {isAssigned && status === 'IN_REVIEW' ? (
        workflowType === 'REFUND' ? (
          <form
            className="stack-form action-card approval-card"
            onSubmit={(event) => {
              void prepareRefund(event);
            }}
          >
            <h3>Prepare refund proposal</h3>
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
              Send for independent approval
            </button>
          </form>
        ) : null
      ) : null}
      {isAssigned && status === 'IN_REVIEW' ? (
        <form
          className="stack-form action-card"
          onSubmit={(event) => {
            void submitText(
              event,
              `/api/operations/cases/${caseId}/request-information`,
              'requestText',
            );
          }}
        >
          <h3>Request information</h3>
          <label>
            Specific information needed
            <textarea maxLength={1_000} minLength={3} name="requestText" required rows={3} />
          </label>
          <button className="button secondary" disabled={isBusy} type="submit">
            Send request
          </button>
        </form>
      ) : null}
      {isAssigned && status === 'IN_REVIEW' ? (
        <form
          className="stack-form action-card"
          onSubmit={(event) => {
            void closeCase(event);
          }}
        >
          <h3>Close without action</h3>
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
            <textarea maxLength={1_000} minLength={3} name="resolutionSummary" required rows={3} />
          </label>
          <button className="button danger-quiet" disabled={isBusy} type="submit">
            Close case
          </button>
        </form>
      ) : null}
      {assignedMembershipId !== null && !isAssigned ? (
        <div className="action-card">
          <h3>Assigned to another agent</h3>
          <p>You can review this case, but only the assigned agent can change it.</p>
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
