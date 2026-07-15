'use client';

import { useState, type SyntheticEvent } from 'react';

import {
  PASSWORD_MINIMUM_LENGTH,
  PASSWORD_POLICY_MESSAGE,
  passwordMeetsPolicy,
} from '@aso/config/password-policy';

import { createBrowserSupabaseClient } from '../../../lib/supabase/browser';
import { apiWrite } from '../../shared/client-api';
import { readFormString } from '../../shared/form-value';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';

interface NewPasswordFormProperties {
  readonly acceptsInvite?: boolean;
}

const readInviteSessionFromFragment = () => {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = fragment.get('access_token');
  const refreshToken = fragment.get('refresh_token');
  if (window.location.hash.length > 1) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
  return accessToken === null || refreshToken === null
    ? undefined
    : { access_token: accessToken, refresh_token: refreshToken };
};

export const NewPasswordForm = ({ acceptsInvite = false }: NewPasswordFormProperties) => {
  const idempotencyKeys = useIdempotencyKeys();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(undefined);
    const form = new FormData(event.currentTarget);
    const password = readFormString(form, 'password');
    const confirmation = readFormString(form, 'confirmation');
    if (!passwordMeetsPolicy(password)) {
      setErrorMessage(PASSWORD_POLICY_MESSAGE);
      return;
    }
    if (password !== confirmation) {
      setErrorMessage('Make sure both password entries match.');
      return;
    }

    setIsSubmitting(true);
    let passwordSaved = false;
    try {
      const supabase = createBrowserSupabaseClient();
      const inviteSession = acceptsInvite ? readInviteSessionFromFragment() : undefined;
      if (inviteSession !== undefined) {
        const { error: sessionError } = await supabase.auth.setSession(inviteSession);
        if (sessionError !== null) {
          setErrorMessage('This link may have expired. Request a new one and try again.');
          return;
        }
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error !== null) {
        setErrorMessage('This link may have expired. Request a new one and try again.');
        return;
      }
      passwordSaved = true;

      if (acceptsInvite) {
        await apiWrite('/api/auth/accept-invite', {
          idempotencyKey: idempotencyKeys.get('accept-invite'),
        });
        idempotencyKeys.clear('accept-invite');
      }
      window.location.assign('/workspace');
    } catch {
      setErrorMessage(
        passwordSaved && acceptsInvite
          ? 'Your password was saved, but the invitation could not be activated. Contact an administrator.'
          : 'This link may have expired. Request a new one and try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      className="stack-form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
    >
      <label>
        New password
        <input
          autoComplete="new-password"
          aria-describedby={
            errorMessage === undefined ? 'password-hint' : 'password-hint password-error'
          }
          aria-invalid={errorMessage === undefined ? undefined : true}
          minLength={PASSWORD_MINIMUM_LENGTH}
          name="password"
          required
          type="password"
        />
      </label>
      <label>
        Confirm new password
        <input
          autoComplete="new-password"
          aria-describedby={errorMessage === undefined ? undefined : 'password-error'}
          aria-invalid={errorMessage === undefined ? undefined : true}
          minLength={PASSWORD_MINIMUM_LENGTH}
          name="confirmation"
          required
          type="password"
        />
      </label>
      <p className="field-hint" id="password-hint">
        {PASSWORD_POLICY_MESSAGE}
      </p>
      {errorMessage === undefined ? null : (
        <p className="form-alert" id="password-error" role="alert">
          {errorMessage}
        </p>
      )}
      <button className="button primary" disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Saving…' : acceptsInvite ? 'Accept invitation' : 'Save password'}
      </button>
    </form>
  );
};
