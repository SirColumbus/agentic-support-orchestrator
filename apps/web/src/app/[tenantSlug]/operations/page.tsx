import { listCases, type SupportCase } from '../../../modules/cases/application/queries';
import { reportedCaseCategories } from '../../../modules/cases/domain/contracts';
import { StatusPill } from '../../../modules/cases/ui/status-pill';
import { requirePageMembership } from '../../../modules/identity/application/session';
import { agentRoles } from '../../../modules/identity/domain/roles';
import { OperationsShell } from '../../../modules/operations/ui/operations-shell';

const allowedStatuses = [
  'SUBMITTED',
  'IN_REVIEW',
  'NEEDS_INFO',
  'PENDING_APPROVAL',
  'ESCALATED',
  'ACTION_IN_PROGRESS',
  'RESOLVED',
  'CANCELLED',
] as const;

interface PageProperties {
  readonly params: Promise<{ readonly tenantSlug: string }>;
  readonly searchParams: Promise<{ readonly category?: string; readonly status?: string }>;
}

export default async function OperationsInboxPage({ params, searchParams }: PageProperties) {
  const { tenantSlug } = await params;
  const requestedFilters = await searchParams;
  const { tenant } = await requirePageMembership(tenantSlug, agentRoles);
  const status = allowedStatuses.includes(
    requestedFilters.status as (typeof allowedStatuses)[number],
  )
    ? (requestedFilters.status as SupportCase['status'])
    : undefined;
  const category = reportedCaseCategories.includes(
    requestedFilters.category as (typeof reportedCaseCategories)[number],
  )
    ? (requestedFilters.category as SupportCase['reported_category'])
    : undefined;
  const cases = await listCases({
    ...(category === undefined ? {} : { category }),
    ...(status === undefined ? {} : { status }),
  });
  return (
    <OperationsShell tenantName={tenant.name} tenantSlug={tenant.slug}>
      <main className="operations-main">
        <div className="page-heading">
          <div>
            <p className="eyebrow">Tenant queue</p>
            <h1>Case inbox</h1>
            <p>Submitted customer cases ready for manual support operations.</p>
          </div>
          <span className="queue-count">{cases.length} cases</span>
        </div>
        <form className="filter-bar" method="get">
          <label>
            Status
            <select defaultValue={status ?? ''} name="status">
              <option value="">All active and recent</option>
              {allowedStatuses.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll('_', ' ').toLocaleLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select defaultValue={category ?? ''} name="category">
              <option value="">All categories</option>
              {reportedCaseCategories.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll('_', ' ').toLocaleLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <button className="button secondary" type="submit">
            Apply filter
          </button>
        </form>
        {cases.length === 0 ? (
          <section className="empty-state">
            <h2>Queue is clear</h2>
            <p>No cases match this filter.</p>
          </section>
        ) : (
          <div className="table-scroll">
            <table className="case-table">
              <caption className="sr-only">Tenant support cases</caption>
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Customer</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Assignment</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((supportCase) => (
                  <tr key={supportCase.id}>
                    <td>
                      <a href={`/${tenant.slug}/operations/cases/${supportCase.id}`}>
                        <strong>{supportCase.case_number}</strong>
                        <span>{supportCase.subject}</span>
                      </a>
                    </td>
                    <td>{supportCase.customer_user_id.slice(0, 8)}…</td>
                    <td>
                      {supportCase.reported_category.replaceAll('_', ' ').toLocaleLowerCase()}
                    </td>
                    <td>
                      <StatusPill status={supportCase.status} />
                    </td>
                    <td>
                      {supportCase.assigned_membership_id === null ? 'Unassigned' : 'Assigned'}
                    </td>
                    <td>
                      <time dateTime={supportCase.updated_at}>
                        {new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(
                          new Date(supportCase.updated_at),
                        )}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </OperationsShell>
  );
}
