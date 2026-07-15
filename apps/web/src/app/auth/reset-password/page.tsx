import { AuthCard } from '../../../modules/identity/ui/auth-card';
import { NewPasswordForm } from '../../../modules/identity/ui/new-password-form';

export default function ResetPasswordPage() {
  return (
    <AuthCard
      description="Choose a strong password for your Northstar Support account."
      title="Create a new password"
    >
      <NewPasswordForm />
    </AuthCard>
  );
}
