import { AuthCard } from '../../../modules/identity/ui/auth-card';
import { NewPasswordForm } from '../../../modules/identity/ui/new-password-form';

export default function AcceptInvitePage() {
  return (
    <AuthCard
      description="Set your password to finish activating your tenant membership."
      title="Accept your invitation"
    >
      <NewPasswordForm acceptsInvite />
    </AuthCard>
  );
}
