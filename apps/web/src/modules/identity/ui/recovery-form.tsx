'use client';

import { useState, type SyntheticEvent } from 'react';
import { z } from 'zod';

import { createBrowserSupabaseClient } from '../../../lib/supabase/browser';
import { readFormString } from '../../shared/form-value';

export const RecoveryForm = () => {
  const [errorMessage, setErrorMessage] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(undefined);
    const email = z
      .email()
      .max(320)
      .safeParse(readFormString(new FormData(event.currentTarget), 'email').trim());
    if (!email.success) {
      setErrorMessage('Enter a valid email address.');
      return;
    }
    setIsSubmitting(true);
    try {
      await createBrowserSupabaseClient().auth.resetPasswordForEmail(email.data, {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset-password`,
      });
      setMessage('If an account matches that address, password reset instructions are on the way.');
    } catch {
      setErrorMessage('Password recovery is temporarily unavailable. Try again shortly.');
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
        Email address
        <input
          aria-describedby={errorMessage === undefined ? undefined : 'recovery-error'}
          aria-invalid={errorMessage === undefined ? undefined : true}
          autoComplete="email"
          name="email"
          required
          type="email"
        />
      </label>
      {errorMessage === undefined ? null : (
        <p className="form-alert" id="recovery-error" role="alert">
          {errorMessage}
        </p>
      )}
      {message === undefined ? null : (
        <p className="form-success" role="status">
          {message}
        </p>
      )}
      <button className="button primary" disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Sending…' : 'Send reset instructions'}
      </button>
      <a className="text-link" href="/auth/sign-in">
        Return to sign in
      </a>
    </form>
  );
};
