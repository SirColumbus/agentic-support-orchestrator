import type { Tables } from '../../../types/database.generated';
import { StatusPill } from '../../cases/ui/status-pill';

type CustomerCaseSummary = Pick<
  Tables<'support_cases'>,
  'case_number' | 'id' | 'status' | 'subject' | 'updated_at'
>;

interface CustomerCasesPanelProperties {
  readonly cases: readonly CustomerCaseSummary[];
  readonly tenantSlug: string;
  readonly unavailable?: boolean;
}

export const CustomerCasesPanel = ({
  cases,
  tenantSlug,
  unavailable = false,
}: CustomerCasesPanelProperties) => (
  <section className="help-cases" id="my-cases" aria-labelledby="my-cases-title">
    <div className="help-cases-heading">
      <div>
        <p>Your support history</p>
        <h2 id="my-cases-title">My cases</h2>
      </div>
      <a className="help-action-link" href="/?support=open">
        Contact support
      </a>
    </div>

    {unavailable ? (
      <div className="help-cases-state" role="status">
        <strong>Cases are temporarily unavailable</strong>
        <span>Please refresh the page in a moment. The public help articles remain available.</span>
      </div>
    ) : cases.length === 0 ? (
      <div className="help-cases-state">
        <strong>No cases yet</strong>
        <span>Use the support button whenever you need help from the Northstar team.</span>
      </div>
    ) : (
      <div className="help-case-list">
        {cases.map((supportCase) => (
          <a
            className="help-case-row"
            href={`/${tenantSlug}/support/cases/${supportCase.id}`}
            key={supportCase.id}
          >
            <span className="help-case-copy">
              <small>{supportCase.case_number}</small>
              <strong>{supportCase.subject}</strong>
            </span>
            <span className="help-case-meta">
              <StatusPill status={supportCase.status} />
              <time dateTime={supportCase.updated_at}>
                {new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(
                  new Date(supportCase.updated_at),
                )}
              </time>
            </span>
          </a>
        ))}
      </div>
    )}
  </section>
);
