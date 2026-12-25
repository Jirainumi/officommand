import { dirname } from 'node:path';
import { CODE_MARK } from '../core/runtime';
import { VERSION } from '../core/version';
import { findClaude } from '../service/claude';
import { openAddress } from '../service/open';
import { CODE_ROUTE, CODE_SECONDS, startService, type Service, type ServiceOptions } from '../service/server';
import { loadConfig, Problem, readToken, type DataFolder } from './data';
import { foreignOffice, STARTED_BEFORE_UPDATE, tell, whoIsThere } from './running';

export interface StartOptions extends Pick<ServiceOptions, 'onStop' | 'updates'> {
  openBrowser: boolean;
  /** Prints an address with a one-time code when the browser is not opened. */
  showCode: boolean;
  say: (line: string) => void;
}

const INSTALL_CLAUDE =
  'Install it (https://code.claude.com/docs/en/setup) and sign in once by running: claude';

/** Resolves with the running service, or with `null` when it was running already. */
export async function start(
  data: DataFolder,
  webRoot: string,
  { openBrowser, showCode, say, onStop, updates }: StartOptions,
): Promise<Service | null> {
  const { port, chat, fileNames } = loadConfig(data);
  const letIn = (address: string, code: string) => {
    if (openBrowser) {
      say('Each browser needs to be let in once. Your usual one is let in now, any other one with: npm start -- --no-open');
      return openAddress(`${address}/app/${CODE_MARK}${code}`);
    }
    if (!showCode) return;
    say(`A browser needs a key to see the office. This address gives it one. It works once, within ${CODE_SECONDS} seconds:`);
    say(`${address}/app/${CODE_MARK}${code}`);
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
      updates,
    });
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== 'EADDRINUSE' && code !== 'EACCES') throw error;
    const address = `http://127.0.0.1:${port}`;
    const occupant = await whoIsThere(data, port);
    if (occupant === 'us') {
      const reply = await tell(data, port, CODE_ROUTE, {});
      if (reply?.status !== 200) throw new Problem('The office is running but did not answer. Please try again.');
      say(`Officommand is already running: ${address}/app/`);
      say('To stop it: npm run stop');
      letIn(address, (JSON.parse(reply.body) as { code: string }).code);
      return null;
    }
    if (occupant === 'foreign') {
      throw new Problem(
        `${foreignOffice(data, port)} It was neither opened nor stopped.\n` +
          `Choose another "port" in ${data.config} and start again, or stop the other one first.\n${STARTED_BEFORE_UPDATE}`,
      );
    }
    throw new Problem(
      `Port ${port} is used by another program, or the system does not give it away.\n` +
        `Choose another one under "port" in ${data.config} and start again.`,
    );
  }
  say(`Officommand is running: ${service.address}/app/`);
  say(`This is version ${VERSION}, from ${dirname(webRoot)}`);
  if (!chat) say(`Talking to agents is off. Turn it on in ${data.config}.`);
  else if (findClaude(process.env)) say('Talking to agents is on.');
  else say(`Talking to agents needs the Claude Code command line, which was not found. ${INSTALL_CLAUDE}`);
  say('Press Ctrl+C to stop, or run: npm run stop');
  letIn(service.address, service.newCode());
  return service;
}
