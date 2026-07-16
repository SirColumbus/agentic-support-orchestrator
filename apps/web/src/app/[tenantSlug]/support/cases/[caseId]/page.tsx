import { getCaseDetail } from '../../../../../modules/cases/application/queries';
import { CustomerCaseActions } from '../../../../../modules/cases/ui/customer-case-actions';
import { StatusPill } from '../../../../../modules/cases/ui/status-pill';
import { requirePageMembership } from '../../../../../modules/identity/application/session';
import { customerRoles } from '../../../../../modules/identity/domain/roles';
import { HelpCenterFrame } from '../../../../../modules/support/ui/help-center-frame';

interface PageProperties {
  readonly params: Promise<{ readonly caseId: string; readonly tenantSlug: string }>;
}

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );

export default async function CustomerCaseDetailPage({ params }: PageProperties) {
  const { caseId, tenantSlug } = await params;
  const { tenant } = await requirePageMembership(tenantSlug, customerRoles);
  const detail = await getCaseDetail(caseId);
  return (
    <HelpCenterFrame
      viewer={{
        customerTenantSlug: tenant.slug,
        signedIn: true,
        workspacePath: '/#my-cases',
      }}
    >
      <div className="content-main help-case-detail">
        <a className="back-link" href="/#my-cases">
          ← All cases
        </a>
        <div className="case-heading">
          <div>
            <span className="case-number">{detail.case.case_number}</span>
            <h1>{detail.case.subject}</h1>
          </div>
          <StatusPill status={detail.case.status} />
        </div>
        <div className="detail-grid">
          <div className="timeline-column">
            <section className="case-summary">
              <p>{detail.case.description}</p>
              <dl className="metadata-list">
                <div>
                  <dt>Category</dt>
                  <dd>{detail.case.reported_category.replaceAll('_', ' ').toLocaleLowerCase()}</dd>
                </div>
                <div>
                  <dt>Workflow</dt>
                  <dd>
                    {detail.case.workflow_type.replaceAll('_', ' ').toLocaleLowerCase()} ·{' '}
                    {detail.case.ai_condition.replaceAll('_', ' ').toLocaleLowerCase()}
                  </dd>
                </div>
                {detail.case.order_reference === null ? null : (
                  <div>
                    <dt>Order reference</dt>
                    <dd>{detail.case.order_reference}</dd>
                  </div>
                )}
              </dl>
            </section>
            {detail.conversation === null ? null : (
              <section
                className="customer-conversation"
                aria-labelledby="customer-conversation-title"
              >
                <p className="eyebrow">Conversation context</p>
                <h2 id="customer-conversation-title">Support conversation</h2>
                {detail.conversationMessages.map((message) => (
                  <article
                    className={`customer-conversation-${message.role.toLocaleLowerCase()}`}
                    key={message.id}
                  >
                    <strong>
                      {message.role === 'CUSTOMER'
                        ? 'You'
                        : message.role === 'AGENT'
                          ? 'Northstar Support'
                          : 'Progress'}
                    </strong>
                    <p>{message.body}</p>
                  </article>
                ))}
              </section>
            )}
            {detail.refundProposal === null ? null : (
              <section
                className="governance-card customer-governance"
                aria-labelledby="customer-governance-title"
              >
                <p className="eyebrow">Human-controlled request · fixture provider</p>
                <h2 id="customer-governance-title">Refund status</h2>
                <p>
                  {detail.refundProposal.status.replaceAll('_', ' ').toLocaleLowerCase()} ·{' '}
                  {(detail.refundProposal.amount_minor / 100).toLocaleString('en', {
                    currency: detail.refundProposal.currency,
                    style: 'currency',
                  })}
                </p>
                <small>AI did not approve or execute this action.</small>
              </section>
            )}
            {detail.case.status === 'RESOLVED' && detail.case.resolution_summary !== null ? (
              <section className="resolution-card" aria-labelledby="case-resolution-title">
                <p className="eyebrow">Manual support outcome</p>
                <h2 id="case-resolution-title">Case resolution</h2>
                <p>{detail.case.resolution_summary}</p>
                {detail.case.resolution_code === null ? null : (
                  <span>
                    {detail.case.resolution_code.replaceAll('_', ' ').toLocaleLowerCase()}
                  </span>
                )}
              </section>
            ) : null}
            <section className="timeline" aria-labelledby="conversation-title">
              <h2 id="conversation-title">Messages and updates</h2>
              {detail.messages.length === 0 ? (
                <p className="muted">No messages yet.</p>
              ) : (
                detail.messages.map((message) => (
                  <article
                    className={`message message-${message.kind.toLocaleLowerCase()}`}
                    key={message.id}
                  >
                    <div>
                      <strong>
                        {message.kind === 'INFORMATION_REQUEST'
                          ? 'Support requested information'
                          : message.kind === 'INFORMATION_RESPONSE'
                            ? 'You provided information'
                            : 'Case message'}
                      </strong>
                      <time dateTime={message.created_at}>{formatDate(message.created_at)}</time>
                    </div>
                    <p>{message.body}</p>
                  </article>
                ))
              )}
              {detail.auditEvents.map((event) => (
                <div className="audit-line" key={event.id}>
                  <span aria-hidden="true" />
                  <p>{event.event_type.replaceAll('_', ' ').toLocaleLowerCase()}</p>
                  <time dateTime={event.occurred_at}>{formatDate(event.occurred_at)}</time>
                </div>
              ))}
            </section>
          </div>
          <CustomerCaseActions
            caseId={detail.case.id}
            initialDescription={detail.case.description}
            initialOrderReference={detail.case.order_reference ?? ''}
            initialReportedCategory={detail.case.reported_category}
            initialSubject={detail.case.subject}
            stateVersion={detail.case.state_version}
            status={detail.case.status}
          />
        </div>
      </div>
    </HelpCenterFrame>
  );
}
