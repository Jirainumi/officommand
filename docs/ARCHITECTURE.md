# Architecture

What the product does is in [SPEC.md](SPEC.md). This file says how the code is divided and what the parts promise
each other. The contracts are the TypeScript types named here; when this text and a type disagree, the type wins.

## Data flow

```
Claude Code ──stdin──> hook ──POST /api/events──> service ──WebSocket /live──> live source ─┐
                       (keeps only the             (OfficeEngine, copy on disk)             ├─> store ─> office, ui
                        allowed fields)            demo script ─> OfficeEngine ─> demo source┘
```

- The hook turns a Claude Code event into a `HookEvent` and sends it. It decides nothing.
- `OfficeEngine` turns events into agents. The service and the demo run the same class.
- The service sends the complete office every time something changed. There are no partial updates.
- The browser store holds what one source delivers. Changing the source empties it first.

## Folders and owners

| Folder | Content | Owner |
| --- | --- | --- |
| `src/core` | Events, agents, engine, personas, wire protocol, constants. No React, DOM, Node or clock | foundation, frozen |
| `src/client` | Store, live and demo source, settings, theme ids, React hooks | foundation, frozen |
| `src/i18n` | Text mechanism and the texts several areas share | foundation; C may reword values |
| `src/service`, `src/hook`, `src/cli` | Local service, hook, commands | A |
| `package.json`, lock file, `*.config.*`, `tsconfig.json`, `README.md`, other `docs/` | Tooling and documents | A |
| `src/office` | Everything 3D, including the six palettes | B |
| `src/ui`, `src/landing`, `index.html`, `app/`, `public/` | App shell, landing page, design tokens, fonts in use | C |
| `tools/stills` | A page for the dev server that takes the pictures in `src/landing/stills` | C |
| `tools/bundle.mjs` | Packs a build for a release | A |

Nobody edits another owner's folder. If a frozen file has to change, or a dependency is missing, say so in the
report instead of changing it. ESLint enforces the import directions. Three imports cross areas: `ui` and `landing`
load `office/OfficeView`, and `landing` may use `ui`.

## Names and places

