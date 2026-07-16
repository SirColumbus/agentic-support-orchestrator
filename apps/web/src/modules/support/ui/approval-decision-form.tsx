'use client';

import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';

import { apiWrite } from '../../shared/client-api';
import { readFormString } from '../../shared/form-value';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';

interface ApprovalDecisionFormProperties {
  readonly proposalId: string;
}

export const ApprovalDecisionForm = ({ proposalId }: ApprovalDecisionFormProperties) => {
  const idempotencyKeys = useIdempotencyKeys();
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  const decide = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const decision = readFormString(form, 'decision');
    const intent = `refund-${proposalId}-${decision.toLocaleLowerCase()}`;
    setErrorMessage(undefined);
    setIsBusy(true);
    try {
      await apiWrite(`/api/approvals/refund-proposals/${proposalId}/decision`, {
        decision,
        idempotencyKey: idempotencyKeys.get(intent),
        rationale: readFormString(form, 'rationale'),
      });
      idempotencyKeys.clear(intent);
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'The approval decision could not be recorded.',
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <form className="stack-form approval-decision-form" onSubmit={(event) => void decide(event)}>
      <label>
        Decision rationale
        <textarea maxLength={1000} minLength={3} name="rationale" required rows={3} />
      </label>
      <div className="button-row wrap">
        <button
          className="button primary"
          disabled={isBusy}
          name="decision"
          type="submit"
          value="APPROVE"
        >
          Approve and queue action
        </button>
        <button
          className="button danger-quiet"
          disabled={isBusy}
          name="decision"
          type="submit"
          value="REJECT"
        >
          Reject proposal
        </button>
      </div>
      {errorMessage === undefined ? null : (
        <p className="form-alert" role="alert">
          {errorMessage}
        </p>
      )}
    </form>
  );
};
