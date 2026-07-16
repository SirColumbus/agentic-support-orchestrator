const labels: Readonly<Record<string, string>> = {
  CANCELLED: 'Cancelled',
  DRAFT: 'Draft',
  ESCALATED: 'Escalated',
  IN_REVIEW: 'In review',
  NEEDS_INFO: 'Needs information',
  RESOLVED: 'Resolved',
  SUBMITTED: 'Submitted',
};

export const StatusPill = ({ status }: { readonly status: string }) => (
  <span className={`status-pill status-${status.toLocaleLowerCase().replaceAll('_', '-')}`}>
    {labels[status] ?? status.replaceAll('_', ' ').toLocaleLowerCase()}
  </span>
);
