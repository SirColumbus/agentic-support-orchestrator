import { getCaseDetail } from '../../../../../modules/cases/application/queries';
import { StatusPill } from '../../../../../modules/cases/ui/status-pill';
import { requirePageMembership } from '../../../../../modules/identity/application/session';
import { agentRoles } from '../../../../../modules/identity/domain/roles';
import { AgentCaseActions } from '../../../../../modules/operations/ui/agent-case-actions';
import { OperationsShell } from '../../../../../modules/operations/ui/operations-shell';

interface PageProperties {
  readonly params: Promise<{ readonly caseId: string; readonly tenantSlug: string }>;
}
const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );

export default async function StaffCaseDetailPage({ params }: PageProperties) {
  const { caseId, tenantSlug } = await params;
  const { membership, tenant } = await requirePageMembership(
    tenantSlug,
    agentRoles,
    `/${tenantSlug}/operations/cases/${caseId}`,
  );
  const detail = await getCaseDetail(caseId);
  return (
    <OperationsShell tenantName={tenant.name} tenantSlug={tenant.slug}>
      <main className="operations-main">
        <a className="back-link" href={`/${tenant.slug}/operations`}>
          ← Case inbox
        </a>
        <div className="case-heading">
          <div>
            <span className="case-number">{detail.case.case_number}</span>
            <h1>{detail.case.subject}</h1>
            <p>
              {detail.customerAccount?.display_name ?? 'Customer'} ·{' '}
              {detail.customerAccount?.reference_code ?? 'No reference'}
            </p>
          </div>
          <StatusPill status={detail.case.status} />
        </div>
        <div className="detail-grid operations-detail">
          <div className="timeline-column">
            <section className="case-summary">
              <p>{detail.case.description}</p>
              <dl className="metadata-list">
                <div>
                  <dt>Reported category</dt>
                  <dd>{detail.case.reported_category.replaceAll('_', ' ').toLocaleLowerCase()}</dd>
                </div>
                <div>
                  <dt>Workflow</dt>
                  <dd>
                    {detail.case.workflow_type} ·{' '}
                    {detail.case.ai_condition.replaceAll('_', ' ').toLocaleLowerCase()}
                  </dd>
                </div>
                <div>
                  <dt>Assignment</dt>
                  <dd>
                    {detail.case.assigned_membership_id === null
                      ? 'Unassigned'
                      : detail.case.assigned_membership_id === membership.id
                        ? 'Assigned to you'
                        : 'Assigned to another agent'}
                  </dd>
                </div>
              </dl>
            </section>
            {detail.conversation === null ? null : (
              <section className="agent-evidence" aria-labelledby="agent-evidence-title">
                <div className="section-heading-row">
                  <div>
                    <p className="eyebrow">Advisory evidence</p>
                    <h2 id="agent-evidence-title">Conversation and recommendation</h2>
                  </div>
                  <span className="condition-label">
                    {detail.case.ai_condition.replaceAll('_', ' ').toLocaleLowerCase()}
                  </span>
                </div>
                <div className="staff-transcript">
                  {detail.conversationMessages.map((message) => (
                    <article
                      className={`staff-transcript-${message.role.toLocaleLowerCase()}`}
                      key={message.id}
                    >
                      <strong>
                        {message.role === 'CUSTOMER'
                          ? 'Customer'
                          : message.role === 'AGENT'
                            ? 'Support agent'
                            : 'Progress'}
                      </strong>
                      <p>{message.body}</p>
                    </article>
                  ))}
                </div>
                {detail.agentRecommendations.map((recommendation) => (
                  <div className="recommendation-card" key={recommendation.id}>
                    <div>
                      <strong>{recommendation.suggested_next_step.replaceAll('_', ' ')}</strong>
                      <span>{recommendation.uncertainty.toLocaleLowerCase()} uncertainty</span>
                    </div>
                    <p>{recommendation.summary}</p>
                    <small>{recommendation.safe_rationale}</small>
                  </div>
                ))}
              </section>
            )}
            {detail.refundProposal === null ? null : (
              <section className="governance-card" aria-labelledby="governance-title">
                <p className="eyebrow">Governed action · fixture provider</p>
                <h2 id="governance-title">Refund proposal</h2>
                <dl className="metadata-list">
                  <div>
                    <dt>Amount</dt>
                    <dd>
                      {(detail.refundProposal.amount_minor / 100).toLocaleString('en', {
                        currency: detail.refundProposal.currency,
                        style: 'currency',
                      })}
                    </dd>
                  </div>
                  <div>
                    <dt>Proposal status</dt>
                    <dd>{detail.refundProposal.status.replaceAll('_', ' ').toLocaleLowerCase()}</dd>
                  </div>
                  <div>
                    <dt>Approval</dt>
                    <dd>
                      {detail.approvalEvent === null
                        ? 'Waiting for an independent approver'
                        : detail.approvalEvent.decision.toLocaleLowerCase()}
                    </dd>
                  </div>
                  <div>
                    <dt>Execution</dt>
                    <dd>
                      {detail.controlledActionExecution?.status
                        .replaceAll('_', ' ')
                        .toLocaleLowerCase() ?? 'Not created'}
                    </dd>
                  </div>
                </dl>
              </section>
            )}
            <section className="timeline" aria-labelledby="staff-timeline-title">
              <h2 id="staff-timeline-title">Case timeline</h2>
              {detail.messages.length === 0 ? (
                <p className="muted">No messages or notes yet.</p>
              ) : (
                detail.messages.map((message) => (
                  <article
                    className={`message ${message.visibility === 'INTERNAL' ? 'message-internal' : ''}`}
                    key={message.id}
                  >
                    <div>
                      <strong>
                        {message.visibility === 'INTERNAL'
                          ? 'Internal note'
                          : message.kind.replaceAll('_', ' ').toLocaleLowerCase()}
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
          <AgentCaseActions
            assignedMembershipId={detail.case.assigned_membership_id}
            caseId={detail.case.id}
            currentMembershipId={membership.id}
            orderReference={detail.case.order_reference ?? ''}
            stateVersion={detail.case.state_version}
            status={detail.case.status}
            workflowType={detail.case.workflow_type}
          />
        </div>
      </main>
    </OperationsShell>
  );
}
