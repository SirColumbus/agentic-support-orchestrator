import type { ReactNode } from 'react';

import { SignOutButton } from '../../identity/ui/sign-out-button';

interface OperationsShellProperties {
  readonly children: ReactNode;
  readonly tenantName: string;
  readonly tenantSlug: string;
}

export const OperationsShell = ({
  children,
  tenantName,
  tenantSlug,
}: OperationsShellProperties) => (
  <div className="operations-app">
    <aside className="operations-sidebar">
      <a className="wordmark inverse" href={`/${tenantSlug}/operations`}>
        <span aria-hidden="true">N</span>
        {tenantName}
      </a>
      <div>
        <p className="sidebar-label">Operations</p>
        <nav aria-label="Operations navigation">
          <a aria-current="page" href={`/${tenantSlug}/operations`}>
            Case inbox
          </a>
        </nav>
      </div>
      <div className="sidebar-footer">
        <span>Secure staff workspace</span>
        <SignOutButton />
      </div>
    </aside>
    <div className="operations-content">
      <header className="operations-topbar">
        <div>
          <strong>Support operations</strong>
          <span>Manual triage · AI disabled</span>
        </div>
      </header>
      {children}
    </div>
  </div>
);
