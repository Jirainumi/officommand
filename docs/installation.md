# Installation

## What you need

- Node.js 20.19 or newer
- Claude Code, in the terminal or in the Claude desktop app. Two things need the
  [command line](https://code.claude.com/docs/en/setup) even if you normally use the desktop app. Everything else works
  with the desktop app alone.
  - Noticing soon that you have given a permission or answered a question. It is enough that the command line is
    installed. Without it, the agent shows "waiting for you" until the approved tool has finished.
  - Talking to agents, which is off by default. Run `claude` once to sign in.
- A recent version of Claude Code. Four things depend on it:
  - The event for an interrupted turn needs 2.1.335 or newer. Older versions skip that one hook; very old ones may
    refuse a settings file with an event they do not know. If that happens, update Claude Code.
  - Talking to an agent of any project needs 2.1.223 or newer.
  - Noticing your answer needs a command line that knows `claude agents --json`. Tested with 2.1.358.
  - The hooks use the `args` field of hook commands, so no shell is involved.

The demo and `npm run simulate` work without Claude Code.

## Setup

```
npm run setup
```

1. Checks the Node.js version, installs the packages if they are missing and builds the program.
2. Creates the data folder with your settings, a random token and a copy of the hook.
3. Asks where to install the hooks:
   - **All projects:** `~/.claude/settings.json`
   - **One project:** `.claude/settings.local.json` in its folder. This file is meant for you alone, not for the
     repository.
   - **Not now:** you can do it later with `npm run hooks -- install`.

Without questions, for example in a script: `npm run setup -- --hooks all`, `npm run setup -- --hooks none` or
`npm run setup -- --project <folder>`. When nobody is there to answer and no choice is given, no hooks are installed.

### What happens to your Claude Code settings

- A backup is written to the `backups` folder of the data folder before every change.
- Only entries that carry the marker `--officommand-hook` are added, replaced or removed. Everything else stays,
  including hooks of other programs.
- A file that is not valid JSON, or whose hooks have an unexpected form, is not touched.
- `npm run hooks -- install --dry-run` says whether a file would change, without changing it.
- A line that you wrote in compact form can come back spread over several lines. Its meaning stays the same.

## Start

```
npm start
```

Builds again if the sources have changed, starts the service and opens the browser. The office continues where it was;
see [privacy](privacy.md#the-copy-of-the-office) for the file behind that. `npm start -- --no-open` leaves
the browser closed. If the program is running already, it says so and opens the page.

## Stop

Press Ctrl+C in its window, or from anywhere in the project folder:

```
npm run stop
```

The office saves what it knows and ends. The command also works when the office runs in the background. It stops only an
office of the same data folder, and leaves any other program on the port alone.

## Start with the computer

Only on Windows for now, and off until you switch it on:

```
npm run autostart -- on
npm run autostart -- off
npm run autostart -- status
```

`on` starts the office in the background at once, the same way Windows will do it when you sign in: without a window and
without opening the browser. If that does not work, it shows the reason and autostart stays off. The page is at
`http://127.0.0.1:47615/app/` as usual. `off` does not stop an office that is running.

- It needs no administrator. It is an entry for your user account under
  `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, named `Officommand`.
- You can also switch it off in Windows: Task Manager > Startup apps. The entry starts through the Windows console host,
  so look for "Console Window Host" (`conhost.exe`), in the language of your Windows.
- Run `on` in PowerShell or Windows Terminal from the Start menu. A terminal inside another app may keep the change to
  itself; the command notices that and says so.
- At sign-in the program starts as it was last built. Nothing is installed, built or updated then.
- What it would print goes to `~/.officommand/autostart.log`. The file starts over when it reaches 64 KB.
- If `OFFICOMMAND_DATA_DIR` or `OFFICOMMAND_PORT` is set when you run `on`, their values are kept for the start at
  sign-in.

## Settings

`~/.officommand/config.json`:

```json
{
  "port": 47615,
  "fileNames": false,
  "chat": false
}
```

| Setting | Meaning | Takes effect |
| --- | --- | --- |
| `port` | Port of the service on this computer | after a restart of the service |
| `fileNames` | `true`: also send the name of the file an agent works on, never its path | at once; names stored earlier go at the next start of the service |
| `chat` | `true`: allow talking to agents. Needs the Claude Code command line. Read [privacy](privacy.md#talking-to-an-agent) first | after a restart of the service |

These environment variables replace the usual places. Set them for Claude Code as well, not only for the service:

| Variable | Replaces |
| --- | --- |
| `OFFICOMMAND_PORT` | `port` in the settings |
| `OFFICOMMAND_DATA_DIR` | `~/.officommand` |
| `CLAUDE_CONFIG_DIR` | `~/.claude`; this is Claude Code's own variable |

## Update or move

Before an update run `npm run stop`, and after it `npm run setup`. It keeps your settings and renews the copy of the
hook. Then start the office again.

The hooks point to the data folder, not to this project folder, so they still work after you moved the project folder.
They also contain the place of Node.js. If you moved that, `npm run hooks -- status` says "not up to date", and `npm run
hooks -- install` repairs it.

Autostart needs both places. After moving the project folder or Node.js, run `npm run autostart -- on` again;
`npm run autostart -- status` says when that is necessary.

## Remove

```
npm run remove
```

Switches autostart off, removes the hooks from every settings file they were installed in, then asks whether to delete
the data folder with your settings, the token, the backups and the copy of the office. Run `npm run stop` first: while
the service runs, the folder is not deleted. `--delete-data` and `--keep-data` answer in advance, `--dry-run` only shows
what would happen. Afterwards you can delete the project folder.
