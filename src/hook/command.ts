import type { CommandKind } from '../core/activity';

/** Programs that always mean the same thing. */
const PROGRAMS: Partial<Record<CommandKind, string>> = {
  test: 'vitest jest mocha ava tox pytest unittest rspec phpunit ctest playwright cypress invoke-pester',
  build: 'vite webpack rollup esbuild tsup cmake msbuild ninja javac gcc g++ clang',
  check: 'eslint prettier biome stylelint tsc ruff flake8 mypy pyright black pylint shellcheck clippy',
  install: 'install-module install-package',
  git: 'git gh',
  search: 'grep egrep rg ag find fd findstr select-string sls ls dir tree get-childitem gci',
  read: 'cat type head tail less more bat get-content gc',
};

/** Words that decide it for package managers, task runners and language tools. */
const WORDS: [CommandKind, RegExp][] = [
  ['test', /^(t|test|tests|spec|e2e|verify)([:_-]|$)|[:_-](test|e2e)$/],
  ['check', /^(lint|check|typecheck|format|fmt|vet|clippy|analyze)([:_-]|$)/],
  ['install', /^(i|ci|install|add|update|upgrade|remove|uninstall|restore|sync|get|mod)$/],
  ['build', /^(build|compile|bundle|assemble|package|publish|all)([:_-]|$)|[:_-]build$/],
];

export const RUNNERS = new Set(
  'npm pnpm yarn bun deno cargo go dotnet mvn mvnw gradle gradlew make just turbo nx rake swift flutter dart next'.split(' '),
);
const INSTALLERS = new Set(
  'pip pip3 pipx poetry uv gem bundle composer conda brew apt apt-get dnf yum pacman apk winget choco scoop'.split(' '),
);
/** Put in front of the command that matters. */
export const WRAPPERS = new Set(
  'sudo env time timeout npx pnpx bunx exec dlx x run nohup command call start python python3 py node -m'.split(' '),
);

const KIND_BY_PROGRAM = new Map(
  Object.entries(PROGRAMS).flatMap(([kind, names]) =>
    names.split(' ').map((name) => [name, kind as CommandKind] as const),
  ),
);

/** Reduces a Bash or PowerShell command to one fixed word. This is all that is ever kept of it. */
export function commandKind(command: string): CommandKind {
  for (const step of command.slice(0, 2_000).split(/&&|\|\||[;|\n]/)) {
    const kind = stepKind(step);
    if (kind !== 'other') return kind;
  }
  return 'other';
}

/** Without quotes and without variables set in front of the command. */
export const wordsOf = (step: string) =>
  (step.match(/"[^"]*"|'[^']*'|[^\s"']+/g) ?? [])
    .map((word) => word.replace(/^["']|["']$/g, ''))
    .filter((word) => word !== '&' && !/^\w+=/.test(word));

export function stepKind(step: string): CommandKind {
  const words = wordsOf(step);
  for (const [i, word] of words.entries()) {
    const program = programName(word);
    const known = KIND_BY_PROGRAM.get(program);
    if (known) return known === 'build' || known === 'check' ? refine(known, program, words) : known;
    const rest = words.slice(i + 1).filter((arg) => !arg.startsWith('-'));
    if (INSTALLERS.has(program)) return wordKind(rest.slice(0, 1)) === 'install' ? 'install' : 'other';
    if (RUNNERS.has(program)) {
      // `npm exec vitest` runs a program; `npm run test:unit` and `cargo test` name a task.
      if (['exec', 'dlx', 'x'].includes(rest[0] ?? '')) continue;
      if (rest.length === 0) return program === 'yarn' ? 'install' : program === 'make' ? 'build' : 'other';
      return wordKind(rest[0] === 'run' ? rest.slice(1, 2) : rest);
    }
    if (!WRAPPERS.has(program) && !word.startsWith('-') && !/^\d+$/.test(word)) return 'other';
  }
  return 'other';
}

/** `tsc` builds unless told not to write; a bundler without `build` is a dev server. */
function refine(kind: CommandKind, program: string, words: string[]): CommandKind {
  if (program === 'tsc') return words.includes('--noEmit') ? 'check' : 'build';
  if (program === 'vite') return words.includes('build') ? 'build' : 'other';
  return kind;
}

function wordKind(words: string[]): CommandKind {
  for (const word of words) {
    const match = WORDS.find(([, pattern]) => pattern.test(word.toLowerCase()));
    if (match) return match[0];
  }
  return 'other';
}

export const programName = (word: string) =>
  word
    .split(/[\\/]/)
    .at(-1)!
    .toLowerCase()
    .replace(/\.(exe|cmd|bat|ps1|sh)$/, '');
