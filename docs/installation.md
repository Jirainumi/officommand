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
  - The hooks need 2.1.139 or newer. They use the `args` field of hook commands, so that no shell is involved, and that
    version introduced it. Update an older Claude Code before you install the hooks.

The demo and `npm run simulate` work without Claude Code.

### PowerShell

- If PowerShell says that running scripts is disabled on this system, it refuses the script `npm.ps1`. Write `npm.cmd`
  in place of `npm`, for example `npm.cmd run setup`. No setting has to be changed for that.
- In PowerShell some versions of npm 10 swallow options after `--`. `npm.cmd` passes them on. If `--dry-run` is
  swallowed, Officommand notices it and still changes nothing.

### nvm, fnm, Volta and other version managers

The hooks and autostart contain the place of one Node.js program. A version manager often keeps every version in a folder
of its own. When you remove the version that you ran the setup with, the hooks no longer start and the office stays
empty. Then run `npm run hooks -- install` with the new version, for each `--project <folder>` as well, and
`npm run autostart -- on` if you use it.

### WSL

Claude Code inside WSL has a home folder of its own and does not see hooks that were installed on Windows. Set up and
start Officommand on the side on which Claude Code runs, so inside WSL in this case. If no browser opens there, run
`npm start -- --no-open` and open the printed address on Windows. This has not been tried yet.

## Download

```
git clone https://github.com/Jirainumi/officommand.git
cd officommand
```

Without Git: on the [project page](https://github.com/Jirainumi/officommand) choose Code > Download ZIP, unpack it and
open a terminal in the folder that holds `package.json`.

Choose a place where the folder can stay. All commands run in it, and autostart starts the program from there. If you move
it later, run `npm run autostart -- on` again.

## Setup

```
npm run setup
```

1. Checks the Node.js version, installs the packages if they are missing and builds the program.
2. Creates the data folder with your settings, a random token and a copy of the hook.
3. Asks where to install the hooks:
   - **All projects:** `~/.claude/settings.json`
   - **One project:** `.claude/settings.local.json` in its folder. This file is meant for you alone, not for the
     repository. If the file is new, the setup reminds you to add it to `.gitignore`. It does not change `.gitignore`.
   - **Not now:** you can do it later with `npm run hooks -- install`.

Without questions, for example in a script: `npm run setup -- --hooks all`, `npm run setup -- --hooks none` or
`npm run setup -- --project <folder>`. When nobody is there to answer and no choice is given, no hooks are installed.

### What happens to your Claude Code settings

- A backup is written to the `backups` folder of the data folder before every change.
- Only entries that carry the marker `--officommand-hook` are added, replaced or removed. Everything else stays,
  including hooks of other programs.
- A file that is not valid JSON, or whose hooks have an unexpected form, is not touched. Neither is a read-only one.
- `npm run hooks -- install --dry-run` says whether a file would change, without changing it.
- A line that you wrote in compact form can come back spread over several lines. Its meaning stays the same.

## Start

```
npm start
```

Builds again if the sources have changed, starts the service and opens the browser. The office continues where it was;
see [privacy](privacy.md#the-copy-of-the-office) for the file behind that. If the program is running already, it says so
and opens the page.

### Letting a browser in

Only browsers with a key can see the office, so that other accounts on the same computer cannot;
see [privacy](privacy.md#who-can-see-the-office).

- `npm start` gives the key to your usual browser. Once is enough: afterwards the address, a bookmark or a reload works.
- For any other browser, also the browser pane of the Claude app, run `npm start -- --no-open` and open the printed
  address there. It works once, within 60 seconds.

Both also work while the office is running. A browser without a key says so and goes on by itself once it has one.

### More than one person on this computer

Each account sets up Officommand for itself and has its own data folder, but a port can be used only once. If another
account's office has it, `npm start` says so and opens nothing. Choose another `port` in the settings of one of the two.

## Stop

Press Ctrl+C in its window, or from anywhere in the project folder:

```
npm run stop
```

The office saves what it knows and ends. The command also works when the office runs in the background. It stops only an
office of the same data folder, and leaves any other program on the port alone, also the office of another account.

## Start with the computer

Only on Windows for now, and off until you switch it on:

```
npm run autostart -- on
npm run autostart -- off
npm run autostart -- status
```

`on` starts the office in the background at once, the same way Windows will do it when you sign in: without a window and
without opening the browser. If that does not work, it shows the reason and autostart stays off. The page is at
`http://127.0.0.1:47615/app/` as usual; the first time in a browser, open it with `npm start`. `off` does not stop an
office that is running.

- It needs no administrator. It is an entry for your user account under
  `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, named `Officommand`.
- You can also switch it off in Windows: Task Manager > Startup apps. The entry starts through the Windows console host,
  so look for "Console Window Host" (`conhost.exe`), in the language of your Windows.
- Run `on` in PowerShell or Windows Terminal from the Start menu. A terminal inside another app may keep the change to
  itself; the command notices that and says so.
- The office can come two or three minutes after you sign in. Windows starts these programs one after another and can wait
  up to half a minute for each.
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

## Update

### With the button

From version 0.10.0 on, the office asks once whether it may look for new versions. If you agree, it asks GitHub once a
day; see [privacy](privacy.md#looking-for-new-versions). When there is one, a button appears at the top. It shows what
changed, and "Update" does the rest: the office closes for a moment and comes back with the new version. Your agents go on
working meanwhile, and the page reconnects by itself. If the new version does not start, the old one comes back.

- After an update the office runs in the background, also if you had started it in a terminal. To stop it:
  `npm run stop`.
- The new version is in `~/.officommand/versions`. The project folder stays as it is, and you still need it: all commands
  and autostart begin there and hand over to the newer version. If the version in the project folder is the same or newer,
  that one runs.
- If you have changed the program yourself, the office shows the commands for an update by hand instead of the button, and
  always runs your copy. It notices this only in a folder that you downloaded with Git. A copy from another repository,
  such as your own fork, counts as changed, and so does one for which Git gives no answer.
- To go back to the version in the project folder, run `npm run stop`, delete `~/.officommand/versions` and start again.

### By hand

1. `npm run stop`
2. With Git: `git pull`. Without: put the folder from the new ZIP in place of the old one.
3. `npm run setup`, which keeps your settings and renews the copy of the hook
4. `npm start`

An office that is still running from before the update may not be recognised as yours;
see [troubleshooting](troubleshooting.md#the-office-on-the-port-is-not-the-one-of-this-data-folder).

## Move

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
the service runs, the folder is not deleted. Files in it that are not from Officommand stay, also in `backups`.
`--delete-data` and `--keep-data` answer in advance, `--dry-run` only shows what would happen. Afterwards you can
delete the project folder.
