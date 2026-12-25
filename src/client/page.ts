import type { LiveMessage, UpdateFailure } from '../core/protocol';
import { VERSION } from '../core/version';

/** The version this tab was last loaded again for. */
const STORAGE = 'officommand.page';

/**
 * Loads the page files that belong to the service, when it has another version than this page. Once for each version:
 * should the page still not match, such as with the dev server, it stays as it is. Without storage we could not know
 * that, and the browser would lose its key.
 */
export function loadPageOf(version: string): void {
  try {
    if (version === VERSION || sessionStorage.getItem(STORAGE) === version) return;
    sessionStorage.setItem(STORAGE, version);
  } catch {
    return;
  }
  location.reload();
}

/**
 * How the update has ended for which this page took the place of one of another version. That can also be the old one,
 * when the new one did not stay. `null` as long as it is not certain, and after it was said once.
 */
export function howItEnded({ version, updates }: LiveMessage['service']): 'installed' | UpdateFailure | null {
  if (version !== VERSION || updates?.step) return null;
  try {
    if (sessionStorage.getItem(STORAGE) !== VERSION) return null;
    sessionStorage.removeItem(STORAGE);
  } catch {
    return null;
  }
  // Other computers hear nothing about updates.
  return updates && (updates.failure ?? 'installed');
}
