import { describe, expect, it } from 'vitest';
import { hookEventSchema } from '../core/event';
import { endsWithQuestion } from './asks';
import { toHookEvent } from './filter';

const SECRET = 'hunter2-SECRET';
const WRAP_UP = 'mcp__ccd_turn__wrap_up';
const START = 'mcp__ccd_session__start_session';
const convert = (input: object) =>
  toHookEvent({ session_id: 's1', cwd: '/home/me/shop', ...input }, { at: 1_800_000_000_000, fileNames: false });
const call = (tool_name: string, tool_input: unknown, more: object = {}) =>
  convert({ hook_event_name: 'PostToolUse', tool_name, tool_input, ...more });

describe('a question at the end of a message', () => {
  it.each([
    ['the last sentence', 'Testler geçti. Şimdi commit edeyim mi?'],
    ['the last line', 'Done.\n\n- a\n- b\n\nShall I push it?\n'],
    ['in bold', 'Bitti.\n\n**Commit edeyim mi?**'],
    ['with more sentences after it', 'I check the logs. Shall I turn it on? If so, a window opens. It closes by itself.'],
    ['at the start of the last paragraph', 'Bitti.\n\nSilinsin mi, kalsın mı? Henüz bir şey yazmadım. Karar sende.'],
    ['although it is answered at once', 'Neden bozuldu? Port doluydu.'],
    ['in brackets', 'I removed the file (was it needed?).'],
    ['with the answers in brackets', 'Hepsi hazır. Devam edeyim mi? (evet/hayır)'],
    ['with a smiley', 'Ready. Shall I go on? 🙂'],
    ['with a list of choices', 'Which one do you want?\n\n1. Redis, fast\n2. SQLite.\n   One file.\n\n3. Nothing'],
    ['with choices right below', 'Hangisi olsun?\n- **A)** Mavi\n- **B)** Yeşil'],
    ['with bold choices', 'Hangisi olsun?\n\n**A)** Mavi\n**B)** Yeşil'],
    ['with choices and more sentences before them', 'Which one? Both work.\n\n- Redis\n- SQLite'],
    ['in any item of the last list', 'Still open:\n\n1. Shall I push? It is ready.\n\n2. The version\n3. The name'],
    ['before a code block', 'Shall I run this?\n\n```sh\nnpm i\n```'],
    ['before a quotation', 'Bunu mu demek istedin?\n\n> sepeti boşalt'],
    ['around code, quotes and links', 'Shall I rename `a?.b` to "c" as in [the docs](https://x.dev/a?b=1)?'],
    ['after an address', 'Is it https://example.com/a?'],
    ['in Japanese', '完了しました。続けますか？'],
    ['in Arabic', 'انتهيت. هل أتابع؟'],
    ['in Spanish, with emphasis', 'Listo. ¿*Sigo*?!'],
    ['with Windows line ends', 'Bitti.\r\n\r\nHangisi?\r\n- A\r\n- B\r\n'],
  ])('%s', (_, text) => {
    expect(endsWithQuestion(text)).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['no question', 'Bitti. Testler geçti.'],
    ['one further up', 'Why did it fail?\n\nThe port was taken. I freed it.'],
    ['one in a list further up', '- Why? The port was taken.\n- Fixed? Yes.\n\nAll done.'],
    ['one two paragraphs above a list', 'Why did it fail?\n\nI changed this:\n- The port\n- The name'],
    ['one with choices, then a decision', 'Which one?\n- Redis\n- SQLite\n\nI took SQLite.'],
    ['a heading over a list', '## What changed?\n\n- The port\n- The name'],
    ['code', 'Added this:\n\n```ts\nconst a = b ? c :\n// why?\n```'],
    ['code that never ends', 'Added this:\n\n```ts\n// why?'],
    ['code in a fence with a fence inside', 'Added:\n\n````md\n```\nwhy?\n```\nwhy?\n````'],
    ['inline code', 'The operator is now `?`'],
    ['an address', 'It runs at https://example.com/?q=1'],
    ['the text of a link', 'More in [Why is it slow?](docs/slow.md)'],
    ['quoted words', 'The button now says "Are you sure?"'],
    ['quoted words, typographic', 'Düğmede artık “Emin misin?” yazıyor: “Emin misin?”'],
    ['a quotation', 'You wrote:\n\n> why is it slow?'],
    ['a table', '| Question | Answer |\n| --- | --- |\n| Fast | yes? |'],
    ['a mark inside a word', 'It is called a?b now'],
  ])('is not seen in %s', (_, text) => {
    expect(endsWithQuestion(text)).toBe(false);
  });

  it.each(['`', '"', '[', '(', '“', '?', '- a\n', '- `?`\n', '- a?\n', '```\n', '> ', 'http://', 'a. ', '\n', ' '])(
    'copes with very many %j',
    (piece) => {
      const begin = performance.now();
      endsWithQuestion(piece.repeat(1_000_000));
      expect(performance.now() - begin).toBeLessThan(1_000);
    },
  );
});

