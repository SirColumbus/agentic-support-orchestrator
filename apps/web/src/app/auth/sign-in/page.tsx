import { AuthCard } from '../../../modules/identity/ui/auth-card';
import { SignInForm } from '../../../modules/identity/ui/sign-in-form';

interface PageProperties {
  readonly searchParams: Promise<{ readonly notice?: string }>;
}

const signInNotices: Readonly<Record<string, string>> = {
  'link-expired': 'That sign-in link is invalid or has expired. Request a new link and try again.',
};

export default async function SignInPage({ searchParams }: PageProperties) {
  const { notice } = await searchParams;
  const noticeMessage = notice === undefined ? undefined : signInNotices[notice];
  return (
    <AuthCard description="Your support workspace for what comes next." title={'Welcome\nback'}>
      {noticeMessage === undefined ? <SignInForm /> : <SignInForm noticeMessage={noticeMessage} />}
    </AuthCard>
  );
}
