export const DEFAULT_PORT = 47615;

/** Folder in the user's home that holds the config file, the local token and the saved office. */
export const DATA_FOLDER = '.officommand';

/** Extra argument on every hook command we install; it is how our own entries are recognised later. */
export const HOOK_MARKER = '--officommand-hook';

/** Begins the session ids of made-up events. Such sessions are shown but not remembered. */
export const SIMULATED = 'simulated-';

export const ROUTES = {
  live: '/live',
  events: '/api/events',
  chat: '/api/chat',
  openConversation: '/api/open-conversation',
  /** Shows that the service knows the token, or to a page that it knows the key, without telling it. */
  proof: '/api/proof',
  /** Trades a one-time code for the key of the browsers. */
  enter: '/api/enter',
  /** The answer to the question whether to look for new versions. */
  allowUpdates: '/api/allow-updates',
  /** Installs the version that the service has found. */
  update: '/api/update',
} as const;

/** Where new versions come from. Fixed on purpose: no setting leads anywhere else. */
export const REPOSITORY = 'Jirainumi/officommand';
/** The same one. Unlike a name, it can never belong to somebody else. */
export const REPOSITORY_ID = 1510590439;
export const releasePage = (version: string) => `https://github.com/${REPOSITORY}/releases/tag/v${version}`;

/** Stands before the one-time code in an address. A browser never sends this part of an address to anybody. */
export const CODE_MARK = '#code=';

/** What a page has the service sign with the key, together with a challenge. */
export const PAGE_PROOF = 'officommand page proof';

/** The page offers two names for the live connection: this one and the key, which so stays out of the address. */
export const LIVE_PROTOCOL = 'officommand';
/** Closes the live connection of a browser that has no key, or an old one. */
export const NO_KEY = 4401;

/** Sent with every page. No inline scripts or style tags, no data: fonts, no workers, no eval. */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');
