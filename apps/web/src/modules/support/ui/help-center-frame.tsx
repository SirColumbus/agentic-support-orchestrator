import type { ReactNode } from 'react';

import type { HelpCenterViewer } from '../application/help-center-viewer';
import { SignOutButton } from '../../identity/ui/sign-out-button';
import { HelpLauncher } from './help-launcher';

interface HelpCenterFrameProperties {
  readonly autoOpenSupport?: boolean;
  readonly children: ReactNode;
  readonly initialConversationId?: string | undefined;
  readonly initialSupportView?: 'conversation' | 'history';
  readonly viewer?: HelpCenterViewer;
}

const signedOutViewer: HelpCenterViewer = {
  customerTenantSlug: undefined,
  signedIn: false,
  workspacePath: '/auth/sign-in',
};

export const HelpCenterFrame = ({
  autoOpenSupport = false,
  children,
  initialConversationId,
  initialSupportView = 'conversation',
  viewer = signedOutViewer,
}: HelpCenterFrameProperties) => (
  <div className="help-center-page">
    <header className="help-center-header">
      <a className="help-center-brand" href="/" aria-label="Northstar support home">
        Northstar
      </a>
      <nav aria-label="Help center controls">
        <span className="language-pill" aria-label="Language: English">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" />
          </svg>
          English
        </span>
        {viewer.signedIn ? (
          <>
            {viewer.customerTenantSlug === undefined ? (
              <a className="help-login" href={viewer.workspacePath}>
                Workspace
              </a>
            ) : null}
            <SignOutButton className="help-sign-out" redirectTo="/" />
          </>
        ) : (
          <a className="help-login" href="/auth/sign-in">
            Login
          </a>
        )}
      </nav>
    </header>
    <main className="help-center-main">{children}</main>
    <footer className="help-center-footer">
      <div className="help-footer-mark" aria-hidden="true">
        N
      </div>
      <nav aria-label="Footer navigation">
        <a href="/?support=open">Support</a>
        <a href="/api/health/live">Service Status</a>
        <a href="/auth/recover">Account Recovery</a>
      </nav>
    </footer>
    <HelpLauncher
      autoOpen={autoOpenSupport}
      customerTenantSlug={viewer.customerTenantSlug}
      initialConversationId={initialConversationId}
      initialView={initialSupportView}
    />
  </div>
);
