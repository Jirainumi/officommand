import type { Status } from '../core/agent';

/** The same colour for a state everywhere in the office: labels, rings, screens. */
export const STATUS_COLORS: Record<Status, string> = {
  idle: '#6fcfa8',
  working: '#4f9dff',
  waiting: '#ffb224',
  done: '#35c46a',
  error: '#ff5a52',
  offline: '#9298a8',
  unknown: '#b9a3e6',
};
