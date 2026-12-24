import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from '../core/schema';
import { Problem } from './data';

const NAME = 'Officommand';
const CURRENT_VERSION = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion';

const stateSchema = z.object({
  command: z.string().nullable(),
  /** The user has switched it off in the Task Manager or in the settings of Windows. */
  switchedOff: z.boolean(),
});
export type StartupState = z.infer<typeof stateSchema>;

/**
 * Programs in a packaged app, such as a terminal inside the Claude desktop app, get a private copy of the registry:
 * they see their own changes, Windows does not. StdRegProv runs outside of that and tells what Windows sees.
 */
const READ = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$name = $env:OFFICOMMAND_NAME
$run = "$env:OFFICOMMAND_KEY\\Run"
$key = "Registry::HKEY_CURRENT_USER\\$env:OFFICOMMAND_KEY"
$state = @{ command = (Get-ItemProperty -LiteralPath "$key\\Run").$name; switchedOff = $false }
$approved = (Get-ItemProperty -LiteralPath "$key\\Explorer\\StartupApproved\\Run").$name
if ($approved) { $state.switchedOff = [bool]($approved[0] -band 1) }
if ($env:OFFICOMMAND_ASK_WINDOWS) {
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $answer = Invoke-CimMethod -Namespace root/default -ClassName StdRegProv -MethodName GetStringValue -Arguments @{
    hDefKey = [uint32]2147483651; sSubKeyName = "$sid\\$run"; sValueName = $name }
  if ($answer) { $state.command = $answer.sValue }
}
$state | ConvertTo-Json -Compress
`;

/**
 * Our entry among the programs Windows starts when the user signs in. It needs no administrator, and Windows lists it
 * under "Startup apps", where it can be switched off as well.
 */
export function startupEntry(env = process.env) {
  // Tests use a key of their own. It means nothing to Windows, so Windows does not have to see it.
  const key = env.OFFICOMMAND_STARTUP_KEY ?? CURRENT_VERSION;
  const system = join(env.SystemRoot ?? 'C:\\Windows', 'System32');
  const reg = (...args: string[]) =>
    spawnSync(join(system, 'reg.exe'), args, { stdio: 'ignore', windowsHide: true }).status === 0;
  const powershell = (script: string, variables: NodeJS.ProcessEnv) =>
    spawnSync(
      join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', windowsHide: true, env: { ...env, ...variables } },
    );
  const approved = `${key}\\Explorer\\StartupApproved\\Run`;

  return {
    read(): StartupState {
      const { stdout } = powershell(READ, {
        OFFICOMMAND_KEY: key.replace(/^HKCU\\/, ''),
        OFFICOMMAND_NAME: NAME,
        OFFICOMMAND_ASK_WINDOWS: key === CURRENT_VERSION ? '1' : undefined,
      });
      try {
        return stateSchema.parse(JSON.parse(stdout));
      } catch {
        throw new Problem('Windows did not say which programs it starts. Is PowerShell blocked on this computer?');
      }
    },
    write(command: string): void {
      if (!reg('add', `${key}\\Run`, '/v', NAME, '/t', 'REG_SZ', '/d', command, '/f')) {
        throw new Problem('Windows did not accept the entry for starting with the computer.');
      }
      // Forgets an earlier "off" from the Task Manager. Usually there is none.
      reg('delete', approved, '/v', NAME, '/f');
    },
    /**
     * Runs a registered command now. Through Windows and not as our own child, as it will be at sign-in: a child gets
     * input and output from us, and the console host ends as soon as those do.
     */
    run(command: string): void {
      const [, program, rest] = /^"([^"]+)" (.+)$/.exec(command)!;
      // Not in the project folder, which could not be moved as long as the office runs.
      const start =
        'Start-Process -FilePath $env:OFFICOMMAND_PROGRAM -ArgumentList $env:OFFICOMMAND_REST ' +
        '-WorkingDirectory $env:OFFICOMMAND_IN';
      powershell(start, { OFFICOMMAND_PROGRAM: program, OFFICOMMAND_REST: rest, OFFICOMMAND_IN: homedir() });
    },
    remove(): void {
      reg('delete', `${key}\\Run`, '/v', NAME, '/f');
      reg('delete', approved, '/v', NAME, '/f');
    },
  };
}
export type StartupEntry = ReturnType<typeof startupEntry>;
