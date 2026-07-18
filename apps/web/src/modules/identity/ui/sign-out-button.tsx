'use client';

import { useState } from 'react';

import { createBrowserSupabaseClient } from '../../../lib/supabase/browser';

interface SignOutButtonProperties {
  readonly className?: string;
  readonly label?: string;
  readonly pendingLabel?: string;
  readonly redirectTo?: string;
}

export const SignOutButton = ({
  className = 'button quiet',
  label = 'Sign out',
  pendingLabel = 'Signing out…',
  redirectTo = '/auth/sign-in',
}: SignOutButtonProperties = {}) => {
  const [isSigningOut, setIsSigningOut] = useState(false);
  const signOut = async () => {
    setIsSigningOut(true);
    await createBrowserSupabaseClient().auth.signOut({ scope: 'local' });
    window.location.assign(redirectTo);
  };
  return (
    <button
      className={className}
      disabled={isSigningOut}
      onClick={() => {
        void signOut();
      }}
      type="button"
    >
      {isSigningOut ? pendingLabel : label}
    </button>
  );
};
