import { flushSync } from 'react-dom';
import { useOffice } from '../client';

export const TALK_BUTTON = 'talk';
export const SETTINGS_BUTTON = 'open-settings';
export const UPDATE_PANEL = 'update';
export const rowId = (agentId: string) => `row-${agentId}`;

export function closeChat() {
  flushSync(useOffice.getState().closeChat);
  returnFocus(TALK_BUTTON);
}

export function closeDetails() {
  const { selectedId, select } = useOffice.getState();
  if (!selectedId) return;
  flushSync(() => select(null));
  returnFocus(rowId(selectedId));
}

/** To where the panel was opened, if the focus went away with the panel. */
function returnFocus(id: string) {
  if (document.activeElement === document.body) document.getElementById(id)?.focus();
}
