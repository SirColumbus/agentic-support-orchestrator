import { cpSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webBuild = path.join(repositoryRoot, 'apps/web/.next');
const standaloneBuild = path.join(webBuild, 'standalone');

cpSync(path.join(webBuild, 'static'), path.join(standaloneBuild, 'apps/web/.next/static'), {
  force: true,
  recursive: true,
});
cpSync(
  path.join(repositoryRoot, 'apps/web/start-web.mjs'),
  path.join(standaloneBuild, 'start-web.mjs'),
);
cpSync(
  path.join(repositoryRoot, 'packages/config/dist'),
  path.join(standaloneBuild, 'packages/config/dist'),
  { force: true, recursive: true },
);
cpSync(
  path.join(repositoryRoot, 'packages/config/package.json'),
  path.join(standaloneBuild, 'packages/config/package.json'),
);
cpSync(
  path.join(repositoryRoot, 'packages/logging/dist'),
  path.join(standaloneBuild, 'packages/logging/dist'),
  { force: true, recursive: true },
);
cpSync(
  path.join(repositoryRoot, 'packages/logging/package.json'),
  path.join(standaloneBuild, 'packages/logging/package.json'),
);
cpSync(
  path.join(repositoryRoot, 'node_modules/zod'),
  path.join(standaloneBuild, 'node_modules/zod'),
  { force: true, recursive: true },
);
