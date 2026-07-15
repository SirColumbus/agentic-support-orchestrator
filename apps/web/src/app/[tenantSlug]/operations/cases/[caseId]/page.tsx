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
            stateVersion={detail.case.state_version}
            status={detail.case.status}
          />
        </div>
      </main>
    </OperationsShell>
  );
}
