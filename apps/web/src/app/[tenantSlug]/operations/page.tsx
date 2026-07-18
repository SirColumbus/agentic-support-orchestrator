import { listCases, type SupportCase } from '../../../modules/cases/application/queries';
import { reportedCaseCategories } from '../../../modules/cases/domain/contracts';
import { StatusPill } from '../../../modules/cases/ui/status-pill';
import { requirePageMembership } from '../../../modules/identity/application/session';
import { agentRoles } from '../../../modules/identity/domain/roles';
import { AutoSubmitFilterForm } from '../../../modules/operations/ui/auto-submit-filter-form';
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
  readonly searchParams: Promise<{
    readonly category?: string;
    readonly q?: string;
    readonly status?: string;
  }>;
}

const formatCategory = (category: SupportCase['reported_category']) => {
  const label = category.replaceAll('_', ' ').toLocaleLowerCase();
  return label.charAt(0).toLocaleUpperCase() + label.slice(1);
};

const formatUpdatedAt = (updatedAt: string) => {
  const date = new Date(updatedAt);
  const elapsedMilliseconds = Math.max(0, Date.now() - date.getTime());
  const elapsedMinutes = Math.floor(elapsedMilliseconds / 60_000);

  if (elapsedMinutes < 1) return 'just now';
  if (elapsedMinutes < 60) return `${String(elapsedMinutes)}m ago`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${String(elapsedHours)}h ago`;

  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays < 7) return `${String(elapsedDays)}d ago`;

  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(date);
};

const EmptyCasesIcon = () => (
  <svg aria-hidden="true" className="case-inbox-empty-icon" viewBox="0 0 64 52">
    <path d="M19 34.5h26.5a10.5 10.5 0 0 0 1.8-20.85A15.5 15.5 0 0 0 17.5 18a8.25 8.25 0 0 0 1.5 16.5Z" />
    <path d="M14.5 47h17a6.5 6.5 0 0 0 .85-12.95A9.5 9.5 0 0 0 14.1 36.4 5.3 5.3 0 0 0 14.5 47Z" />
  </svg>
);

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
  const searchQuery = requestedFilters.q?.trim().slice(0, 100) ?? '';
  const cases = await listCases({
    ...(category === undefined ? {} : { category }),
    ...(status === undefined ? {} : { status }),
  });
  const normalizedSearchQuery = searchQuery.toLocaleLowerCase();
  const matchingCases =
    normalizedSearchQuery.length === 0
      ? cases
      : cases.filter(
          (supportCase) =>
            supportCase.case_number.toLocaleLowerCase().includes(normalizedSearchQuery) ||
            supportCase.subject.toLocaleLowerCase().includes(normalizedSearchQuery),
        );
  const hasActiveFilters =
    normalizedSearchQuery.length > 0 || status !== undefined || category !== undefined;

  return (
    <OperationsShell tenantName={tenant.name} tenantSlug={tenant.slug}>
      <main className="operations-main operations-inbox-page">
        <div className="page-heading">
          <div>
            <h1>Cases</h1>
            <p>Submitted customer cases ready for manual support operations.</p>
          </div>
        </div>
        <AutoSubmitFilterForm>
          <label className="case-search-field">
            <span className="sr-only">Search cases</span>
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <circle cx="8.5" cy="8.5" r="4.75" />
              <path d="m12 12 4 4" />
            </svg>
            <input
              defaultValue={searchQuery}
              maxLength={100}
              name="q"
              placeholder="Search by case number or subject"
              type="search"
            />
          </label>
          <label
            className={`case-filter-select case-status-filter${
              status === undefined ? '' : ' case-filter-select-active'
            }`}
          >
            <span aria-hidden="true">Status</span>
            <select aria-label="Status" defaultValue={status ?? ''} name="status">
              <option value="">All</option>
              {allowedStatuses.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll('_', ' ').toLocaleLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label
            className={`case-filter-select case-category-filter${
              category === undefined ? '' : ' case-filter-select-active'
            }`}
          >
            <span aria-hidden="true">Category</span>
            <select aria-label="Category" defaultValue={category ?? ''} name="category">
              <option value="">All</option>
              {reportedCaseCategories.map((value) => (
                <option key={value} value={value}>
                  {formatCategory(value)}
                </option>
              ))}
            </select>
          </label>
        </AutoSubmitFilterForm>

        <section aria-label="Case inbox results" className="case-table-region">
          <div className="table-scroll">
            <table className="case-table">
              <caption className="sr-only">Tenant support cases</caption>
              <colgroup>
                <col className="case-selection-column" />
                <col className="case-id-column" />
                <col className="case-subject-column" />
                <col className="case-status-column" />
                <col className="case-category-column" />
                <col className="case-updated-column" />
              </colgroup>
              <thead>
                <tr>
                  <th className="case-selection-cell" scope="col">
                    <span aria-hidden="true" className="case-selection-box" />
                    <span className="sr-only">Select</span>
                  </th>
                  <th scope="col">ID</th>
                  <th scope="col">Case</th>
                  <th scope="col">Status</th>
                  <th scope="col">Category</th>
                  <th scope="col">Updated at</th>
                </tr>
              </thead>
              <tbody>
                {matchingCases.map((supportCase) => (
                  <tr className="case-table-row" key={supportCase.id}>
                    <td className="case-selection-cell">
                      <span aria-hidden="true" className="case-selection-box" />
                    </td>
                    <td>
                      <strong className="case-table-id">{supportCase.case_number}</strong>
                    </td>
                    <td>
                      <a
                        className="case-table-row-link"
                        href={`/${tenant.slug}/operations/cases/${supportCase.id}`}
                      >
                        <span>{supportCase.subject}</span>
                      </a>
                    </td>
                    <td>
                      <StatusPill status={supportCase.status} />
                    </td>
                    <td>
                      <span className="case-category-pill">
                        {formatCategory(supportCase.reported_category)}
                      </span>
                    </td>
                    <td>
                      <time
                        dateTime={supportCase.updated_at}
                        title={new Intl.DateTimeFormat('en', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }).format(new Date(supportCase.updated_at))}
                      >
                        {formatUpdatedAt(supportCase.updated_at)}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matchingCases.length === 0 ? (
            <div aria-live="polite" className="empty-state case-inbox-empty">
              <EmptyCasesIcon />
              <h2>{hasActiveFilters ? 'No cases found' : 'No cases yet'}</h2>
              <p>
                {hasActiveFilters
                  ? 'Try adjusting your search or filters.'
                  : 'Cases that need staff support will appear here.'}
              </p>
            </div>
          ) : null}
        </section>
        <nav aria-label="Case table pages" className="operations-pagination">
          <button aria-label="Previous page" disabled type="button">
            ‹
          </button>
          <button aria-label="Next page" disabled type="button">
            ›
          </button>
        </nav>
      </main>
    </OperationsShell>
  );
}
