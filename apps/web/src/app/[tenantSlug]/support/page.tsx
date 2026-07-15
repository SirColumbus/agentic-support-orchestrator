import { redirect } from 'next/navigation';

interface PageProperties {
  readonly params: Promise<{ readonly tenantSlug: string }>;
}

export default async function SupportHomePage({ params }: PageProperties) {
  await params;
  redirect('/?support=open');
}
