import { describe, expect, it } from 'vitest';

import { applyLocalRuntimeDefaults } from './local-runtime-environment.mjs';

describe('local runtime environment', () => {
  it('enables the visibly labelled fixture agent for the local web runtime', () => {
    const environment = {};

    applyLocalRuntimeDefaults(environment, 'web');

    expect(environment).toMatchObject({
      APP_ENV: 'local',
      NEXT_PUBLIC_APP_ENV: 'local',
      NEXT_PUBLIC_SUPPORT_AGENT_MODE: 'fixture',
    });
    expect(environment).not.toHaveProperty('WORKER_JOB_MODE');
  });

  it('enables pg-boss and fixture providers for the local worker runtime', () => {
    const environment = {};

    applyLocalRuntimeDefaults(environment, 'worker');

    expect(environment).toMatchObject({
      APP_ENV: 'local',
      COMMERCE_PROVIDER_MODE: 'fixture',
      SUPPORT_AGENT_MODE: 'fixture',
      WORKER_JOB_MODE: 'enabled',
    });
    expect(environment).not.toHaveProperty('NEXT_PUBLIC_SUPPORT_AGENT_MODE');
  });

  it('preserves explicit local provider and worker overrides', () => {
    const environment = {
      COMMERCE_PROVIDER_MODE: 'disabled',
      SUPPORT_AGENT_MODE: 'disabled',
      WORKER_JOB_MODE: 'disabled',
    };

    applyLocalRuntimeDefaults(environment, 'worker');

    expect(environment).toMatchObject({
      COMMERCE_PROVIDER_MODE: 'disabled',
      SUPPORT_AGENT_MODE: 'disabled',
      WORKER_JOB_MODE: 'disabled',
    });
  });
});
