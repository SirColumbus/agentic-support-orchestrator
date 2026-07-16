import { requirePageMembership } from '../../../modules/identity/application/session';
import { approverRoles } from '../../../modules/identity/domain/roles';
import { OperationsShell } from '../../../modules/operations/ui/operations-shell';
import { listPendingApprovalItems } from '../../../modules/support/application/approval-queries';
import { ApprovalDecisionForm } from '../../../modules/support/ui/approval-decision-form';

interface PageProperties {
  readonly params: Promise<{ readonly tenantSlug: string }>;
}

export default async function ApprovalQueuePage({ params }: PageProperties) {
  const { tenantSlug } = await params;
  const { tenant } = await requirePageMembership(
    tenantSlug,
    approverRoles,
    `/${tenantSlug}/approvals`,
  );
  const items = await listPendingApprovalItems();

  return (
    <OperationsShell tenantName={tenant.name} tenantSlug={tenant.slug} workspace="approvals">
      <main className="operations-main">
        <div className="page-heading">
          <div>
            <p className="eyebrow">Separation of duties</p>
            <h1>Refund approvals</h1>
            <p>Review the immutable fixture transaction snapshot and advisory evidence.</p>
          </div>
          <span className="queue-count">{items.length} pending</span>
        </div>
        {items.length === 0 ? (
          <section className="empty-state">
            <h2>No proposals need a decision</h2>
            <p>Approved, rejected, and completed records remain in the audit trail.</p>
          </section>
        ) : (
          <div className="approval-queue">
            {items.map((item) => (
              <article className="approval-review-card" key={item.proposal.id}>
                <div className="approval-review-heading">
                  <div>
                    <span>{item.case.case_number}</span>
                    <h2>{item.case.subject}</h2>
                  </div>
                  <strong>
                    {(item.proposal.amount_minor / 100).toLocaleString('en', {
                      currency: item.proposal.currency,
                      style: 'currency',
                    })}
                  </strong>
                </div>
                <dl className="metadata-list">
                  <div>
                    <dt>Transaction</dt>
                    <dd>{item.proposal.transaction_reference}</dd>
                  </div>
                  <div>
                    <dt>Reason</dt>
                    <dd>{item.proposal.reason_code.replaceAll('_', ' ').toLocaleLowerCase()}</dd>
                  </div>
                  <div>
                    <dt>Policy</dt>
                    <dd>{item.proposal.policy_version}</dd>
                  </div>
                  <div>
                    <dt>Provider</dt>
                    <dd>Fixture provider — not a real commerce integration</dd>
                  </div>
                </dl>
                {item.recommendation === null ? null : (
                  <div className="recommendation-card">
                    <div>
                      <strong>
                        {item.recommendation.suggested_next_step.replaceAll('_', ' ')}
                      </strong>
                      <span>{item.recommendation.uncertainty.toLocaleLowerCase()} uncertainty</span>
                    </div>
                    <p>{item.recommendation.summary}</p>
                    <small>{item.recommendation.safe_rationale}</small>
                  </div>
                )}
                <details className="approval-transcript">
                  <summary>Review conversation evidence</summary>
                  {item.conversationMessages.map((message) => (
                    <div key={message.id}>
                      <strong>{message.role === 'CUSTOMER' ? 'Customer' : 'Support agent'}</strong>
                      <p>{message.body}</p>
                    </div>
                  ))}
                </details>
                <ApprovalDecisionForm proposalId={item.proposal.id} />
              </article>
            ))}
          </div>
        )}
      </main>
    </OperationsShell>
  );
}
