import { listCases, type SupportCase } from '../modules/cases/application/queries';
import { getHelpCenterViewer } from '../modules/support/application/help-center-viewer';
import { CustomerCasesPanel } from '../modules/support/ui/customer-cases-panel';
import { HelpCenterFrame } from '../modules/support/ui/help-center-frame';
import { HelpCenterHome } from '../modules/support/ui/help-center-home';

interface PageProperties {
  readonly searchParams: Promise<{ readonly support?: string }>;
}

export default async function HomePage({ searchParams }: PageProperties) {
  const [{ support }, viewer] = await Promise.all([searchParams, getHelpCenterViewer()]);
  let cases: readonly SupportCase[] | undefined;
  let casesUnavailable = false;
  if (viewer.customerTenantSlug !== undefined) {
    try {
      cases = await listCases();
    } catch {
      cases = [];
      casesUnavailable = true;
    }
  }

  return (
    <HelpCenterFrame autoOpenSupport={support === 'open'} viewer={viewer}>
      <HelpCenterHome />
      {viewer.customerTenantSlug === undefined || cases === undefined ? null : (
        <CustomerCasesPanel
          cases={cases}
          tenantSlug={viewer.customerTenantSlug}
          unavailable={casesUnavailable}
        />
      )}
    </HelpCenterFrame>
  );
}
