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

const formatLabel = (value: string) => {
  const label = value.replaceAll('_', ' ').toLocaleLowerCase();
  return label.charAt(0).toLocaleUpperCase() + label.slice(1);
};

const getStateSummary = (status: string, isAssigned: boolean) => {
  const summaries: Readonly<Record<string, string>> = {
    ACTION_IN_PROGRESS: 'An independently approved action is being processed.',
    CANCELLED: 'This case is closed and remains available as a read-only record.',
    ESCALATED: 'A specialist must review this case before it can move forward.',
    IN_REVIEW: isAssigned
      ? 'You own the next step. Review the evidence and continue the customer response.'
      : 'The assigned agent owns the next step.',
    NEEDS_INFO: 'The case is waiting for information from the customer.',
    PENDING_APPROVAL: 'A refund proposal is waiting for an independent approver.',
    RESOLVED: 'The case has reached a recorded, terminal outcome.',
    SUBMITTED: 'The case is ready for a support agent to take ownership.',
  };

  return summaries[status] ?? 'Review the case record and current workflow state.';
};

export default async function StaffCaseDetailPage({ params }: PageProperties) {
  const { caseId, tenantSlug } = await params;
  const { membership, tenant } = await requirePageMembership(
    tenantSlug,
    agentRoles,
    `/${tenantSlug}/operations/cases/${caseId}`,
  );
  const detail = await getCaseDetail(caseId);
  const isAssignedToCurrentAgent = detail.case.assigned_membership_id === membership.id;
  const assignmentLabel =
    detail.case.assigned_membership_id === null
      ? 'Unassigned'
      : isAssignedToCurrentAgent
        ? 'Assigned to you'
        : 'Another agent';
  const openInformationRequest = detail.informationRequests.find(
    (request) => request.status === 'OPEN',
  );
  const internalMessages = detail.messages.filter((message) => message.visibility === 'INTERNAL');
  const customerVisibleMessages = detail.messages.filter(
    (message) => message.visibility === 'CUSTOMER',
  );
  const providerMode = detail.conversation?.provider_mode ?? 'UNAVAILABLE';
  const providerLabel = providerMode === 'FIXTURE' ? 'Fixture AI' : formatLabel(providerMode);

  return (
    <OperationsShell tenantName={tenant.name} tenantSlug={tenant.slug}>
      <main className="operations-main operations-case-page">
        <nav aria-label="Breadcrumb" className="case-breadcrumb">
          <a href={`/${tenant.slug}/operations`}>Cases</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{detail.case.case_number}</span>
        </nav>

        <header className="case-resource-header">
          <div className="case-resource-copy">
            <div className="case-resource-title-row">
              <h1>{detail.case.subject}</h1>
              <StatusPill status={detail.case.status} />
            </div>
            <p className="case-resource-meta">
              <span className="case-number">{detail.case.case_number}</span>
              <span aria-hidden="true">·</span>
              <span>Updated {formatDate(detail.case.updated_at)}</span>
            </p>
            <p className="case-resource-description">
              {detail.customerAccount?.display_name ?? 'Customer'} ·{' '}
              {detail.customerAccount?.reference_code ?? 'No customer reference'}
            </p>
          </div>
          <a className="button secondary case-header-action" href="#case-actions">
            Review actions
          </a>
        </header>

        <nav aria-label="Case sections" className="case-section-nav">
          <a href="#overview">Overview</a>
          <a href="#conversation">Conversation</a>
          <a href="#evidence">Evidence</a>
          {detail.refundProposal === null ? null : <a href="#governance">Governance</a>}
          <a href="#history">History</a>
        </nav>

        <section aria-labelledby="case-overview-title" className="case-overview" id="overview">
          <div className="case-section-intro">
            <h2 id="case-overview-title">Overview</h2>
            <p>{getStateSummary(detail.case.status, isAssignedToCurrentAgent)}</p>
          </div>
          <div className="case-overview-grid">
            <article>
              <span>Case state</span>
              <strong>{formatLabel(detail.case.status)}</strong>
            </article>
            <article>
              <span>Ownership</span>
              <strong>{assignmentLabel}</strong>
            </article>
            <article>
              <span>Workflow</span>
              <strong>{formatLabel(detail.case.workflow_type)}</strong>
            </article>
            <article>
              <span>Customer</span>
              <strong>{detail.customerAccount?.reference_code ?? 'Not available'}</strong>
            </article>
          </div>
        </section>

        {detail.case.resolution_code === null && detail.case.resolution_summary === null ? null : (
          <section className="case-outcome-banner" aria-labelledby="case-outcome-title">
            <div>
              <span>Recorded outcome</span>
              <h2 id="case-outcome-title">
                {formatLabel(detail.case.resolution_code ?? detail.case.status)}
              </h2>
            </div>
            <p>{detail.case.resolution_summary ?? 'This case has reached a terminal outcome.'}</p>
            {detail.case.resolved_at === null ? null : (
              <time dateTime={detail.case.resolved_at}>{formatDate(detail.case.resolved_at)}</time>
            )}
          </section>
        )}

        <div className="case-resource-layout">
          <div className="case-resource-main">
            <section className="case-resource-section" aria-labelledby="request-title">
              <div className="case-section-heading">
                <div>
                  <h2 id="request-title">Customer request</h2>
                  <p>The durable case summary and routing context created from the conversation.</p>
                </div>
              </div>
              <p className="case-request-copy">{detail.case.description}</p>
              <dl className="case-detail-list">
                <div>
                  <dt>Reported category</dt>
                  <dd>{formatLabel(detail.case.reported_category)}</dd>
                </div>
                <div>
                  <dt>Order or transaction</dt>
                  <dd>{detail.case.order_reference ?? 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Conversation state</dt>
                  <dd>
                    {detail.conversation === null
                      ? 'No linked conversation'
                      : formatLabel(detail.conversation.status)}
                  </dd>
                </div>
                <div>
                  <dt>Agent condition</dt>
                  <dd>{formatLabel(detail.case.ai_condition)}</dd>
                </div>
              </dl>

              {openInformationRequest === undefined ? null : (
                <aside className="case-information-request" aria-label="Open information request">
                  <div>
                    <span>Waiting for customer</span>
                    <strong>{openInformationRequest.request_text}</strong>
                  </div>
                  <p>
                    Requested {formatDate(openInformationRequest.requested_at)} · Due{' '}
                    <time dateTime={openInformationRequest.due_at}>
                      {formatDate(openInformationRequest.due_at)}
                    </time>
                  </p>
                </aside>
              )}
            </section>

            <section
              className="case-resource-section"
              aria-labelledby="conversation-title"
              id="conversation"
            >
              <div className="case-section-heading">
                <div>
                  <h2 id="conversation-title">Conversation</h2>
                  <p>Customer, support-agent, and workflow progress from the original handoff.</p>
                </div>
                <span
                  className={`case-source-badge case-source-${providerMode.toLocaleLowerCase()}`}
                >
                  {providerLabel}
                </span>
              </div>

              {detail.conversationMessages.length === 0 && customerVisibleMessages.length === 0 ? (
                <div className="case-empty-section">
                  <strong>No conversation activity</strong>
                  <p>The case can still be reviewed and handled manually.</p>
                </div>
              ) : (
                <div className="case-conversation-list">
                  {detail.conversationMessages.map((message) => (
                    <article
                      className={`case-conversation-entry case-conversation-${message.role.toLocaleLowerCase()}`}
                      key={message.id}
                    >
                      <span className="case-activity-marker" aria-hidden="true">
                        {message.role === 'CUSTOMER' ? 'C' : message.role === 'AGENT' ? 'A' : '•'}
                      </span>
                      <div>
                        <header>
                          <strong>
                            {message.role === 'CUSTOMER'
                              ? 'Customer'
                              : message.role === 'AGENT'
                                ? 'Support agent'
                                : 'Workflow progress'}
                          </strong>
                          <time dateTime={message.created_at}>
                            {formatDate(message.created_at)}
                          </time>
                        </header>
                        <p>{message.body}</p>
                      </div>
                    </article>
                  ))}
                  {customerVisibleMessages.map((message) => (
                    <article
                      className="case-conversation-entry case-conversation-staff"
                      key={message.id}
                    >
                      <span className="case-activity-marker" aria-hidden="true">
                        S
                      </span>
                      <div>
                        <header>
                          <strong>{formatLabel(message.kind)}</strong>
                          <time dateTime={message.created_at}>
                            {formatDate(message.created_at)}
                          </time>
                        </header>
                        <p>{message.body}</p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section
              className="case-resource-section"
              aria-labelledby="evidence-title"
              id="evidence"
            >
              <div className="case-section-heading">
                <div>
                  <h2 id="evidence-title">Advisory evidence</h2>
                  <p>AI-generated recommendations support review but never authorize an action.</p>
                </div>
              </div>
              <div className="case-advisory-boundary">
                <span aria-hidden="true">i</span>
                <p>
                  Treat this material as a review aid. Deterministic policy and independent human
                  approval remain authoritative.
                </p>
              </div>
              {detail.agentRecommendations.length === 0 ? (
                <div className="case-empty-section compact">
                  <strong>No recommendation is available</strong>
                  <p>Continue through the manual support workflow.</p>
                </div>
              ) : (
                <div className="case-recommendation-list">
                  {detail.agentRecommendations.map((recommendation, index) => (
                    <article className="case-recommendation" key={recommendation.id}>
                      <header>
                        <div>
                          <span>
                            {index === detail.agentRecommendations.length - 1
                              ? 'Latest'
                              : 'Earlier'}
                          </span>
                          <h3>{formatLabel(recommendation.suggested_next_step)}</h3>
                        </div>
                        <span className="case-uncertainty-badge">
                          {formatLabel(recommendation.uncertainty)} uncertainty
                        </span>
                      </header>
                      <p>{recommendation.summary}</p>
                      <small>{recommendation.safe_rationale}</small>
                      <dl>
                        <div>
                          <dt>Detected intent</dt>
                          <dd>{formatLabel(recommendation.intent)}</dd>
                        </div>
                        <div>
                          <dt>Intent confidence</dt>
                          <dd>{formatLabel(recommendation.intent_confidence)}</dd>
                        </div>
                        <div>
                          <dt>Human review</dt>
                          <dd>{recommendation.requires_human ? 'Required' : 'Not required'}</dd>
                        </div>
                      </dl>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {detail.refundProposal === null ? null : (
              <section
                className="case-resource-section case-governance-section"
                aria-labelledby="governance-title"
                id="governance"
              >
                <div className="case-section-heading">
                  <div>
                    <h2 id="governance-title">Refund governance</h2>
                    <p>Proposal, independent review, and controlled execution remain separate.</p>
                  </div>
                  <span className="case-source-badge case-source-fixture">Fixture provider</span>
                </div>
                <div className="case-governance-progress" aria-label="Refund workflow progress">
                  <div className="is-complete">
                    <span>1</span>
                    <div>
                      <strong>Proposal prepared</strong>
                      <small>{formatDate(detail.refundProposal.created_at)}</small>
                    </div>
                  </div>
                  <div className={detail.approvalEvent === null ? 'is-current' : 'is-complete'}>
                    <span>2</span>
                    <div>
                      <strong>Independent review</strong>
                      <small>
                        {detail.approvalEvent === null
                          ? 'Waiting for a decision'
                          : formatLabel(detail.approvalEvent.decision)}
                      </small>
                    </div>
                  </div>
                  <div
                    className={
                      detail.controlledActionExecution?.status === 'SUCCEEDED'
                        ? 'is-complete'
                        : detail.controlledActionExecution === null
                          ? ''
                          : 'is-current'
                    }
                  >
                    <span>3</span>
                    <div>
                      <strong>Controlled execution</strong>
                      <small>
                        {detail.controlledActionExecution === null
                          ? 'Not created'
                          : formatLabel(detail.controlledActionExecution.status)}
                      </small>
                    </div>
                  </div>
                </div>
                <dl className="case-detail-list governance-details">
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
                    <dt>Transaction</dt>
                    <dd>{detail.refundProposal.transaction_reference}</dd>
                  </div>
                  <div>
                    <dt>Policy reason</dt>
                    <dd>{formatLabel(detail.refundProposal.reason_code)}</dd>
                  </div>
                  <div>
                    <dt>Policy version</dt>
                    <dd>{detail.refundProposal.policy_version}</dd>
                  </div>
                  {detail.approvalEvent === null ? null : (
                    <div>
                      <dt>Decision rationale</dt>
                      <dd>{detail.approvalEvent.rationale}</dd>
                    </div>
                  )}
                  {detail.controlledActionExecution?.result_reference === null ||
                  detail.controlledActionExecution?.result_reference === undefined ? null : (
                    <div>
                      <dt>Provider result</dt>
                      <dd>{detail.controlledActionExecution.result_reference}</dd>
                    </div>
                  )}
                </dl>
              </section>
            )}

            <section className="case-resource-section" aria-labelledby="history-title" id="history">
              <div className="case-section-heading">
                <div>
                  <h2 id="history-title">Case history</h2>
                  <p>Internal notes and append-only workflow events after case creation.</p>
                </div>
              </div>

              {internalMessages.length === 0 ? null : (
                <div className="case-internal-notes">
                  <h3>Internal notes</h3>
                  {internalMessages.map((message) => (
                    <article key={message.id}>
                      <header>
                        <strong>Internal · staff only</strong>
                        <time dateTime={message.created_at}>{formatDate(message.created_at)}</time>
                      </header>
                      <p>{message.body}</p>
                    </article>
                  ))}
                </div>
              )}

              <div className="case-audit-list">
                {detail.auditEvents.map((event) => (
                  <article key={event.id}>
                    <span aria-hidden="true" />
                    <div>
                      <strong>{formatLabel(event.event_type)}</strong>
                      {event.from_state === null && event.to_state === null ? null : (
                        <p>
                          {event.from_state === null ? 'Created' : formatLabel(event.from_state)}
                          {' → '}
                          {event.to_state === null ? 'Recorded' : formatLabel(event.to_state)}
                        </p>
                      )}
                    </div>
                    <time dateTime={event.occurred_at}>{formatDate(event.occurred_at)}</time>
                  </article>
                ))}
              </div>
            </section>
          </div>

          <aside className="case-resource-rail">
            <AgentCaseActions
              assignedMembershipId={detail.case.assigned_membership_id}
              caseId={detail.case.id}
              currentMembershipId={membership.id}
              orderReference={detail.case.order_reference ?? ''}
              stateVersion={detail.case.state_version}
              status={detail.case.status}
              workflowType={detail.case.workflow_type}
            />

            {detail.case.workflow_type === 'REFUND' ? (
              <section className="case-authority-card" aria-labelledby="authority-title">
                <h2 id="authority-title">How governed actions work</h2>
                <ol>
                  <li>
                    <span>1</span>
                    <div>
                      <strong>Agent prepares</strong>
                      <p>Review the evidence and submit an exact proposal.</p>
                    </div>
                  </li>
                  <li>
                    <span>2</span>
                    <div>
                      <strong>Approver decides</strong>
                      <p>A different authorized person reviews the immutable proposal.</p>
                    </div>
                  </li>
                  <li>
                    <span>3</span>
                    <div>
                      <strong>Worker executes</strong>
                      <p>Only the controlled worker performs an approved action.</p>
                    </div>
                  </li>
                </ol>
              </section>
            ) : null}
          </aside>
        </div>
      </main>
    </OperationsShell>
  );
}
