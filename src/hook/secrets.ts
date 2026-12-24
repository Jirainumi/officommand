import { createHmac } from 'node:crypto';
import { PAGE_PROOF } from '../core/runtime';

/** Everything that others may see is derived from the token, each for one purpose, and does not lead back to it. */
const derive = (token: string, purpose: string) => createHmac('sha256', token).update(purpose).digest('base64url');

/** Lets a browser see the office. It is not the token, so a browser can neither send events nor stop the service. */
export const browserKey = (token: string) => derive(token, 'officommand browser key');

/**
 * The answer to a challenge, which only somebody with the token can give. The port is part of it: a program on another
 * port cannot pass the challenge on to the real office and use its answer.
 */
export const proofFor = (token: string, port: number, challenge: string) =>
  derive(token, `officommand proof ${port} ${challenge}`);

/** The same for pages, which know only the key. Without the port, because the dev server has another one. */
export const pageProofFor = (key: string, challenge: string) => derive(key, `${PAGE_PROOF} ${challenge}`);
