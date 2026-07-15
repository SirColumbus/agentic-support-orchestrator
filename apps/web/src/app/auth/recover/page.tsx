import { AuthCard } from '../../../modules/identity/ui/auth-card';
import { RecoveryForm } from '../../../modules/identity/ui/recovery-form';

export default function RecoverPage() {
  return (
    <AuthCard
      description="We’ll send secure instructions if the address belongs to an account."
      title="Reset your password"
    >
      <RecoveryForm />
    </AuthCard>
  );
}
