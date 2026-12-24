import type { EventName, HookEvent } from '../../core/event';
import type { demoTexts } from './texts';

/** The story starts over after this long, without a visible seam. */
export const CYCLE_MS = 180_000;

type TextKey = keyof typeof demoTexts.en;
type Details = Omit<Partial<HookEvent>, 'event' | 'at' | 'session' | 'project' | 'title'>;
/** Seconds from the start of the cycle; negative means before it. */
type Beat = [seconds: number, event: EventName, details?: Details];

interface Role {
  session: string;
  project: string;
  /** Titles and tasks travel through the engine as text keys and are translated on the way out. */
  title: TextKey;
  /** This session ends within its cycle, so the next cycle needs somebody new. */
  newEachCycle?: boolean;
  beats: Beat[];
}

const tool = (name: string, more: Details = {}): Details => ({ tool: name, ...more });
const shell = (command: HookEvent['command']): Details => ({ tool: 'Bash', command });
const task = (key: TextKey, type: string, id?: string): Details => ({
  tool: 'Agent',
  spawn: { task: key, type, ...(id ? { id } : {}) },
});
const inside = (agent: string, agentType: string, more: Details = {}): Details => ({
  agent,
  agentType,
  ...more,
});

const ROLES: Role[] = [
  {
    // Hands work to two background subagents and waits for them.
    session: 'demo-checkout',
    project: 'web-shop',
    title: 'title.checkout',
    beats: [
      [-20, 'UserPromptSubmit'],
      [-15, 'PreToolUse', tool('Read')],
      [-8, 'PreToolUse', tool('Edit')],
      [6, 'PreToolUse', task('task.prices', 'Explore')],
      [6.3, 'SubagentStart', inside('prices', 'Explore')],
      [6.6, 'PostToolUse', task('task.prices', 'Explore', 'prices')],
      [7, 'PreToolUse', task('task.discountTests', 'general-purpose')],
      [7.3, 'SubagentStart', inside('tests', 'general-purpose')],
      [7.6, 'PostToolUse', task('task.discountTests', 'general-purpose', 'tests')],
      [7.7, 'PostToolBatch'],
      [8, 'PreToolUse', inside('prices', 'Explore', tool('Grep'))],
      [9, 'PreToolUse', inside('tests', 'general-purpose', tool('Read'))],
      [10, 'Stop'],
      [14, 'PreToolUse', inside('prices', 'Explore', tool('Read'))],
      [16, 'PreToolUse', inside('tests', 'general-purpose', tool('Write'))],
      [24, 'PreToolUse', inside('prices', 'Explore', tool('Grep'))],
      [28, 'PreToolUse', inside('tests', 'general-purpose', shell('test'))],
      [38, 'PostToolUseFailure', inside('tests', 'general-purpose', shell('test'))],
      [40, 'SubagentStop', inside('prices', 'Explore')],
      [42, 'PreToolUse', inside('tests', 'general-purpose', tool('Edit'))],
      [52, 'PreToolUse', inside('tests', 'general-purpose', shell('test'))],
      [62, 'SubagentStop', inside('tests', 'general-purpose')],
      [63, 'UserPromptSubmit'],
      [66, 'PreToolUse', tool('Edit')],
      [76, 'PreToolUse', shell('build')],
      [90, 'PostToolBatch'],
      [94, 'Stop'],
      // Later on it has a plan to look at.
      [128, 'UserPromptSubmit'],
      [130, 'PreToolUse', tool('Read')],
      [135, 'PreToolUse', tool('ExitPlanMode')],
      [158, 'PostToolUse', tool('ExitPlanMode')],
      [158.2, 'PostToolBatch'],
      [159, 'Stop'],
    ],
  },
  {
    // Needs a permission right when the demo opens.
    session: 'demo-packages',
    project: 'web-shop',
    title: 'title.packages',
    beats: [
      [-50, 'UserPromptSubmit'],
      [-44, 'PreToolUse', tool('Read')],
      [-20, 'PreToolUse', tool('WebSearch')],
      [-9, 'PreToolUse', shell('install')],
      [-8.8, 'PermissionRequest', shell('install')],
      [44, 'PostToolUse', shell('install')],
      [44.2, 'PostToolBatch'],
      [47, 'PreToolUse', shell('test')],
      [58, 'PostToolUseFailure', shell('test')],
      [60, 'PreToolUse', tool('Edit')],
      [70, 'PreToolUse', shell('test')],
      [82, 'PostToolBatch'],
      [85, 'PreToolUse', shell('git')],
      [92, 'Stop'],
    ],
  },
  {
    // This one and the next have nothing to do for the first two minutes: time for table tennis.
    session: 'demo-dark-mode',
    project: 'mobile-app',
    title: 'title.darkMode',
    beats: [
      [-52, 'UserPromptSubmit'],
      [-49, 'PreToolUse', tool('Read')],
      [-43, 'PreToolUse', tool('Edit')],
      [-32, 'Stop'],
    ],
  },
  {
    session: 'demo-startup',
    project: 'mobile-app',
    title: 'title.startup',
    beats: [
      [-50, 'UserPromptSubmit'],
      [-46, 'PreToolUse', tool('Grep')],
      [-40, 'PreToolUse', tool('WebFetch')],
      [-34, 'Stop'],
    ],
  },
  {
    // Runs into a real error, tries again and then has a question.
    session: 'demo-refunds',
    project: 'payments-api',
    title: 'title.refunds',
    beats: [
      [-30, 'UserPromptSubmit'],
      [-26, 'PreToolUse', tool('Read')],
      [-6, 'StopFailure', { error: 'rate_limit' }],
      [32, 'UserPromptSubmit'],
      [34, 'PreToolUse', tool('Edit')],
      [38, 'PreToolUse', shell('check')],
      [43, 'PreToolUse', tool('AskUserQuestion')],
      [100, 'PostToolUse', tool('AskUserQuestion')],
      [100.2, 'PostToolBatch'],
      [103, 'PreToolUse', tool('mcp__payments__sandbox')],
      [114, 'Stop'],
    ],
  },
  {
    // Has just finished, then the session is closed.
    session: 'demo-receipts',
    project: 'payments-api',
    title: 'title.receipts',
    newEachCycle: true,
    beats: [
      [-28, 'SessionStart'],
      [-26, 'UserPromptSubmit'],
      [-23, 'PreToolUse', tool('Edit')],
      [-22.8, 'PermissionRequest', tool('Edit')],
      [-8, 'PostToolUse', tool('Edit')],
      [-7.8, 'PostToolBatch'],
      [-5, 'Stop'],
      [9, 'SessionEnd'],
    ],
  },
  {
    // Has been silent for longer than the engine is willing to call "working".
    session: 'demo-links',
    project: 'docs-site',
    title: 'title.links',
    newEachCycle: true,
    beats: [
      [-14 * 60, 'UserPromptSubmit'],
      [-13 * 60, 'PreToolUse', shell('other')],
      [70, 'PostToolBatch'],
      [73, 'PreToolUse', tool('Write')],
      [86, 'Stop'],
      [128, 'SessionEnd'],
    ],
  },
  {
    // Comes in through the door and is blocked on a subagent for a while.
    session: 'demo-guide',
    project: 'docs-site',
    title: 'title.guide',
    newEachCycle: true,
    beats: [
      [16, 'SessionStart'],
      [22, 'UserPromptSubmit'],
      [26, 'PreToolUse', tool('Read')],
      [34, 'PreToolUse', tool('Write')],
      [48, 'PreCompact'],
      [56, 'PostCompact'],
      [60, 'PreToolUse', task('task.outline', 'Plan')],
      [60.3, 'SubagentStart', inside('outline', 'Plan')],
      [62, 'PreToolUse', inside('outline', 'Plan', tool('Read'))],
      [80, 'SubagentStop', inside('outline', 'Plan')],
      [80.2, 'PostToolUse', task('task.outline', 'Plan', 'outline')],
      [80.4, 'PostToolBatch'],
      [82, 'PreToolUse', tool('TodoWrite')],
      [87, 'PreToolUse', tool('Write')],
      [98, 'PreToolUse', tool('AskUserQuestion')],
      [136, 'PostToolUse', tool('AskUserQuestion')],
      [136.2, 'PostToolBatch'],
      [138, 'Stop'],
      [155, 'SessionEnd'],
    ],
  },
];

