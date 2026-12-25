# Privacy

Once its npm packages are installed, Officommand makes no requests to the internet. There are two exceptions, both off by
default: [talking to an agent](#talking-to-an-agent) and [looking for new versions](#looking-for-new-versions).

## What the hook passes on

Claude Code hands each event to the hook, including prompts, commands and outputs. The hook builds a new, small event
from the fields below and drops the rest inside its own process.

| Field | Example |
| --- | --- |
| Name and time of the event | `PreToolUse` |
| Id of the session and of the subagent | `550e8400-…` |
| Name of the project folder, without its path | `web-shop` |
| Name of the conversation, if it has one | `Rework the basket` |
| Name of the tool | `Edit` |
| Kind of command, one of a few fixed words | `test` |
| Kind of work that goes on in the background when the agent has answered, one of a few fixed words | `build` |
| Type and short description of a subagent | `Explore`, `Find the price rules` |
| Whether a subagent has delivered its result. Only yes, or nothing at all | `true` |
| Kind of error, one of the documented words | `rate_limit` |
| Whether the agent has left something for you to answer. Only yes, or nothing at all | `true` |
| Name of the file, without its path. **Only if you set `fileNames` to `true`** | `basket.ts` |

Three of these are free text: the name of the conversation, the description of a subagent and the name of the project
folder. They are shown as they are. The first two are usually written by the model, from what you asked for. They can
repeat your prompt in other words, so a confidential detail can end up in them. If you start Claude Code in your home
folder, the project is called like that folder, which is often your user name.

### How the hook knows that you are asked something

An agent often asks by ending its turn. To show "waiting for you" then, the hook looks at three things inside its own
process and passes on nothing but "yes":

- The end of the agent's closing message: whether there is a question mark in the right place.
- In the Claude desktop app, whether the agent has filled in the question for the next step.
- In the Claude desktop app, whether the agent has put up a card that suggests a new session.

The question, the message and the card are not passed on, stored or shown.

### How the hook knows that work goes on in the background

When an agent has answered, Claude Code gives the hook a list of what is still running, with commands and descriptions.
The hook picks the one entry that says most, reduces it to one fixed word such as `test`, and passes on only that word.
If nothing is running, or only things like a development server, it passes on nothing.

## What stays inside the hook

Prompts, commands, lists of running tasks, tool inputs, outputs, file contents, paths, messages, notification texts and
raw error texts. Fields that a future version of Claude Code may add stay there too, because the hook copies only what
is on the list.

## The service

- Listens on `127.0.0.1`, so other computers cannot reach it.
- Accepts events and our own commands only with a random token that is stored in the data folder.
- Shows the office, answers questions and opens conversations only for browsers that have a key.
- Refuses pages of other sites and unknown `Host` headers.
- Limits size, rate and number of connections.
- Works in memory and keeps one small copy of the office on disk, described below.

### Who can see the office

Every account on this computer can reach `127.0.0.1`. That is why a browser needs a key:

- `npm start` opens the page with a code in the address. The page trades it for the key and removes it from the address.
  A code works once, within 60 seconds. The browser stores the key and presents it from then on.
- The key is calculated from the token but does not reveal it. With the key one can see the office, talk to agents if you
  turned that on, and open conversations. One can neither send events nor stop the service.
- To withdraw it from all browsers, run `npm run stop`, delete `~/.officommand/token` and run `npm start`.
- The home page and the demo are open to everybody on this computer. They contain nothing of yours.

The other way round, the hook and the commands do not trust whatever is on the port. Before they send the token or an
event, the service has to prove that it knows the token. The page does the same before it presents its key.

What remains:

- While your office is off, any program on this computer can take the port and show a page of its own at the same
  address. If you open that page, it can read what your browser has stored for this address, including the key. When
  `npm start` says that the port is taken although your office is off, do not open the address, and renew the token as
  above.
- On macOS and Linux other accounts can usually see how programs were started, and so the code while the browser opens.
  Whoever is faster can use it up. If your browser is then not let in, renew the token. `npm start -- --no-open` avoids
  this, because it only prints the address.
- Any program that runs under your user account can read the token and the key, just as it can read your other files.
  So can administrators.

### How the service notices that you have answered

Claude Code reports that it asks you something, but not that you have answered. While somebody in the office waits for
you during a turn, the service therefore runs `claude agents --json` now and then, a documented command that lists the
running sessions.

- The list also contains names and folders. The service uses only the id of each session and whether it is busy, waiting
  or idle. The rest is dropped at once. Nothing of the list is stored, logged or sent anywhere, not even to the browser.
- The command reads what is on your computer. It uses no tokens, and no session gets a message.
- It is started in a way that keeps it from connecting to the internet: updates and other traffic are turned off, and it
  gets a proxy address that leads nowhere. Only a proxy in your own Claude Code settings could take precedence.
- It never runs while nobody waits, and not at all without the Claude Code command line.

## What is stored

In `~/.officommand`: your settings, the token, the copy of the hook, a list of the Claude Code settings files with our
hooks in them, and backups of those files. The backups are complete copies, so they contain whatever you keep in your
Claude Code settings. In the browser: its key, and theme, language and other choices from the settings menu.

### Starting with the computer

Only if you switch it on with `npm run autostart -- on`:

- An entry `Officommand` among the startup programs of your Windows account. It contains the places of Node.js
  and of the data folder.
- In `~/.officommand`: `autostart.mjs`, which starts the office, and `autostart.json` with the places of the program and
  of the data folder, and the value of `OFFICOMMAND_PORT` if you use it.
- `~/.officommand/autostart.log`: when the office started and stopped, its address, and problems with their technical
  details, which can include places of files of this program. Nothing about agents, sessions or projects. It starts over
  at 64 KB.

`npm run autostart -- off` deletes all of this except the log. `npm run remove` does the same, and deletes the log
together with the data folder, if you agree.

### New versions

- `~/.officommand/updates.json`: your answer to the question, when to ask next, the latest release that was found with its
  notes, and why the last update failed, if it did
- After an update: `~/.officommand/versions` with the downloaded program, `version` with its number, and
  `background.mjs`, which starts it without a window. What it has to say goes to `autostart.log`, described above.

`npm run remove` deletes all of this together with the data folder, if you agree.

### The copy of the office

`~/.officommand/office.json` lets the office continue after a restart. It is a readable text file on your computer, is
sent nowhere, and contains only what the office can show:

- Ids of sessions and subagents, name of the project folder, name of the conversation
- Name and look of each character
- State of each agent with its times, what it is doing in one of a few fixed words, kind of work in the background, kind
  of error, and whether it has asked you something
- Type and short description of subagents, also of those that are about to start
- Up to 120 last activities of a session, in the same fixed words, with their times
- Names of files, without their paths. **Only if you set `fileNames` to `true`**

Names of tools are not in it, and neither are the sessions of `npm run simulate`. A session is dropped from the file
when it is dropped from the office: ten minutes after it was closed, or after an hour without news. If somebody in it is
waiting for you, it stays for four hours. After you turn `fileNames` off, the next start of the service removes the file
names that are still stored.

To delete it, run `npm run stop` and delete the file. The office then starts empty, and the service writes a new one.
`npm run remove` deletes it together with the data folder, if you agree.

## Talking to an agent

Off unless you set `chat` to `true` in the settings. Then you can ask an agent what it is doing.

- The answer comes from a temporary copy of the session, made with documented options of Claude Code
  (`--resume`, `--fork-session`, `--no-session-persistence`). The original session gets no message.
- The copy has no built-in tools and no MCP servers, and hooks are turned off for it. It cannot change files or run
  commands. Hooks that an administrator enforces are the exception; those cannot be turned off.
- **Your question and the conversation so far go to Anthropic through Claude Code, and each answer uses tokens of your
  account.**
- It works only from a page opened directly on this computer, not through a proxy or tunnel that identifies itself.
  One question at a time, ten in five minutes, 500 characters each, and at most 90 seconds per answer.

## Looking for new versions

Off until you answer the question in the office with yes. You can change the answer in the settings menu.

- The local service then asks GitHub for the latest release of this project, at most once a day. If it reaches nobody, it
  tries again after an hour, and after a download that failed it asks once more. The page itself connects to no other
  address.
- GitHub sees your IP address and that a program called `officommand` asks. Nothing about you, your agents, your projects
  or the version you use is sent.
- When you press "Update", the service downloads one file from the release on GitHub. It installs the file only if its
  checksum is the one GitHub states, the version is newer and the program in it has started once. Nothing is ever
  installed without your click.
- The new version goes to `~/.officommand/versions`. Your project folder is not changed.
- Like with every program that you download, you trust its author here: whoever controls the project on GitHub decides
  what a new version contains. If you would rather look at each change first, answer no and
  [update by hand](installation.md#by-hand).

## Opening a conversation

The link to a conversation is a `claude://` address that your browser hands to the Claude app. Inside the browser pane
of the Claude app the local service opens it instead. It does so only for the id of a session that is in the office at
that moment.
