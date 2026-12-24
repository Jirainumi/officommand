import { findClaude } from '../service/claude';
import { openAddress } from '../service/open';
import { startService, type Service } from '../service/server';
import { loadConfig, Problem, readToken, type DataFolder } from './data';
import { whoIsThere } from './running';

export interface StartOptions {
  openBrowser: boolean;
  say: (line: string) => void;
  onStop: () => void;
}

const INSTALL_CLAUDE =
  'Install it (https://code.claude.com/docs/en/setup) and sign in once by running: claude';

/** Resolves with the running service, or with `null` when it was running already. */
export async function start(
  data: DataFolder,
  webRoot: string,
  { openBrowser, say, onStop }: StartOptions,
): Promise<Service | null> {
  const { port, chat, fileNames } = loadConfig(data);
  const show = (address: string) => {
    if (openBrowser) openAddress(`${address}/app/`);
  };
  let service: Service;
  try {
    service = await startService({
      port,
      chat,
      fileNames,
      token: readToken(data),
      webRoot,
      dataFolder: data.dir,
      openAddress,
      warn: say,
      onStop,
    });
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== 'EADDRINUSE' && code !== 'EACCES') throw error;
    const address = `http://127.0.0.1:${port}`;
    if ((await whoIsThere(port)) === 'us') {
      say(`Officommand is already running: ${address}/app/`);
      say('To stop it: npm run stop');
      show(address);
      return null;
    }
    throw new Problem(
      `Port ${port} is used by another program, or the system does not give it away.\n` +
        `Choose another one under "port" in ${data.config} and start again.`,
    );
  }
  say(`Officommand is running: ${service.address}/app/`);
  if (!chat) say(`Talking to agents is off. Turn it on in ${data.config}.`);
  else if (findClaude(process.env)) say('Talking to agents is on.');
  else say(`Talking to agents needs the Claude Code command line, which was not found. ${INSTALL_CLAUDE}`);
  say('Press Ctrl+C to stop, or run: npm run stop');
  show(service.address);
  return service;
}