/** What comes before a cycle and still belongs to it, except for what happened long ago. */
const LEAD_MS = 60_000;

/**
 * Every event that becomes known between `after` (exclusive) and `until` (inclusive), in milliseconds since the
 * demo began. Pass `-Infinity` first to receive what happened before the demo was opened.
 */
export function demoEvents(begin: number, after: number, until: number): HookEvent[] {
  const events: { knownAt: number; event: HookEvent }[] = [];
  const firstCycle = Math.max(0, Math.floor(after / CYCLE_MS));
  for (let cycle = firstCycle; cycle * CYCLE_MS - LEAD_MS <= until; cycle++) {
    for (const { session, project, title, newEachCycle, beats } of ROLES) {
      for (const [seconds, event, details] of beats) {
        const time = cycle * CYCLE_MS + seconds * 1_000;
        const knownAt = seconds * 1_000 < -LEAD_MS ? cycle * CYCLE_MS : time;
        if (knownAt <= after || knownAt > until) continue;
        events.push({
          knownAt,
          event: {
            event,
            at: begin + time,
            session: newEachCycle ? `${session}-${cycle + 1}` : session,
            project,
            title,
            ...details,
          },
        });
      }
    }
  }
  return events.sort((a, b) => a.knownAt - b.knownAt).map(({ event }) => event);
}
