// Kept apart from the schema so that the hook does not have to load a validation library.

/**
 * Official Claude Code hook events, in the order they happen around one tool call; the order also breaks ties
 * between events stamped with the same millisecond. `Notification` is split into the two types we use; the hook
 * drops the others, and also drops `SessionStart` with source `compact`, which fires in the middle of a turn.
 */
export const EVENT_NAMES = [
  'SessionStart',
  'UserPromptSubmit',
  'PreCompact',
  'PostCompact',
  'PreToolUse',
  'SubagentStart',
  'Elicitation',
  'PermissionRequest',
  'Notification:permission_prompt',
  'ElicitationResult',
  'PermissionDenied',
  'PostToolUse',
  'PostToolUseFailure',
  'PostToolBatch',
  'SubagentStop',
  'Stop',
  'StopFailure',
  'Interrupt',
  'Notification:idle_prompt',
  'SessionEnd',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** The values of `error` in the official StopFailure event. */
export const ERROR_KINDS = [
  'rate_limit',
  'authentication_failed',
  'oauth_org_not_allowed',
  'account_on_hold',
  'billing_error',
  'invalid_request',
  'model_not_found',
  'server_error',
  'max_output_tokens',
  'cloud_credential_error',
  'unknown',
] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];