describe('what the hook says about a question', () => {
  const stop = (more: object) => convert({ hook_event_name: 'Stop', ...more });

  it('is yes or nothing, never its text', () => {
    const ask = `Shall I delete ${SECRET}?`;
    const events = [
      stop({ last_assistant_message: `${SECRET}. ${ask}` }),
      call(WRAP_UP, { ask, summary: SECRET, [SECRET]: SECRET }, { tool_response: SECRET }),
      call(START, { initiation: 'own_initiative', title: SECRET, prompt: ask }, { tool_response: { task_id: SECRET } }),
    ];
    for (const event of events) {
      expect(event?.asks).toBe(true);
      expect(hookEventSchema.safeParse(event).error).toBeUndefined();
      expect(JSON.stringify(event)).not.toContain(SECRET);
    }
    expect(Object.keys(events[0]!).sort()).toEqual(['asks', 'at', 'event', 'project', 'session']);
    expect(hookEventSchema.safeParse({ ...events[0], asks: ask }).success).toBe(false);
  });

  it.each([
    ['the message asks nothing', stop({ last_assistant_message: 'Done.' })],
    ['there is no message', stop({})],
    ['the message is no text', stop({ last_assistant_message: ['Shall I?'] })],
    ['`ask` is empty', call(WRAP_UP, { ask: ' \n' })],
    ['`ask` is missing', call(WRAP_UP, { summary: 'Shall I?' })],
    ['`ask` is no text', call(WRAP_UP, { ask: { text: 'Shall I?' } })],
    ['there is no input', call(WRAP_UP, undefined)],
    ['the user wanted the session', call(START, { initiation: 'user_asked' })],
    ['the kind of session is unknown', call(START, { initiation: 'tomorrow' })],
    ['the user has answered the offer', call(START, { initiation: 'offer' })],
    ['the card did not come up', call(START, { initiation: 'own_initiative' }, { hook_event_name: 'PostToolUseFailure' })],
    ['the card is not up yet', call(START, { initiation: 'own_initiative' }, { hook_event_name: 'PreToolUse' })],
    ['it is another tool', call('mcp__x__wrap_up', { ask: 'Shall I?' })],
    ['a subagent calls the tool', call(WRAP_UP, { ask: 'Shall I?' }, { agent_id: 'a1' })],
    ['a subagent ends', convert({ hook_event_name: 'SubagentStop', agent_id: 'a1', last_assistant_message: 'Shall I?' })],
    ['a Stop comes from a subagent', stop({ agent_id: 'a1', last_assistant_message: 'Shall I?' })],
    ['the turn failed', convert({ hook_event_name: 'StopFailure', last_assistant_message: 'Shall I?' })],
  ])('is nothing when %s', (_, event) => {
    expect(event).not.toBeNull();
    expect(event).not.toHaveProperty('asks');
  });

  it('reports an offer that blocks as the question tool of Claude Code, but not for a subagent', () => {
    const offer = { initiation: 'offer', prompt: SECRET };
    for (const hook_event_name of ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionDenied']) {
      expect(call(START, offer, { hook_event_name })?.tool).toBe('AskUserQuestion');
    }
    expect(call(START, offer, { hook_event_name: 'PreToolUse', agent_id: 'a1' })?.tool).toBe(START);
    expect(call(START, { initiation: 'own_initiative' })?.tool).toBe(START);
  });
});
