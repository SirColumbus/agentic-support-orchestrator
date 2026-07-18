import type { ReactNode } from 'react';

import { SignOutButton } from '../../identity/ui/sign-out-button';

type OperationsWorkspace = 'admin' | 'approvals' | 'operations';
type OperationsShellView = 'tenant-settings' | 'workspace';
type OperationsIconName =
  | 'building'
  | 'chevron'
  | 'general'
  | 'home'
  | 'logout'
  | 'members'
  | 'review'
  | 'search'
  | 'settings'
  | 'sidebar'
  | 'tenant';

interface OperationsShellProperties {
  readonly children: ReactNode;
  readonly navigationCurrent?: boolean;
  readonly tenantName: string;
  readonly tenantSlug: string;
  readonly view?: OperationsShellView;
  readonly workspace?: OperationsWorkspace;
}

const OperationsIcon = ({ name }: { readonly name: OperationsIconName }) => {
  const paths: Readonly<Record<OperationsIconName, ReactNode>> = {
    building: (
      <>
        <path d="M5 16V5.5l6-2v12.5M11 7h4v9M3.75 16.25h12.5" />
        <path d="M7.5 7.25v1M7.5 10.25v1M7.5 13.25v1M13 9.5v1M13 12.5v1" />
      </>
    ),
    chevron: <path d="m6.5 8.25 3.5 3.5 3.5-3.5" />,
    general: (
      <>
        <rect height="11" rx="1" width="14" x="3" y="4.5" />
        <path d="M6 8h3M6 11h2M12.5 8.25v3.5" />
      </>
    ),
    home: (
      <>
        <path d="m3.75 9.25 6.25-5 6.25 5v6a1 1 0 0 1-1 1H4.75a1 1 0 0 1-1-1z" />
        <path d="M8 16.25v-4.5h4v4.5" />
      </>
    ),
    logout: (
      <>
        <path d="M8.25 4.25H5.5a1 1 0 0 0-1 1v9.5a1 1 0 0 0 1 1h2.75" />
        <path d="M11.75 7 15 10l-3.25 3M8.5 10H15" />
      </>
    ),
    members: (
      <>
        <circle cx="8" cy="8" r="2.25" />
        <circle cx="14" cy="9" r="1.75" />
        <path d="M3.75 15.5c.35-2.4 1.75-3.6 4.25-3.6s3.9 1.2 4.25 3.6M12.2 13c2.3-.25 3.65.58 4.05 2.5" />
      </>
    ),
    review: (
      <>
        <path d="M10 3.75 15.5 6v4.25c0 3.1-1.85 5.15-5.5 6-3.65-.85-5.5-2.9-5.5-6V6z" />
        <path d="m7.5 10 1.65 1.65 3.5-3.5" />
      </>
    ),
    search: (
      <>
        <circle cx="8.75" cy="8.75" r="4.25" />
        <path d="m12 12 3.5 3.5" />
      </>
    ),
    settings: (
      <>
        <circle cx="10" cy="10" r="2.5" />
        <path d="M7.7 3.9 8.25 2.75h3.5l.55 1.15 1.3.75 1.28-.08 1.75 3.03-.72 1.08v1.5l.72 1.07-1.75 3.03-1.28-.08-1.3.75-.55 1.15h-3.5l-.55-1.15-1.3-.75-1.28.08-1.75-3.03.72-1.07v-1.5L3.37 7.6l1.75-3.03 1.28.08z" />
      </>
    ),
    sidebar: (
      <>
        <rect height="12" rx="1" width="13" x="3.5" y="4" />
        <path d="M11.25 4v12" />
      </>
    ),
    tenant: (
      <>
        <path d="m10 3.75 5 2.75v6L10 15.25 5 12.5v-6z" />
        <path d="m5 6.5 5 2.75 5-2.75M10 9.25v6" />
      </>
    ),
  };

  return (
    <svg aria-hidden="true" className="operations-icon" viewBox="0 0 20 20">
      {paths[name]}
    </svg>
  );
};

const workspaceNavigation = (tenantSlug: string) =>
  ({
    admin: {
      href: `/${tenantSlug}/admin/members`,
      icon: 'members',
      label: 'Members',
    },
    approvals: {
      href: `/${tenantSlug}/approvals`,
      icon: 'review',
      label: 'Refund approvals',
    },
    operations: {
      href: `/${tenantSlug}/operations`,
      icon: 'home',
      label: 'Cases',
    },
  }) satisfies Readonly<
    Record<
      OperationsWorkspace,
      {
        readonly href: string;
        readonly icon: OperationsIconName;
        readonly label: string;
      }
    >
  >;

