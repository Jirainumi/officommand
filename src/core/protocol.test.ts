import { expect, it } from 'vitest';
import { conversationUrl } from './protocol';

it('links only to ids that a real session can have', () => {
  const id = '550e8400-e29b-41d4-a716-446655440000';
  expect(conversationUrl(id)).toBe(`claude://resume?session=${id}`);
  for (const other of ['demo-checkout', '', `${id}&x=1`, '../..']) {
    expect(conversationUrl(other)).toBeNull();
  }
});
