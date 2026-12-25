import type { Snapshot } from '../../core/agent';
import { OfficeEngine } from '../../core/engine';
import type { Language } from '../../core/language';
import { VERSION } from '../../core/version';
import { translator } from '../../i18n';
import { Refusal, type Source } from '../source';
import { demoEvents } from './script';
import { demoTexts } from './texts';

const TICK_MS = 500;
const WORD_MS = 60;

/** Plays the script through the real engine, entirely in the browser. */
export function createDemoSource(language: () => Language): Source {
  let snapshot: Snapshot = { agents: [], moves: [] };

  return {
    open(sink) {
      const engine = new OfficeEngine();
      const begin = Date.now();
      let played = -Infinity;

      const tick = () => {
        const now = Date.now();
        for (const event of demoEvents(begin, played, now - begin)) engine.receive(event, now);
        played = now - begin;

        const texts: Record<string, string> = demoTexts[language()];
        const translate = (key: string | null) => key && (texts[key] ?? key);
        snapshot = engine.snapshot(now);
        sink.office({
          ...snapshot,
          agents: snapshot.agents.map((agent) => ({
            ...agent,
            title: translate(agent.title),
            task: translate(agent.task),
          })),
          service: { version: VERSION, chat: true, updates: null },
        });
      };

      sink.link('open');
      tick();
      const timer = setInterval(tick, TICK_MS);
      return () => clearInterval(timer);
    },

    async ask({ agentId, language }, onText, signal) {
      const agent = snapshot.agents.find(({ id }) => id === agentId);
      if (!agent) throw new Refusal('notInOffice');
      const t = translator(demoTexts, language);
      for (const word of `${t(`answer.${agent.status}`)} ${t('answer.note')}`.split(/(?<= )/)) {
        await new Promise((resolve) => setTimeout(resolve, WORD_MS));
        if (signal.aborted) return;
        onText(word);
      }
    },

    async openConversation() {
      throw new Refusal('notInOffice');
    },

    async allowUpdates() {
      throw new Refusal('disabled');
    },

    async update() {
      throw new Refusal('disabled');
    },
  };
}
