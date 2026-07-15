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
  readonly stateVersion: number;
  readonly status: string;
}

export const AgentCaseActions = ({
  assignedMembershipId,
  caseId,
  currentMembershipId,
  stateVersion,
  status,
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
