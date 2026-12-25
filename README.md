<p align="center">
  <img src="public/icon.svg" width="76" height="76" alt="">
</p>

<h1 align="center">Officommand</h1>

<p align="center">
  <strong>Agents in the office. You in command.</strong><br>
  Your Claude Code sessions and their subagents at work in a 3D office on your own computer.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#a-look-around">A look around</a> ·
  <a href="#six-offices">Six offices</a> ·
  <a href="#privacy-in-short">Privacy</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/office-still.webp">
    <img src="docs/images/office.webp" width="1280" alt="The office in motion: agents work at their desks and two play table tennis. One raises its hand with a question, and another gets the permission it was waiting for.">
  </picture>
</p>

<p align="center">
  Version 0.10.0 · MIT license · by Jirainumi · English and Turkish
</p>

Every agent is a character with a name and a look of its own. You can tell at a glance who is working, who is done
and, above all, **who is waiting for you**.

- 🏠 **Stays on your computer.** No cloud, no account, no telemetry. Once installed, it makes no requests to the
  internet, unless you turn on talking to agents or the check for new versions.
- 🪶 **A light touch on Claude Code.** The hooks run in the background, print nothing and always report success. Only
  the end of a session waits for its hook, normally a fraction of a second.
- 🔁 **Picks up where it left off.** After a restart the agents, their names and what they did last are back.
- 🎁 **New versions with one button.** If you allow it, the office looks for them once a day. You see what changed and
  decide. If the new version does not start, the old one comes back.
- 🌙 **There when you are.** It can start together with the computer, in the background and without a window. Off by
  default, Windows only for now.

## A look around

The pictures show the demo, so nobody in them is real.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/waiting.webp" alt="Liam stands at his desk with a raised hand and a yellow question mark above his head. A note says that he needs your permission.">
      <br><strong>You have the final say</strong><br>
      An agent that needs a permission, an answer or a decision gets up and raises its hand. One click takes you to its
      conversation in the Claude desktop app.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/walk-in.webp" alt="The office at eye level: desks, the kitchen and a city at night behind the windows.">
      <br><strong>Walk in</strong><br>
      Press <kbd>F</kbd> and walk between the desks with keyboard and mouse. Agents with nothing to do are in the lounge,
      in the kitchen or at the table tennis table.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/their-screen.webp" alt="The view of an agent on its own monitor. It reads: Working, writing code, write tests for the discounts.">
      <br><strong>See through their eyes</strong><br>
      Sit down in an agent's place and read on its monitor what it is doing right now and what it did before.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/talk.webp" alt="An agent answers the question what it is doing in a speech bubble above its desk.">
      <br><strong>Ask for a report</strong><br>
      A read-only copy of the session answers, so the work itself is not interrupted. It uses tokens, so it is off until
      you turn it on.
    </td>
  </tr>
</table>

Seven states tell you how things are:

| | State | What it means |
| :---: | --- | --- |
| 🟡 | **Waiting for you** | Needs your permission, an answer or a decision |
| 🔵 | **Working** | Busy with your request, with what it is doing in plain words |
| ✅ | **Done** | Has just finished |
| 🟢 | **Available** | The session is open and there is nothing to do |
| 🔴 | **Error** | Claude Code reported an error, and you see which kind |
| 🟣 | **Unknown** | Was working, but has not been heard from for a while |
| ⚪ | **Disconnected** | The session has ended, and the agent is walking out |

## Six offices

Pick the one you like. The whole program takes on its colors.

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/images/theme-night.webp" alt="Night Studio: blue and violet light, a city at night"><br>Night Studio</td>
    <td width="33%" align="center"><img src="docs/images/theme-leather.webp" alt="Navy &amp; Leather: dark blue walls, wooden floor, leather sofas"><br>Navy &amp; Leather</td>
    <td width="33%" align="center"><img src="docs/images/theme-mediterranean.webp" alt="Mediterranean: terracotta floor, blue arched windows"><br>Mediterranean</td>
  </tr>
  <tr>
    <td width="33%" align="center"><img src="docs/images/theme-nordic.webp" alt="Nordic: light wood, a snowy forest outside"><br>Nordic</td>
    <td width="33%" align="center"><img src="docs/images/theme-pastel.webp" alt="Pastel: pink walls, round windows"><br>Pastel</td>
    <td width="33%" align="center"><img src="docs/images/theme-classic.webp" alt="Classic: gray carpet, blue sofas"><br>Classic</td>
  </tr>
</table>

## Quick start

You need [Node.js](https://nodejs.org) 20.19 or newer and [Git](https://git-scm.com). In a folder where the program can
stay:

```
git clone https://github.com/Jirainumi/officommand.git
cd officommand
npm run setup
npm start
```

Without Git: on the project page choose Code > Download ZIP, unpack it, open a terminal in the folder that holds
`package.json` and go on with `npm run setup`.

`setup` installs the packages, builds the program and asks where the hooks should go: all projects, one project or
nowhere yet. `start` runs the service and opens `http://127.0.0.1:47615/app/`. Ctrl+C or `npm run stop` stops it.

Only browsers you have let in can see the office. `npm start` lets your usual one in, and once is enough. For another
browser run `npm start -- --no-open` and open the address it prints there. Both also work while the office is running.

To look around first, open the demo with `/app/?demo`, or run `npm run simulate` in a second terminal.

The hooks need Claude Code 2.1.139 or newer. The Claude desktop app alone is enough, except for two things that need the
[Claude Code command line](https://code.claude.com/docs/en/setup): noticing soon that you have given a permission,
and talking to agents. Talking is off by default and also needs you to sign in once by running `claude`.

<details>
<summary><strong>All commands</strong></summary>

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

</details>

## Privacy in short

```
Claude Code  →  hook  →  local service  →  your browser        all of it on your computer
```

The hook keeps a short list of fields and drops everything else before it leaves its process. Prompts, commands, tool
inputs, outputs, file contents, paths, messages and raw error texts do not even reach the local service. The service
listens on `127.0.0.1` only. It keeps a small copy of what the office shows in the data folder, to continue after a
restart. File names, talking to agents and the check for new versions are off until you turn them on. The full list is
in [docs/privacy.md](docs/privacy.md).

## Honest limits

- Only Claude Code is supported.
- Developed and tested on Windows. macOS and Linux are supported by design but have not been tried yet. Starting
  together with the computer exists only on Windows.
- Other accounts on the same computer cannot see your office. While it is off, though, another program can take its place
  at the same address, and administrators can read everything. More in
  [docs/privacy.md](docs/privacy.md#who-can-see-the-office).

<details>
<summary><strong>More of them, in detail</strong></summary>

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

</details>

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

Officommand is not affiliated with Anthropic. Claude and Claude Code are products of Anthropic. After a build the
license texts of the libraries and fonts in the pages are in `dist/web/licenses.txt`.
