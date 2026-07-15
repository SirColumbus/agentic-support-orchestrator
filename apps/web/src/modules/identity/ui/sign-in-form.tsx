'use client';

import { useState, type SyntheticEvent } from 'react';
import { z } from 'zod';

import { createBrowserSupabaseClient } from '../../../lib/supabase/browser';
import { readFormString } from '../../shared/form-value';
import { safeRelativePath } from '../../shared/safe-relative-path';

const safeAuthenticationMessage = 'We could not sign you in with those details.';
const signInSchema = z.object({ email: z.email().max(320), password: z.string().min(8).max(1024) });

export const SignInForm = ({ noticeMessage }: { readonly noticeMessage?: string }) => {
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(undefined);
    const form = new FormData(event.currentTarget);
    const input = signInSchema.safeParse({
      email: readFormString(form, 'email').trim(),
      password: readFormString(form, 'password'),
    });
    if (!input.success) {
      setErrorMessage(safeAuthenticationMessage);
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword(input.data);
      if (error !== null) {
        setErrorMessage(safeAuthenticationMessage);
        return;
      }

      const requestedNext = new URL(window.location.href).searchParams.get('next');
      window.location.assign(safeRelativePath(requestedNext, '/workspace'));
    } catch {
      setErrorMessage(safeAuthenticationMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      className="stack-form auth-sign-in"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
    >
      {noticeMessage === undefined ? null : (
        <p className="form-alert" role="status">
          {noticeMessage}
        </p>
      )}
      <label>
        <span className="sr-only">Email address</span>
        <input
          autoComplete="email"
          aria-describedby={errorMessage === undefined ? undefined : 'sign-in-error'}
          aria-invalid={errorMessage === undefined ? undefined : true}
          name="email"
          placeholder="Enter your email"
          required
          type="email"
        />
      </label>
      <label>
        <span className="sr-only">Password</span>
        <input
          autoComplete="current-password"
          aria-describedby={errorMessage === undefined ? undefined : 'sign-in-error'}
          aria-invalid={errorMessage === undefined ? undefined : true}
          minLength={8}
          name="password"
          placeholder="Enter your password"
          required
          type="password"
        />
      </label>
      {errorMessage === undefined ? null : (
        <p className="form-alert" id="sign-in-error" role="alert">
          {errorMessage}
        </p>
      )}
      <button className="button primary" disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </button>
      <a className="text-link" href="/auth/recover">
        Forgot your password?
      </a>
    </form>
  );
};
