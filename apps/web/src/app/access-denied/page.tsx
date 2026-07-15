import { AuthCard } from '../../modules/identity/ui/auth-card';
import { SignOutButton } from '../../modules/identity/ui/sign-out-button';

export default function AccessDeniedPage() {
  return (
    <AuthCard
      description="Your account does not have an active membership for this workspace."
      title="Access unavailable"
    >
      <div className="button-row">
        <a className="button secondary" href="/workspace">
          Try another workspace
        </a>
        <SignOutButton />
      </div>
    </AuthCard>
  );
}
