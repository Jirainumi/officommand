# Officommand

See your Claude Code sessions and their subagents at work in a 3D office on your own computer. Every agent is a
character with a name and a look of its own. You can tell at a glance who is working, who is done and, above all,
who is waiting for you.

- Runs locally and opens in the browser. No cloud, no account, no telemetry. Once installed, it makes no requests to
  the internet, unless you turn on talking to agents.
- A light touch on Claude Code: the hooks run in the background, print nothing and always report success. Only the end
  of a session waits for its hook, normally a fraction of a second.
- Picks up where it left off: after a restart the agents, their names and what they did last are back.
- Can start together with the computer, in the background and without a window. Off by default, Windows only for now.
- English and Turkish, six themes, and a demo that needs no Claude Code at all.

Version 0.9.0 · MIT license · by Jirainumi. Officommand is not affiliated with Anthropic. After a build the license
texts of the libraries and fonts in the pages are in `dist/web/licenses.txt`.

## Quick start

You need [Node.js](https://nodejs.org) 20.19 or newer. In the folder of this project:

```
npm run setup
npm start
```

`setup` installs the packages, builds the program and asks where the hooks should go: all projects, one project or
nowhere yet. `start` runs the service and opens `http://127.0.0.1:47615/app/`. Ctrl+C or `npm run stop` stops it.

To look around first, open the demo with `/app/?demo`, or run `npm run simulate` in a second terminal.

The Claude desktop app alone is enough, except for two things that need the
[Claude Code command line](https://code.claude.com/docs/en/setup): noticing soon that you have given a permission,
and talking to agents. Talking is off by default and also needs you to sign in once by running `claude`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run setup` | Prepare everything, choose where the hooks go |
| `npm start` | Start the service and open the office |
| `npm run stop` | Save and stop the service, also one that runs in the background |
| `npm run autostart -- on` | Start the office in the background now and whenever you sign in to Windows |
| `npm run autostart -- off` | Do not start it at sign-in any more |
| `npm run autostart -- status` | Show whether that is on and works |
| `npm run hooks -- status` | Show where the hooks are installed |
| `npm run hooks -- install` | Install them for all projects, or with `--project <folder>` for one |
| `npm run hooks -- uninstall` | Remove them everywhere, or with `--project <folder>` from one |
| `npm run simulate` | Send made-up events to the running service |
| `npm run remove` | Remove the hooks, switch autostart off and, if you agree, the data folder |

Add `--dry-run` to `hooks install`, `hooks uninstall` or `remove` to see what would change. All options are in
[docs/installation.md](docs/installation.md).

## Privacy in short

The hook keeps a short list of fields and drops everything else before it leaves its process. Prompts, commands, tool
inputs, outputs, file contents, paths, messages and raw error texts do not even reach the local service. The service
listens on `127.0.0.1` only. It keeps a small copy of what the office shows in the data folder, to continue after a
restart. File names and talking to agents are off until you turn them on. The full list is in
[docs/privacy.md](docs/privacy.md).

## Honest limits

- Only Claude Code is supported.
- Claude Code reports that it asks for permission, but not that you gave it. If its command line is installed, the
  office looks for that every few seconds, and less often when you take long. Without it, or when you answer within the
  first two or three seconds, an agent can show "waiting for you" until the approved tool has finished.
- An agent that ends its turn with a question is "waiting for you" as well. The question is recognised by a question
  mark in the last paragraph or list of the message, so a question without one is missed. In the Claude desktop app the
  question for the next step and the cards that suggest a new session count too. A card you have answered keeps the
  agent waiting until you write in that conversation.
- The name of a conversation arrives with the next message in it. In a terminal, a session has one only if you gave it
  one, for example with `/rename`.
- What happens while the service is off is not seen. After two minutes or more without it, an agent that was working or
  waiting for you is shown as "unknown" until its next event.
- The link that opens a conversation in the Claude app uses an address that is not officially documented.
- Developed and tested on Windows. macOS and Linux are supported by design but have not been tried yet. Starting
  together with the computer exists only on Windows.

## Roadmap

None of this exists yet. These are plans, not promises, and there are no dates.

**Next**

- A desktop notification when an agent waits for you
- The whole chat with your agents, from the office
- Approvals, answers and choices from the office
- An office or a floor of its own for every project
- Front desk: write a request, go to the right office
- Subagents of one session in the meeting room

**Later**

- Daily summary and session history
- Linking separate sessions to the chat that started them
- Tokens and cost per agent

## More

[Installation](docs/installation.md) · [Privacy](docs/privacy.md) · [Troubleshooting](docs/troubleshooting.md) ·
[Architecture](docs/ARCHITECTURE.md) · [Changes](CHANGELOG.md)
