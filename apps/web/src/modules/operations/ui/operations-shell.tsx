import type { ReactNode } from 'react';

import { SignOutButton } from '../../identity/ui/sign-out-button';

interface OperationsShellProperties {
  readonly children: ReactNode;
  readonly tenantName: string;
  readonly tenantSlug: string;
  readonly workspace?: 'approvals' | 'operations';
}

export const OperationsShell = ({
  children,
  tenantName,
  tenantSlug,
  workspace = 'operations',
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
          {workspace === 'operations' ? (
            <a aria-current="page" href={`/${tenantSlug}/operations`}>
              Case inbox
            </a>
          ) : (
            <a aria-current="page" href={`/${tenantSlug}/approvals`}>
              Refund approvals
            </a>
          )}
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
          <strong>{workspace === 'operations' ? 'Support operations' : 'Action governance'}</strong>
          <span>
            {workspace === 'operations'
              ? 'Human review with advisory evidence'
              : 'Independent approval · fixture provider'}
          </span>
        </div>
      </header>
      {children}
    </div>
  </div>
);