export const OperationsShell = ({
  children,
  navigationCurrent = true,
  tenantName,
  tenantSlug,
  view = 'workspace',
  workspace = 'operations',
}: OperationsShellProperties) => {
  const navigation = workspaceNavigation(tenantSlug)[workspace];
  const workspaceRole: Readonly<Record<OperationsWorkspace, string>> = {
    admin: 'Admin',
    approvals: 'Approver',
    operations: 'Agent',
  };
  const searchControl = (
    <a
      aria-label="Open case inbox"
      className="operations-console-search"
      href={`/${tenantSlug}/operations`}
    >
      <OperationsIcon name="search" />
      <span>Search Console…</span>
      <span aria-hidden="true" className="operations-shortcut">
        <kbd>⌘</kbd>
        <kbd>K</kbd>
      </span>
    </a>
  );

  return (
    <div className="operations-app">
      <aside
        className={`operations-sidebar${
          view === 'tenant-settings' ? ' operations-sidebar-settings' : ''
        }`}
      >
        <div className="operations-sidebar-main">
          <div className="operations-brand-row">
            <a className="operations-console-wordmark" href={navigation.href}>
              Northstar Console
            </a>
            <span aria-hidden="true" className="operations-sidebar-glyph">
              <OperationsIcon name="sidebar" />
            </span>
          </div>

          {view === 'tenant-settings' ? (
            <>
              <a className="operations-back-to-app" href={navigation.href}>
                <span aria-hidden="true">←</span>
                Back to app
              </a>
              {searchControl}
              <nav aria-label="Tenant settings navigation" className="operations-settings-nav">
                <div className="operations-settings-item">
                  <OperationsIcon name="general" />
                  <span>General</span>
                </div>
                <div className="operations-settings-heading">
                  <OperationsIcon name="settings" />
                  <strong>Tenant settings</strong>
                </div>
                <a
                  aria-current="page"
                  className="operations-settings-subitem"
                  href={`/${tenantSlug}/tenant`}
                >
                  Details
                </a>
                {workspace === 'admin' ? (
                  <a className="operations-settings-subitem" href={`/${tenantSlug}/admin/members`}>
                    Members
                  </a>
                ) : null}
              </nav>
            </>
          ) : (
            <>
              <div className="operations-tenant-switcher">
                <span aria-hidden="true" className="operations-tenant-mark">
                  <OperationsIcon name="tenant" />
                </span>
                <span>{tenantName}</span>
                <span aria-hidden="true" className="operations-chevron">
                  <OperationsIcon name="chevron" />
                </span>
              </div>
              {searchControl}
              <nav aria-label="Operations navigation" className="operations-nav">
                <a
                  aria-current={navigationCurrent ? 'page' : undefined}
                  aria-label={navigation.label}
                  href={navigation.href}
                >
                  <OperationsIcon name={navigation.icon} />
                  <span>{navigation.label}</span>
                </a>
              </nav>
            </>
          )}
        </div>

        <footer className="sidebar-footer">
          <details className="operations-profile-menu">
            <summary aria-label={`${tenantName} workspace menu`} className="operations-profile">
              <span aria-hidden="true" className="operations-profile-mark">
                <OperationsIcon name="building" />
              </span>
              <span className="operations-profile-copy">
                <strong>{tenantName}</strong>
                <small>{workspaceRole[workspace]} · Secure staff workspace</small>
              </span>
              <span aria-hidden="true" className="operations-profile-chevron">
                <OperationsIcon name="chevron" />
              </span>
            </summary>
            <div className="operations-profile-menu-panel">
              <a className="operations-profile-action" href={`/${tenantSlug}/tenant`}>
                <OperationsIcon name="settings" />
                <span>Tenant settings</span>
              </a>
              <div className="operations-profile-logout-row">
                <span aria-hidden="true" className="operations-profile-menu-icon">
                  <OperationsIcon name="logout" />
                </span>
                <SignOutButton
                  className="operations-sign-out"
                  label="Log out"
                  pendingLabel="Logging out…"
                />
              </div>
            </div>
          </details>
        </footer>
      </aside>
      <div className="operations-content">{children}</div>
    </div>
  );
};
