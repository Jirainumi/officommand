import { useSyncExternalStore } from 'react';
import { useOffice, useTexts } from '../client';
import type { Agent } from '../core/agent';
import { personaName, type Persona } from '../core/persona';
import { commonTexts } from '../i18n/texts';
import { uiTexts } from './texts';
import { duration } from './time';

export function useNames() {
  const language = useOffice((state) => state.settings.language);
  return (agent: { persona: Persona } | undefined) =>
    agent ? personaName(agent.persona, language) : '';
}

/** State and doing in one line. */
export function useSummary() {
  const common = useTexts(commonTexts);
  return ({ status, doing, error }: Pick<Agent, 'status' | 'doing' | 'error'>) => {
    // What a waiting agent does already says that it waits for the user.
    if (status === 'waiting' && doing) return common(`does.${doing}`);
    const detail = doing ? common(`does.${doing}`) : error ? common(`error.${error}`) : null;
    return detail ? `${common(`status.${status}`)} · ${detail}` : common(`status.${status}`);
  };
}

/** Time of day. */
export function useClock() {
  const language = useOffice((state) => state.settings.language);
  const format = new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return (at: number) => format.format(at);
}

const TICK_MS = 5_000;
function everyTick(onTick: () => void) {
  const timer = setInterval(onTick, TICK_MS);
  return () => clearInterval(timer);
}
const currentTick = () => Math.floor(Date.now() / TICK_MS) * TICK_MS;

export function useElapsed(since: number): string {
  const t = useTexts(uiTexts);
  const time = duration(since, useSyncExternalStore(everyTick, currentTick));
  switch (time.unit) {
    case 'now':
      return t('time.now');
    case 'minutes':
      return t('time.minutes', time);
    case 'hours':
      return t('time.hours', time);
    case 'hoursMinutes':
      return t('time.hoursMinutes', time);
  }
}
