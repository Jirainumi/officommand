/** What an agent can be doing, in words a person would use. `null` on an agent means nothing in particular. */
export const DOINGS = [
  'thinking',
  'writing',
  'reading',
  'searching',
  'browsing',
  'testing',
  'building',
  'installing',
  'checking',
  'versioning',
  'running',
  'planning',
  'usingTool',
  'compacting',
  'delegating',
  'awaitingAgents',
  'awaitingPermission',
  'awaitingAnswer',
  'awaitingPlanReview',
] as const;
export type Doing = (typeof DOINGS)[number];

/** Things that happen at one moment. They appear in the activity list next to the doings. */
export const MILESTONES = [
  'arrived',
  'started',
  'stepFailed',
  'interrupted',
  'finished',
  'failed',
  'left',
] as const;
export type Milestone = (typeof MILESTONES)[number];

/** The hook reduces a shell command to one of these words; the command itself never leaves the hook. */
export const COMMAND_KINDS = [
  'test',
  'build',
  'install',
  'check',
  'git',
  'search',
  'read',
  'other',
] as const;
export type CommandKind = (typeof COMMAND_KINDS)[number];

/** Work that can go on after a turn is over. The first one that applies stands for all of it. */
export const BACKGROUND_KINDS = [
  'test',
  'build',
  'check',
  'install',
  'git',
  'workflow',
  'mcp',
  'search',
  'read',
  'other',
] as const;
export type BackgroundKind = (typeof BACKGROUND_KINDS)[number];

const BY_COMMAND: Record<CommandKind, Doing> = {
  test: 'testing',
  build: 'building',
  install: 'installing',
  check: 'checking',
  git: 'versioning',
  search: 'searching',
  read: 'reading',
  other: 'running',
};

const BY_TOOL = new Map<string, Doing>([
  ['Write', 'writing'],
  ['Edit', 'writing'],
  ['MultiEdit', 'writing'],
  ['NotebookEdit', 'writing'],
  ['Read', 'reading'],
  ['Glob', 'searching'],
  ['Grep', 'searching'],
  ['LSP', 'searching'],
  ['ToolSearch', 'searching'],
  ['WebFetch', 'browsing'],
  ['WebSearch', 'browsing'],
  ['Agent', 'delegating'],
  ['Task', 'delegating'],
  ['TodoWrite', 'planning'],
  ['TaskCreate', 'planning'],
  ['TaskUpdate', 'planning'],
  ['EnterPlanMode', 'planning'],
  ['AskUserQuestion', 'awaitingAnswer'],
  ['ExitPlanMode', 'awaitingPlanReview'],
  ['Bash', 'running'],
  ['PowerShell', 'running'],
  ['Monitor', 'running'],
]);

export function doingFor(tool: string, command?: CommandKind): Doing {
  return command ? BY_COMMAND[command] : (BY_TOOL.get(tool) ?? 'usingTool');
}

export function doingInBackground(kind: BackgroundKind): Doing {
  if (kind === 'workflow') return 'awaitingAgents';
  return kind === 'mcp' ? 'usingTool' : BY_COMMAND[kind];
}

/** Commands we know too little about: they may just as well never end. */
export const mayNeverEnd = (kind: BackgroundKind) => kind === 'search' || kind === 'read' || kind === 'other';
