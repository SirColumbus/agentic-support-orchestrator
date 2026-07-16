import { existsSync } from 'node:fs';

const macOsDockerDesktopCommand = '/Applications/Docker.app/Contents/Resources/bin/docker';

export const dockerCommand =
  process.platform === 'darwin' && existsSync(macOsDockerDesktopCommand)
    ? macOsDockerDesktopCommand
    : 'docker';
