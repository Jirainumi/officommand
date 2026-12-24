// Stands in for Claude Code in the tests. What it does is chosen by the question, or by a file with the answers for
// `claude agents`; how it was called goes to a file.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { setInterval } from 'node:timers';

if (process.argv[2] === 'agents') {
  const { FAKE_CLAUDE_LOG: log, FAKE_CLAUDE_ANSWERS: file } = process.env;
  const note = (what) => appendFileSync(log, `${JSON.stringify(what)}\n`);
  const before = existsSync(log) ? readFileSync(log, 'utf8').split('"end"').length - 1 : 0;
  const answers = JSON.parse(readFileSync(file, 'utf8'));
  // One after the other, then the last one again and again.
  const answer = answers[Math.min(before, answers.length - 1)];
  note({ args: process.argv.slice(2), cwd: process.cwd(), env: process.env, pid: process.pid });
  if (answer === 'hang') await new Promise(() => setInterval(() => {}, 1_000));
  process.stderr.write('something private');
  // In one piece, also when it is long.
  writeFileSync(1, answer);
  note('end');
  process.exit(answer === 'crash' ? 3 : 0);
}

const say = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const text = (part) =>
  say({ type: 'stream_event', event: { delta: { type: 'text_delta', text: part } } });

let input = '';
for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk;
const question = input.split('Question:\n')[1];
const helper =
  question === 'hang' &&
  spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }).pid;
writeFileSync(
  process.env.FAKE_CLAUDE_LOG,
  JSON.stringify({ args: process.argv.slice(2), input, cwd: process.cwd(), env: process.env, pids: [process.pid, helper] }),
);

say({ type: 'system', subtype: 'init', tools: [] });
if (question === 'hang') {
  text('Let me think');
  setInterval(() => {}, 1_000);
} else if (question === 'fail') {
  process.stderr.write('No conversation found, and something private');
  say({ type: 'result', subtype: 'success', is_error: true, result: 'API Error with details' });
  process.exitCode = 1;
} else if (question === 'crash') {
  process.stdout.write('not json\n');
  process.exitCode = 3;
} else if (question === 'endless') {
  setInterval(() => text('and on '.repeat(100)), 1);
} else {
  say({ type: 'stream_event', event: { delta: { type: 'thinking_delta', thinking: 'hidden' } } });
  text('Sepet için ');
  text('test yazıyorum.');
  say({ type: 'result', subtype: 'success', is_error: false, result: 'Sepet için test yazıyorum.' });
}
