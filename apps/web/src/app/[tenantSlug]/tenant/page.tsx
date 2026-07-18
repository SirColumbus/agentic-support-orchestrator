import { requirePageMembership } from '../../../modules/identity/application/session';
import { staffRoles } from '../../../modules/identity/domain/roles';
import { OperationsShell } from '../../../modules/operations/ui/operations-shell';
import { getTenantDetails } from '../../../modules/tenancy/application/queries';

interface PageProperties {
  readonly params: Promise<{ readonly tenantSlug: string }>;
}

export default async function TenantDetailsPage({ params }: PageProperties) {
  const { tenantSlug } = await params;
  const { membership, tenant } = await requirePageMembership(
    tenantSlug,
    staffRoles,
    `/${tenantSlug}/tenant`,
  );
  const details = await getTenantDetails(tenant.id);
  const workspace =
    membership.role === 'administrator'
      ? 'admin'
      : membership.role === 'approver'
        ? 'approvals'
        : 'operations';

  return (
    <OperationsShell
      navigationCurrent={false}
      tenantName={tenant.name}
      tenantSlug={tenant.slug}
      view="tenant-settings"
      workspace={workspace}
    >
      <main className="tenant-settings-main">
        <h1>Tenant details</h1>

        <section aria-label="Tenant information" className="tenant-settings-fields">
          <label>
            Tenant name
            <input readOnly value={details.name} />
          </label>
          <label>
            Workspace slug
            <input readOnly value={details.slug} />
          </label>
          <div className="tenant-settings-field-row">
            <label>
              Status
              <input readOnly value={details.status.toLocaleLowerCase()} />
            </label>
            <label>
              Case prefix
              <input readOnly value={details.case_prefix} />
            </label>
            <label>
              Timezone
              <input readOnly value={details.timezone} />
            </label>
          </div>
        </section>

        <p className="tenant-settings-id">
          Tenant ID: <code>{details.id}</code>
        </p>

        <section className="tenant-settings-section">
          <div>
            <strong>Staff access</strong>
            <p>Staff can view this tenant configuration but cannot change organization details.</p>
          </div>
          <span>View only</span>
        </section>

        <section className="tenant-settings-section">
          <div>
            <strong>Tenant record</strong>
            <p>
              Created{' '}
              <time dateTime={details.created_at}>
                {new Intl.DateTimeFormat('en', {
                  dateStyle: 'long',
                  timeZone: details.timezone,
                }).format(new Date(details.created_at))}
              </time>
              .
            </p>
          </div>
        </section>
      </main>
    </OperationsShell>
  );
}
