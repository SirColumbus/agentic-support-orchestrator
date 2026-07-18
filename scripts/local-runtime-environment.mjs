const sharedDefaults = {
  APP_ENV: 'local',
  APP_ORIGIN: 'http://127.0.0.1:3000',
  APP_REVISION: 'local',
  APP_VERSION: '0.1.0',
  LOG_LEVEL: 'info',
  NEXT_PUBLIC_APP_ENV: 'local',
  PORT: '3000',
};

const targetDefaults = {
  web: {
    NEXT_PUBLIC_SUPPORT_AGENT_MODE: 'fixture',
  },
  worker: {
    COMMERCE_PROVIDER_MODE: 'fixture',
    SUPPORT_AGENT_MODE: 'fixture',
    WORKER_JOB_MODE: 'enabled',
  },
};

export const applyLocalRuntimeDefaults = (environment, target) => {
  const defaults = targetDefaults[target];
  if (defaults === undefined) throw new Error('LOCAL_RUNTIME_TARGET_INVALID');

  for (const [name, value] of Object.entries({ ...sharedDefaults, ...defaults })) {
    environment[name] ??= value;
  }
};
