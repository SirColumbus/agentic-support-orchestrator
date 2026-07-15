import { MfaForm } from '../../../modules/identity/ui/mfa-form';
import { AuthCard } from '../../../modules/identity/ui/auth-card';
import { requirePageIdentity } from '../../../modules/identity/application/session';

export default async function MfaPage() {
  await requirePageIdentity();
  return (
    <AuthCard
      description="Staff actions require a second factor. This protects customer support data."
      eyebrow="Secure staff access"
      title="Verify it’s you"
    >
      <MfaForm />
    </AuthCard>
  );
}
