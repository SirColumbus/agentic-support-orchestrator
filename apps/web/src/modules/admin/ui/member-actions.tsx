'use client';

import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';

import { apiWrite } from '../../shared/client-api';
import { readFormString } from '../../shared/form-value';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';

export const InviteMemberForm = ({ tenantSlug }: { readonly tenantSlug: string }) => {
  const idempotencyKeys = useIdempotencyKeys();
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const [role, setRole] = useState<'agent' | 'customer'>('customer');
  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(undefined);
    setIsBusy(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await apiWrite('/api/admin/members/invite', {
        customerReference: readFormString(data, 'customerReference'),
        displayName: readFormString(data, 'displayName'),
        email: readFormString(data, 'email'),
        idempotencyKey: idempotencyKeys.get('invite-member'),
        role,
        tenantSlug,
      });
      idempotencyKeys.clear('invite-member');
      form.reset();
      setRole('customer');
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'The invitation could not be sent.');
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <form
      className="stack-form admin-form"
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <div className="two-fields">
        <label>
          Full name
          <input maxLength={120} minLength={1} name="displayName" required />
        </label>
        <label>
          Email address
          <input autoComplete="off" maxLength={320} name="email" required type="email" />
        </label>
      </div>
      <div className="two-fields">
        <label>
          Role
          <select
            onChange={(event) => {
              setRole(event.target.value as typeof role);
            }}
            value={role}
          >
            <option value="customer">Customer</option>
            <option value="agent">Agent</option>
          </select>
        </label>
        {role === 'customer' ? (
          <label>
            Customer reference
            <input maxLength={40} minLength={3} name="customerReference" required />
          </label>
        ) : null}
      </div>
      <p className="field-hint">
        Approver and administrator grants require a separate two-administrator control and are
        unavailable here.
      </p>
      {errorMessage === undefined ? null : (
        <p className="form-alert" role="alert">
          {errorMessage}
        </p>
      )}
      <button className="button primary" disabled={isBusy} type="submit">
        {isBusy ? 'Sending…' : 'Send invitation'}
      </button>
    </form>
  );
};

export const DisableMembershipButton = ({ membershipId }: { readonly membershipId: string }) => {
  const idempotencyKeys = useIdempotencyKeys();
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const disable = async () => {
    if (!window.confirm('Disable this tenant membership? The member will immediately lose access.'))
      return;
    setIsBusy(true);
    try {
      await apiWrite(`/api/admin/members/${membershipId}/disable`, {
        idempotencyKey: idempotencyKeys.get(`disable:${membershipId}`),
      });
      idempotencyKeys.clear(`disable:${membershipId}`);
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'The membership could not be disabled.',
      );
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <div>
      <button
        className="button danger-quiet small"
        disabled={isBusy}
        onClick={() => {
          void disable();
        }}
        type="button"
      >
        {isBusy ? 'Disabling…' : 'Disable'}
      </button>
      {errorMessage === undefined ? null : (
        <p className="inline-error" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  );
};
