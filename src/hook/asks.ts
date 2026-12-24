/**
 * Decides, inside the hook, whether the main agent leaves something for the user to answer. Only the answer to that,
 * yes or no, goes on to the service.
 */

// Two tools of the Claude desktop app. They are not documented: should they change or vanish, nothing is recognised here
// any more and only the closing message counts.
const WRAP_UP = 'mcp__ccd_turn__wrap_up';
const START_SESSION = 'mcp__ccd_session__start_session';

type Args = Record<string, unknown>;

/** An offer to continue in a new session. The call does not return before the user has answered it. */
export const blocksOnUser = (tool: string, args: Args) => tool === START_SESSION && args.initiation === 'offer';

/** Once the call is through, a question or a card is on the screen and stays there after the turn. */
export const leavesQuestion = (tool: string, args: Args) =>
  (tool === WRAP_UP && typeof args.ask === 'string' && args.ask.trim() !== '') ||
  (tool === START_SESSION && args.initiation === 'own_initiative');

const ITEM = /^\s*(?:[-*+•]|\d{1,3}[.)]|\p{L}[.)])\s/u;
const FENCE = /^\s*(?:(?:[-*+]|\d{1,3}[.)])\s+)?(`{3,}|~{3,})/;
/** Headings and rows of tables. */
const NO_SENTENCE = /^\s*(?:#{1,6}\s|\|)/;
const QUOTED = /"[^"]*"|“[^”]*”|„[^“”]*[“”]|«[^»]*»|‘[^’]*’|(?<!\p{L})'[^']*'(?!\p{L})/gu;
const QUESTION = /\?(?=[^\p{L}\p{N}\s]*(?:\s|$))|[？؟]/u;
/** Far above anything real; keeps the patterns fast whatever the message is. */
const MAX_MESSAGE = 100_000;
const MAX_PARAGRAPH = 4_000;

/**
 * Whether there is a question in the last paragraph, or in a closing list or the paragraph right before it. Goes by the
 * question mark, so it works in most languages.
 */
export function endsWithQuestion(message: string): boolean {
  const all = paragraphs(message.slice(-MAX_MESSAGE));
  let first = all.length - 1;
  while (first > 0 && (ITEM.test(all[first]!) || /^\s/.test(all[first]!))) first--;
  return all.slice(first).some(hasQuestion);
}

/** Without blocks of code and quotations. Every item of a list is a paragraph of its own. */
function paragraphs(message: string): string[] {
  const all: string[] = [];
  let fence = '';
  let open = false;
  for (const line of message.split(/\r?\n/)) {
    const marks = FENCE.exec(line);
    let prose = '';
    if (fence) {
      if (marks?.[1]!.startsWith(fence) && line.trim() === marks[1]) fence = '';
    } else if (marks && !(marks[1]!.startsWith('`') && line.includes('`', marks[0].length))) {
      fence = marks[1]!;
    } else if (!/^\s*>/.test(line)) {
      prose = NO_SENTENCE.test(line) ? 'x' : line.replace(/\*\*|__/g, '').trimEnd();
    }
    if (prose && open && !ITEM.test(prose)) all.push(`${all.pop()} ${prose}`);
    else if (prose) all.push(prose);
    open = prose !== '';
  }
  return all;
}

const hasQuestion = (paragraph: string) =>
  QUESTION.test(
    paragraph
      .slice(-MAX_PARAGRAPH)
      .replace(/`+[^`]*`+/g, 'x')
      .replace(/\[[^[\]]*\]\([^()]*\)/g, 'x')
      .replace(/(?:https?:\/\/|www\.)\S*/g, (address) => (address.endsWith('?') ? 'x?' : 'x'))
      .replace(QUOTED, 'x'),
  );
