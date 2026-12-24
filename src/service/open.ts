import { spawn } from 'node:child_process';

/**
 * Hands an address to the operating system, which opens the browser or the Claude app. The address is one
 * argument of a program; no shell ever sees it.
 */
export function openAddress(address: string): void {
  const [program, ...args] = {
    win32: ['rundll32.exe', 'url.dll,FileProtocolHandler'],
    darwin: ['open'],
  }[process.platform as string] ?? ['xdg-open'];
  const child = spawn(program!, [...args, address], { stdio: 'ignore', detached: true });
  // Without a desktop there is nothing to open. The address is printed as well.
  child.on('error', () => {});
  child.unref();
}
