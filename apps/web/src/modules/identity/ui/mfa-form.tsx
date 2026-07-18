'use client';

import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

import { createBrowserSupabaseClient } from '../../../lib/supabase/browser';
import { readFormString } from '../../shared/form-value';
import { safeRelativePath } from '../../shared/safe-relative-path';

interface EnrollmentState {
  readonly factorId: string;
  readonly isExisting: boolean;
  readonly qrCode: string;
  readonly secret?: string;
}

export const MfaForm = () => {
  const preparationStarted = useRef(false);
  const [enrollment, setEnrollment] = useState<EnrollmentState>();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (preparationStarted.current) return;
    preparationStarted.current = true;
    const prepare = async () => {
      const supabase = createBrowserSupabaseClient();
      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError !== null) {
        setErrorMessage('Multi-factor verification is unavailable. Sign in again and retry.');
        setIsLoading(false);
        return;
      }
      if (assurance.currentLevel === 'aal2') {
        const requestedNext = new URL(window.location.href).searchParams.get('next');
        window.location.assign(safeRelativePath(requestedNext, '/workspace'));
        return;
      }
      const { data: factors, error: factorError } = await supabase.auth.mfa.listFactors();
      if (factorError !== null) {
        setErrorMessage('Multi-factor verification is unavailable. Sign in again and retry.');
        setIsLoading(false);
        return;
      }
      const verified = factors.totp[0];
      if (verified !== undefined) {
        setEnrollment({ factorId: verified.id, isExisting: true, qrCode: '' });
        setIsLoading(false);
        return;
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
      if (error !== null) {
        setErrorMessage('Multi-factor setup is unavailable. Sign in again and retry.');
      } else {
        setEnrollment({
          factorId: data.id,
          isExisting: false,
          qrCode: data.totp.qr_code,
          secret: data.totp.secret,
        });
      }
      setIsLoading(false);
    };
    void prepare();
  }, []);

  const verify = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (enrollment === undefined) return;
    const code = readFormString(new FormData(event.currentTarget), 'code').replaceAll(' ', '');
    if (!/^\d{6}$/.test(code)) {
      setErrorMessage('Enter the six-digit code from your authenticator app.');
      return;
    }
    setIsLoading(true);
    try {
      const { error } = await createBrowserSupabaseClient().auth.mfa.challengeAndVerify({
        code,
        factorId: enrollment.factorId,
      });
      if (error !== null) {
        setErrorMessage('That code could not be verified. Try the current code.');
        return;
      }
      const requestedNext = new URL(window.location.href).searchParams.get('next');
      window.location.assign(safeRelativePath(requestedNext, '/workspace'));
    } catch {
      setErrorMessage('That code could not be verified. Try the current code.');
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) return <p role="status">Preparing secure verification…</p>;
  return (
    <form
      className="stack-form"
      onSubmit={(event) => {
        void verify(event);
      }}
    >
      {enrollment?.qrCode === '' || enrollment === undefined ? null : (
        <>
          <div className="qr-frame">
            <img alt="Authenticator enrollment QR code" src={enrollment.qrCode} />
          </div>
          {enrollment.secret === undefined ? null : (
            <p className="field-hint">
              Can’t scan the code? Enter this setup key in your authenticator:{' '}
              <code>{enrollment.secret}</code>
            </p>
          )}
        </>
      )}
      <p className="field-hint">
        {enrollment?.isExisting === true
          ? 'Enter the current six-digit code from your enrolled authenticator. If you no longer have access, ask a tenant administrator to reset your MFA enrollment.'
          : 'Scan the code with your authenticator app, then enter the current six-digit code.'}
      </p>
      <label>
        Verification code
        <input
          aria-describedby={errorMessage === undefined ? undefined : 'mfa-error'}
          aria-invalid={errorMessage === undefined ? undefined : true}
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={6}
          name="code"
          required
        />
      </label>
      {errorMessage === undefined ? null : (
        <p className="form-alert" id="mfa-error" role="alert">
          {errorMessage}
        </p>
      )}
      <button className="button primary" type="submit">
        Verify and continue
      </button>
    </form>
  );
};
