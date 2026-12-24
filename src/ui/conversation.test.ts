import { expect, it } from 'vitest';
import { conversationRoute } from './conversation';

const sessionId = '0b5c3f0e-6f43-4a57-9d3c-8a1f2f6f9a10';
const main = { sessionId, parentId: null };
const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36';
const pane = `${chrome} Claude/1.2.3 Electron/38.0.0`;

it('uses a plain link in an ordinary browser', () => {
  expect(conversationRoute(main, 'live', chrome)).toEqual({
    kind: 'link',
    href: `claude://resume?session=${sessionId}`,
  });
});

it('asks the service inside the Claude app', () => {
  expect(conversationRoute(main, 'live', pane)).toEqual({ kind: 'service', sessionId });
});

it('offers nothing for subagents and for ids that are no real session', () => {
  expect(conversationRoute({ sessionId, parentId: sessionId }, 'live', chrome)).toBeNull();
  expect(conversationRoute({ sessionId: 'made-up', parentId: null }, 'live', chrome)).toBeNull();
});

it('never opens anything in the demo', () => {
  expect(conversationRoute(main, 'demo', pane)).toEqual({ kind: 'demo' });
});
