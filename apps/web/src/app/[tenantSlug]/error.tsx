'use client';

export default function TenantWorkspaceError({
  reset,
}: {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}) {
  // Keep server error details out of the UI.
  return (
    <main className="route-state-page">
      <p className="eyebrow">Northstar Support</p>
      <h1>We could not load this workspace</h1>
      <p>Your data was not changed. Try again, or return to the workspace selector.</p>
      <div className="button-row wrap">
        <button className="button primary" onClick={reset} type="button">
          Try again
        </button>
        <a className="button secondary" href="/workspace">
          Choose workspace
        </a>
      </div>
    </main>
  );
}
