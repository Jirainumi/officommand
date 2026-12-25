// Runs the office without a window. As autostart.mjs, Windows starts it when you sign in, and "npm run autostart -- off"
// removes it. As background.mjs, an update uses it: the program to run and its arguments then follow the name.
// It lives in the data folder, apart from the program, so that it can still say what is wrong when that is gone.
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';

const MAX_LOG_BYTES = 64 * 1024;
const near = (name) => fileURLToPath(new URL(name, import.meta.url));
const log = near('autostart.log');

/** Starts the file anew when it is full, so it can never become much larger than that. */
function note(text) {
  const line = String(text).trim().slice(0, 4_000);
  if (!line) return true;
  try {
    const full = existsSync(log) && statSync(log).size > MAX_LOG_BYTES;
    (full ? writeFileSync : appendFileSync)(log, `${new Date().toISOString()}  ${line}\n`, { mode: 0o600 });
  } catch {
    // The office matters more than its log.
  }
  return true;
}

// There is no window to print to.
process.stdout.write = note;
process.stderr.write = note;
process.on('uncaughtException', (error) => {
  // Without its message, which can quote the data it was about.
  const places = String(error?.stack).split('\n').filter((line) => /^\s+at /.test(line));
  note(`Stopped by an error in the program: ${error?.name} ${error?.code ?? ''}\n${places.join('\n')}`);
  process.exit(1);
});

const [program, ...args] = process.argv.slice(2);
const { files, env } = program
  ? { files: [program], env: {} }
  : JSON.parse(readFileSync(near('autostart.json'), 'utf8'));
const missing = files.find((file) => !existsSync(file));
if (missing) {
  note(
    `Not started, because the built program is missing: ${missing}\n` +
      'In the project folder run: npm run autostart -- on',
  );
} else {
  Object.assign(process.env, env);
  process.argv = [process.execPath, files[0], ...(program ? args : ['start', '--no-open', '--no-code'])];
  await import(pathToFileURL(files[0]).href);
}
