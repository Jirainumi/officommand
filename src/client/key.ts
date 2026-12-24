import { enteredSchema, provenSchema } from '../core/protocol';
import { CODE_MARK, PAGE_PROOF, ROUTES } from '../core/runtime';

/**
 * Apart from the settings, so that nothing else ever reads or writes it. Not a cookie: every program on this computer
 * that serves pages on 127.0.0.1 would be sent it.
 */
export const KEY_STORAGE = 'officommand.key';

/** For browsers that block the storage: the key then holds until the page closes. */
let remembered: string | null = null;

/** What this browser presents to the service, or `null` before it was let in. */
export function loadKey(): string | null {
  let key = remembered;
  try {
    key = localStorage.getItem(KEY_STORAGE);
  } catch {
    // Blocked.
  }
  return enteredSchema.safeParse({ key }).success ? key : null;
}

/** The one-time code from the address, which is cleared at once. */
export function takeCode(): string | null {
  if (!location.hash.startsWith(CODE_MARK)) return null;
  const code = location.hash.slice(CODE_MARK.length);
  history.replaceState(null, '', location.pathname + location.search);
  return code;
}

/** Trades the code for the key. When that does not work, the key from before stays. */
export async function enter(code: string): Promise<void> {
  try {
    const response = await send(ROUTES.enter, { code });
    if (!response.ok) return;
    const { key } = enteredSchema.parse(await response.json());
    remembered = key;
    localStorage.setItem(KEY_STORAGE, key);
  } catch {
    // No service, no storage, or not our service. The connection shows which.
  }
}

/**
 * Whether the service knows the key as well. It signs something new each time, so the answer cannot be repeated. `null`
 * without a usable answer: nobody is there, or something that is no office, and that says nothing about the key.
 */
export async function isKnown(key: string): Promise<boolean | null> {
  try {
    const challenge = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const response = await send(ROUTES.proof, { challenge });
    if (!response.ok) return null;
    const { proof } = provenSchema.parse(await response.json());
    const bytes = (text: string) => new TextEncoder().encode(text);
    const secret = await crypto.subtle.importKey('raw', bytes(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const expected = await crypto.subtle.sign('HMAC', secret, bytes(`${PAGE_PROOF} ${challenge}`));
    return proof === base64url(new Uint8Array(expected));
  } catch {
    return null;
  }
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

const send = (route: string, message: object) =>
  fetch(route, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message),
  });
