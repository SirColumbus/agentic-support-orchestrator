import { listTenantMembers } from '../../../../modules/admin/application/members';
import {
  DisableMembershipButton,
  InviteMemberForm,
} from '../../../../modules/admin/ui/member-actions';
import { requirePageMembership } from '../../../../modules/identity/application/session';
import { administratorRoles } from '../../../../modules/identity/domain/roles';
import { OperationsShell } from '../../../../modules/operations/ui/operations-shell';

interface PageProperties {
  readonly params: Promise<{ readonly tenantSlug: string }>;
}

export default async function MembersPage({ params }: PageProperties) {
  const { tenantSlug } = await params;
  const { membership: currentMembership, tenant } = await requirePageMembership(
    tenantSlug,
    administratorRoles,
    `/${tenantSlug}/admin/members`,
  );
  const members = await listTenantMembers(tenant.id);
  return (
    <OperationsShell tenantName={tenant.name} tenantSlug={tenant.slug} workspace="admin">
      <main className="operations-main">
        <div className="page-heading">
          <div>
            <p className="eyebrow">Tenant administration</p>
            <h1>Members</h1>
            <p>Invite customers and agents, or disable a tenant membership.</p>
          </div>
        </div>
        <section className="admin-section">
          <h2>Invite a member</h2>
          <InviteMemberForm tenantSlug={tenant.slug} />
        </section>
        <section className="admin-section">
          <h2>Current memberships</h2>
          <div className="table-scroll">
            <table className="case-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <strong>{member.displayName}</strong>
                    </td>
                    <td>{member.role}</td>
                    <td>{member.status}</td>
                    <td>
                      <time dateTime={member.created_at}>
                        {new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(
                          new Date(member.created_at),
                        )}
                      </time>
                    </td>
                    <td>
                      {member.status === 'INACTIVE' || member.id === currentMembership.id ? null : (
                        <DisableMembershipButton membershipId={member.id} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </OperationsShell>
  );
}