| What | Value | Override |
| --- | --- | --- |
| Service port | `47615` (dev server `47616`, preview `47617`) | `OFFICOMMAND_PORT` |
| Data folder | `~/.officommand` | `OFFICOMMAND_DATA_DIR` |
| Claude Code settings | `~/.claude` | `CLAUDE_CONFIG_DIR` (Claude Code's own variable) |
| Marker on our hook commands | `--officommand-hook` | none |
| Browser storage | `officommand.settings`, `officommand.key` for the key, `officommand.page` for one tab only | none |
| Startup entry | `Officommand` under `HKCU\Software\Microsoft\Windows\CurrentVersion` | `OFFICOMMAND_STARTUP_KEY`, for tests only |
| Downloaded versions | `versions/<version>/` in the data folder; the file `version` there says which one runs | none |
| New releases | `REPOSITORY_ID` and `REPOSITORY` in `core/runtime.ts`, on GitHub | none, on purpose |

Tests always set the overrides to a temporary folder, a free port and a registry key of their own. They never touch the
real home folder. The version is written in `package.json` only; code reads `VERSION` from `core/version`.

## Contracts

### Hook to service (A)

`core/event.ts`: `HookEvent`, `hookEventSchema`. The schema refuses unknown fields. One event per
`POST ROUTES.events`, with the local token. What the hook has to do beyond copying allowed fields:

- `at` is the start of the hook process, not the moment of sending: hooks may run at the same time.
- `Notification` becomes `Notification:permission_prompt` or `Notification:idle_prompt`; other types are dropped.
- `SessionStart` with source `compact` is dropped, because it fires in the middle of a turn.
- `spawn` is filled for the `Agent` tool: `type` and `task` from the tool input, and after the call `id` from
  `tool_response.agentId`. `finished` is `true` if `tool_response.status` is `completed`, and missing otherwise.
- `command` is a `CommandKind`. The command itself is never sent.
- `file` is sent only if the user turned it on.
- `asks` is `true` when the main agent has left something for the user to answer, and missing otherwise. On `Stop` it
  comes from the end of `last_assistant_message`; on `PostToolUse` from two tools of the Claude desktop app. Those are
  not documented. `hook/asks.ts` is the only place that knows them, and without them only the message counts. Their call
  that blocks until the user answers is reported as `AskUserQuestion`. Nothing of this applies to subagents.
- `background` is a `BackgroundKind`, on the `Stop` of a main agent only, and missing when no work goes on. It comes
  from `background_tasks`; the first word of `BACKGROUND_KINDS` that applies stands for the whole list.
  `hook/background.ts` leaves out servers and watchers, because they do not end by themselves, and subagents, because
  they send their own events.

The hook is built into one file and copied into the data folder, next to the settings and the token it reads. It
must not import a package; that is why `core/event-names.ts` is separate from the schema.

### Whose office it is (A)

Any program can sit on the port, and any account on the computer can reach it. `hook/secrets.ts` derives everything from
the token with HMAC-SHA-256, each with a purpose of its own:

- `proofFor`: the answer to a random challenge at `ROUTES.proof`. `tellOffice` in `hook/office.ts` asks for it before
  every message with the token, and sends the message over the same connection, so nobody can step in between. The hook
  and all commands go through it. The port is part of the proof: a program on another port cannot fetch the answer from
  the real office.
- `browserKey`: what a browser presents. It is stored nowhere on our side, and renewing the token renews it.
- `pageProofFor`: the same proof for pages, made with the key. `client/key.ts` checks it before the key is sent.

`whoIsThere` in `cli/running.ts` knows four answers: `us`, `foreign` (an Officommand without our token), `other` and
`nobody`. Only `us` is opened, stopped or told anything.

A browser gets its key like this: the command has the service issue a one-time code (`service/access.ts`: random, 60
seconds, at most five at a time) and opens `/app/#code=…`. A browser does not send that part of an address to anybody.
The page removes it, trades it at `ROUTES.enter` and stores the key. It is not a cookie, because cookies on `127.0.0.1`
are sent to every port. The log of autostart never contains a code (`--no-code`).

### Engine (A, demo)

`core/engine.ts`: `new OfficeEngine()`, `receive(event, now)`, `snapshot(now)`, and for the service `observe` and
`lastRequest`. Time alone changes agents (`done` turns into `idle`, silence into `unknown`), so the caller takes a
snapshot about once a second and sends it if it differs. `TIMING` holds every duration.

A main agent is `waiting` in two ways. During a turn something is `pending`: a permission, a question, a plan. After a
turn it is `done` with `asks` set, by the `Stop` itself or by a tool earlier in the same turn. Everything that begins or
breaks a turn clears `asks`, so it never reaches the next one.

No event reports that the user has answered something `pending`. `observe(statuses, began, now)` takes in what Claude
Code says about its sessions, `busy`, `waiting` or `idle`, when somebody asks from outside:

- Only a change away from `waiting` counts. A request is reported before its window is open, so `busy` alone proves
  nothing.
- Then everything asked at least `TIMING.opening` before the last look that saw the session waiting is answered. Later
  requests stay. The agent goes on with what it was doing. If the session is `idle`, the turn is over.
- The result has its place among the events as `Answered`, so it does not matter when the events arrive.
  `hookEventSchema` does not know it, and it is not in `EVENT_NAMES`: the service refuses it from outside, and no hook is
  installed for it.
- A session that is missing or has no status changes nothing. Neither does a status that we do not know.

`lastRequest(now)` is the time of the newest request that a look could find answered. `null` means that no look is
needed: nobody waits, or only after a turn, for which Claude Code says `idle`.

A main agent that is `done` with `background` set is shown as `working`, unless it is `waiting`. Claude Code reports the
end of a subagent but not of a command, so `background` counts until the next turn begins or ends, at most for
`TIMING.expiry`. Kinds that may never end (`mayNeverEnd`) count for `TIMING.silent` only.

A subagent is over with its `SubagentStop` or when the `Agent` call comes back `finished`, whichever is first; some
never report a stop of their own. A call that comes back without `finished` has sent its subagent to the background,
where it goes on until its `SubagentStop`. The end of the parent's turn also ends subagents that the parent was blocked
on.

The engine keeps the events of the last 30 seconds and folds them again when one arrives late. That is why order and
repetition do not matter.

### Memory across a restart (A)

`OfficeEngine.save(now)` returns the state as plain data and `restore(office, now)` continues from it. `core/saved.ts`
turns that into text and back; the schema there decides what may be in the file, in both directions.
`service/memory.ts` does the reading and writing.

- Stored are the folded facts, not the events. An event that is not newer than the last one of its session is
  therefore ignored after a restart; it could be a repetition.
- A field that is added later gets a default in the schema, so that files of earlier builds still load.
- Waiting is stored without the name of the tool. After a restart any finished tool of that agent ends a wait for a
  permission.
- `TIMING.shortPause` (two minutes) is the limit for showing the last states as they were. It leaves room for a restart
  with a build, or for a crash. After a longer pause whoever was `working` or `waiting` is `unsure` and shown as
  `unknown` until the next event. All other times simply go on, so whoever is overdue does not come back.
- The file is written at most every three seconds after a change, once a minute without one, and on a clean stop. A
  killed service loses about four seconds of events. Its pause seems up to a minute longer than it was.
- Written to a draft first, flushed, then renamed. A write that fails is tried again and reported once; nothing waits
  for it.
- The file is read after the port has been taken, so a second start never touches it. Anything unexpected in it, or
  another `format`, means starting empty.

### Looking whether the user has answered (A)

`service/server.ts` decides when, `sessionStatuses` in `service/claude.ts` runs `claude agents --json`, which is
documented for scripts and ends after a fraction of a second.

- Only while `lastRequest` is not `null`, and never two at a time. Every two seconds at first; after 40 seconds the gap
  grows with the age of the newest request, up to about 15 seconds.
- No command line, an old version, an error, an unreadable answer or none within five seconds: no message, and the next
  attempt after five minutes. Everything is then as it would be without looking.
- It is started like the copy that answers questions, and stopped with the service. Two documented variables turn off
  updates and other traffic that is not essential. Claude Code 2.1.358 connects to Anthropic nevertheless, so the call
  also gets a proxy address on this computer where nobody listens. It needs neither the internet nor a sign-in.
- The schema keeps `sessionId` and `status`. If a session is listed twice, `waiting` counts first, then a missing status.

### Service to browser (A)

`core/protocol.ts` and `ROUTES` in `core/runtime.ts`:

- `ROUTES.live`: WebSocket, sends `LiveMessage` on connection and on change. The browser sends nothing. It offers two
  subprotocols, `LIVE_PROTOCOL` and its key. Without the right key the connection is closed with `NO_KEY` before anything
  was sent.
- `ROUTES.enter`: POST `{ code }`; answers `{ key }`.
- `ROUTES.chat`: POST `ChatRequest`; answers with one `ChatEvent` per line, ending in `end` or `failure`.
- `ROUTES.openConversation`: POST `{ sessionId }`; answers 204.
- `ROUTES.allowUpdates`: POST `{ allowed }`; answers 204. `ROUTES.update`: POST `{ version }`, the one the user has seen;
  answers 202 as soon as the update has begun. The rest is in `service.updates` of the live message.
- A refusal has a 4xx or 5xx status and the body `{ "code": FailureCode }`.
- `ROUTES.chat`, `ROUTES.openConversation`, `ROUTES.allowUpdates` and `ROUTES.update` need the service's own origin and
  the key as `Bearer`, and refuse whoever comes through a proxy; events, codes and stopping need the token and no origin
  at all. Pages, the demo and `GET /api/health` are open.
- `GET /api/health` says that this is an Officommand, but not whose. That takes the proof.
- `POST /api/code` with the body `{}` answers `{ code }` for one browser.
- `POST /api/stop` with the body `{}` answers 204, then does what Ctrl+C does. The service saves before it gives up the
  port, so a free port means that the next one may read the data folder.
- Every page carries `CONTENT_SECURITY_POLICY`. `npm run preview` sends it too.
- `dist/web/index.html` is served at `/`, `dist/web/app/index.html` at `/app/`.

### Starting with the computer (A)

`src/cli/autostart.ts`. The startup entry runs `conhost.exe --headless <node> <data folder>/autostart.mjs`:

- Node.js is a console program, so Windows would give it a window. The console host without a window prevents that and
  needs no script host, no compiled helper and no administrator. Its `--headless` switch is what Windows itself uses for
  terminals, but it is not documented.
- The launcher lives in the data folder, so that it can write to the log when the project folder is gone. It also keeps
  the command short: Windows allows 260 characters.
- `on` runs exactly the registered command, through Windows and not as a child process. The console host ends together
  with the input and output it would get from a parent.
- Packaged apps have a private copy of the registry. The entry is therefore read back through WMI, which sees what
  Windows sees.

### New versions (A)

`service/updates.ts` keeps the state, asks and installs. `service/release.ts` talks to GitHub, `service/bundle.ts` checks
what came, `service/versions.ts` owns the folder of the versions, `cli/switch.ts` replaces the running service and
`cli/hand-over.ts` decides which version runs.

- **Asking.** Only with the user's permission: at the start, then 24 hours after the last try. If nobody could be reached
  at all, one hour later, because after signing in the network is often not there yet. A minute after a download that
  failed or was damaged, because the release may have been replaced or withdrawn. GitHub is asked by the number of the
  repository, which nobody can take over, as they could a name. While `NODE_TLS_REJECT_UNAUTHORIZED` is `0`, nothing is
  asked or downloaded.
- **`updates.json`** holds the answer of the user, the time of the next try, what was found and the last failure. If it is
  damaged, the user is asked again. A failure is reported only together with the offer it belongs to, and forgotten when
  the next try begins or the file of the release changes.
- **The bundle** is `officommand-<version>.json.gz` at the release: JSON with `name`, `version`, `node` (the oldest
  Node.js it runs on) and `files`, from path to Base64. `npm run bundle` makes a build and this file from it. JSON and gzip
  come with Node.js, so nothing has to unpack an archive format that knows links or absolute paths.
- **What is checked.** The address is made from the version and never taken from an answer. Every redirect has to be
  https. Size and SHA-256 have to be those that GitHub states, before anything is unpacked. Every path has to be made of
  plain characters and lie in `cli/`, `web/` or `hook/`.
- **Trying.** The files go to `versions/<version>.part`, which is then renamed. A folder with the name of a version is
  therefore complete. It has to answer `--version` once before the running office is touched.
- **Switching.** The service first does what every start begins with (`prepareData`). If that fails, for example because
  the settings are damaged, it stays and reports `notStarted`. Then it starts `main.mjs switch <version>` from its own
  folder, so the old code is in charge. That process gets the port and the data folder of the running office as
  `OFFICOMMAND_PORT` and `OFFICOMMAND_DATA_DIR` and hands them on to whatever it starts, so it does not matter what the
  settings say by now. Every later start reads them as usual.
- **Trial.** The process asks the service to stop, starts the new version and waits until it has answered as our office,
  with the right version, for five seconds. Only then does it write `version`. Until then the new version reports the
  step `restarting`, and no page takes it for installed.
- **Going back.** Whatever goes wrong after the stop, the process ends what it has started, notes the failure in
  `updates.json` and starts the old version. If another program has taken the port, it tries for a minute and writes the
  reason to the log. Wherever it breaks off, the next start is one of the version from before.
- **Without a window.** Both are started detached, which on Windows means without a console. Every console program that
  such a service starts would open one, so each needs `windowsHide`. They run through `background.mjs` in the data
  folder, a copy of the launcher of autostart, and write to the same log.
- **Which version runs.** The program in the project folder looks at `version` before every command. If that version is
  complete and strictly newer, it loads its `main.mjs` into the same process. A downloaded version never hands over.
  `OFFICOMMAND_PROGRAM` tells it where the project folder is; autostart always points there.
- **Copies of the user.** With a `.git` folder and changed files, commits that no remote branch and no tag has, or an
  `origin` that is not `REPOSITORY`, the program in the project folder always runs and `ROUTES.update` refuses. If Git
  cannot say, the copy counts as changed too.
- **Pages** load themselves again when the service has another version, once for each (`client/page.ts`). They wait until
  its trial is over, and while a question is being written or answered. A page that cannot read the messages of a newer
  service does not wait. Should that version then have to go, the page of the old one comes back and says why.

An installed version is updated by its own code. Later versions therefore have to keep what that code relies on: the
name and form of the bundle with all of `PROGRAM_FILES`, `--version` that prints nothing else, `start` with `--no-open`
and `--no-code`, `GET /api/health` with the version, the proof, the forms of `version` and `updates.json`,
`OFFICOMMAND_PROGRAM`, `OFFICOMMAND_PORT` and `OFFICOMMAND_DATA_DIR`, and `service.version` in the live message.

The version from before may also have to take over again, and the program in the project folder stays the old one:

- A new version must never write a key into `config.json` that the old one refuses. The old one would not start.
- If `office.json` gets another form, the old version starts empty after a return.
- The token, the commands of the hooks, and `autostart.json` with its launcher keep their form. They were written by one
  version and are used by the other.

No setting leads the check or the download to another place. Tests hand in their own `fetch` (`service/fake-release.ts`).

To publish a version: `npm run bundle`, which builds first, then attach the file from `release/` to the release
`v<version>`. Without it the version is not offered to anybody.

### Store (B, C)

`client/index.ts`: `useOffice`, `useTexts(dictionary)`, `useReducedMotion()`. State and actions are described in
`OfficeState` in `client/store.ts`. An agent that did not change keeps its object, so select narrowly and compare by
reference.

- Name of an agent: `personaName(agent.persona, language)`. Look: `persona.gender` and `persona.seed`.
- Texts for states, activities, errors, themes and the road map: `commonTexts` in `i18n/texts.ts`, for example
  `status.${agent.status}`, `does.${agent.doing}`, `does.${move.kind}`.
- `agent.sessionId` belongs to a real session only when `conversationUrl(sessionId)` is not `null`. In the Claude
  app's own browser pane call `openConversation` instead of using the link.
- Agents vanish from `agents` when their time is up. Walking somebody out of the door is up to the office.

### Office (B)

`office/OfficeView.tsx`, default export, props `OfficeViewProps`. It fills its parent, loads lazily, and never throws:
without WebGL it shows a short message in its own place, no key does anything, and `walk` ends at once. `shot` is for the
landing page: the page decides what is seen, and there is no keyboard, no walking and no captured scrolling. A new
object starts a new flight (`camera/Shots.tsx` in place of `camera/Rig.tsx`), and `onDrawn` says that the first
picture is on the screen.

- `camera` is a request. UI and office both call `aim`. The office carries it out and answers `{ kind: 'free' }` when
  the user takes over. Repeating a request creates a new object. `home` resets the view; `focus` and `follow` keep the
  present angle.
- `nudge(move)` is one step of the camera, for buttons and keys alike; `CAMERA_MOVES` lists them. Turning and zooming
  keep following an agent, panning ends it.
- `walk` and `eyes` are inside (`isInside`). `leave()` leads back out to the view from before.
- `chat.agentId` turns to face the user; the last line `from: 'agent'` is the text of the bubble.
- Keys work on the whole page and are handled in `camera/Keyboard.tsx`; `camera/keys.ts` says which key does what. Two
  belong to the UI: Shift+F, and Escape outside or in a text field. Arrow keys pan only when the focus is on the page
  itself or in the element around `OfficeView`, which also holds the camera buttons.
- `camera/capture.ts` is the only place that holds the mouse (pointer lock). It gives it back when the user leaves,
  opens a chat, loses the connection, turns to another window or closes the page. Browser tests must replace pointer
  lock with an imitation: headless Chrome on Windows locks the real mouse.
- `camera/orbit.ts` is the camera outside with its limits and steps, `camera/framing.ts` the home view, `camera/walk.ts`
  the user on foot. All three are plain calculations without React.

### Interface and landing page (C)

`app/index.html` starts `ui/main.tsx`; `?demo` opens the demo. `index.html` starts `landing/main.tsx`, which always uses
the demo source. The demo source answers `ask` with prepared texts, so the chat panel can be built without a service.
`service.chat` says whether to offer talking at all. The UI shows its no-connection screen while `link` is `lost`, and
says how to get a key while it is `locked`. A locked page without a key does not ask again; it waits for one from another
tab (`storage` event) or in its own address (`hashchange`). One whose key was refused does ask again, more and more
slowly: the office of another account may have been on the port. No usable answer to the proof counts as `lost`.

The landing page is a tour through that office. `landing/stops.ts` says for every stop who it is about and where the
camera stands, with one place in the picture for each of five window shapes. Until the office is drawn, and for good
when it cannot be, a still of the opening view stands in exactly the same place. The stills have to be taken again with
`tools/stills` when the office or the opening view changes.

### Texts

Each area has a `texts.ts` built with `defineTexts({ en, tr })`. Keys and placeholders are typed, and
`i18n/i18n.test.ts` finds every `texts.ts` by itself and checks that both languages are complete.

## Known limits

- Claude Code reports a permission request but not the approval. The service looks for it, which needs the Claude Code
  command line. An answer given within the first two or three seconds, before a look has seen the session waiting, is
  not noticed. The agent then stays "waiting for you" until the approved tool has finished or the turn moves on.
- Claude Code gives one status for a whole session. If an offer of the desktop app and a permission for a subagent are
  open at the same time, answering the permission may end both waits.
- Nothing reports that the user has answered or dismissed a card of the desktop app after the turn. The agent stays
  "waiting for you" until the next prompt or the end of the session.
- Nothing reports the end of a command in the background. The agent is shown as working until the session goes on, which
  Claude Code usually sees to itself. If a command of an unknown kind takes longer than twelve minutes, the agent is
  shown as free, and the activity list never says that it finished.
- A question in the closing message is recognised by its question mark and its place, not by its meaning.
- `session_title` arrives with `SessionStart` and `UserPromptSubmit` only. The Claude desktop app sets it; in a terminal
  it exists only for sessions somebody named.
- A subagent started by another subagent is shown under the main agent.

## Commands

The commands for users are in the README. `src/cli/bootstrap.mjs` installs and builds when needed, then runs
`dist/cli/main.mjs`. The build has three parts: `dist/web` (pages), `dist/hook` (the hook) and `dist/cli` (commands and
service in one file, with their packages inside, because an update brings no `node_modules`).

`npm run dev`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run bundle`, `npm run preview`, and
`npm run check` for all checks. For one area: `npx vitest run src/office`, `npx eslint src/office`.

The dev and the preview server speak to the running service in its own name. They therefore refuse foreign hosts and
origins themselves (`vite.config.ts`). A browser stores its key per port, so the first time run
`npm start -- --no-open` and open the printed address with `47616` or `47617` in place of the port.

## Styling and dependencies

CSS Modules, plus plain CSS for tokens and fonts. Fonts are the Fontsource packages Onest and Bricolage Grotesque, and
Archivo for the headings of the landing page; all contain the Turkish letters. Three.js add-ons come from
`three/addons`. No Drei: it loads files from the internet by default. Everything shipped is under MIT, BSD-3-Clause or
OFL-1.1. `dist/web/licenses.txt` holds the texts, also of the packages inside `dist/cli`. The build stops if a bundled
package has no license text. For a package that is published without one, `licenses/` holds
the text from its repository, for exactly one version.
