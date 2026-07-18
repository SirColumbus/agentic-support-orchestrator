export const stableFixtures = Object.freeze([
  {
    displayName: 'Nora Customer',
    email: 'northstar.customer.a@fixtures.example.test',
    key: 'demoCustomerA',
    scope: 'demo',
  },
  {
    displayName: 'Casey Customer',
    email: 'northstar.customer.b@fixtures.example.test',
    key: 'demoCustomerB',
    scope: 'demo',
  },
  {
    displayName: 'Riley Recovery',
    email: 'northstar.recovery@fixtures.example.test',
    key: 'demoRecoveryCustomer',
    scope: 'demo',
  },
  {
    displayName: 'Harper Customer',
    email: 'harbor.customer@fixtures.example.test',
    key: 'demoHarborCustomer',
    scope: 'demo',
  },
  {
    displayName: 'Avery Agent',
    email: 'northstar.agent@fixtures.example.test',
    key: 'demoAgent',
    scope: 'demo',
  },
  {
    displayName: 'Bailey Agent',
    email: 'northstar.agent.b@fixtures.example.test',
    key: 'demoAgentB',
    scope: 'demo',
  },
  {
    displayName: 'Priya Approver',
    email: 'northstar.approver@fixtures.example.test',
    key: 'demoApprover',
    scope: 'demo',
  },
  {
    displayName: 'Amara Administrator',
    email: 'northstar.admin@fixtures.example.test',
    key: 'demoAdministrator',
    scope: 'demo',
  },
  {
    displayName: 'Inactive Agent',
    email: 'northstar.inactive@fixtures.example.test',
    key: 'demoInactive',
    scope: 'demo',
  },
]);

export const disposableFixtureDomains = Object.freeze([
  '@browser.fixtures.example.test',
  '@security.fixtures.example.test',
]);

export const isDisposableFixtureEmail = (email) => {
  const normalizedEmail = email.toLocaleLowerCase();
  return disposableFixtureDomains.some((domain) => normalizedEmail.endsWith(domain));
};
