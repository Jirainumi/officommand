import { expect, it } from 'vitest';
import { isNewer, isVersion } from './version';

it.each([
  ['0.10.0', '0.9.2', true],
  ['0.9.10', '0.9.9', true],
  ['1.0.0', '0.99.99', true],
  ['0.9.2', '0.10.0', false],
  ['0.10.0', '0.10.0', false],
  // Previews and nonsense are never an update, nor do they stand in the way of being compared.
  ['0.11.0-beta', '0.10.0', false],
  ['99', '0.10.0', false],
  ['', '0.10.0', false],
])('%s is newer than %s: %s', (version, than, newer) => {
  expect(isNewer(version, than)).toBe(newer);
});

it.each(['v1.0.0', '1.0', '1.0.0.0', '01.0.0', '1.0.0 ', '1.0.0\n', '../1.0.0', '1.0.0-1', '1.1234567.0'])(
  'does not take %j for a version',
  (text) => expect(isVersion(text)).toBe(false),
);
