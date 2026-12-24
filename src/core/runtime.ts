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
} as const;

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
