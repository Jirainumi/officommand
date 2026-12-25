# Troubleshooting

## The office stays empty

1. `npm run hooks -- status` has to say "installed" for all projects or for the project you work in.
2. Agents appear with their next event. Send a prompt in Claude Code.
3. If the session was open before the hooks were installed, restart it.
4. `npm run simulate` sends made-up events. If those show up, the service is fine and the hooks are the place to look.
5. In Claude Code, `/hooks` lists the active hooks. `"disableAllHooks": true` in any settings file turns off all of
   them.
6. If you use `OFFICOMMAND_PORT` or `OFFICOMMAND_DATA_DIR`, Claude Code needs the same values as the service.
7. The hooks need Claude Code 2.1.139 or newer, and the Node.js they were installed with. With a version manager, or if
   Claude Code runs in WSL, see [installation](installation.md#nvm-fnm-volta-and-other-version-managers).

## "This browser needs a key"

The office runs, but this browser was not let in yet, or the token was renewed since. Run `npm start` in the project
folder. It opens your usual browser. For another one run `npm start -- --no-open` and open the printed address there. The
page that is waiting goes on by itself.

- The address works once, within 60 seconds. If it was too late, run the command again.
- `127.0.0.1` and `localhost` are two different addresses for a browser, and so is another port. Each needs its own key.
- A private window forgets the key when it is closed.
- If a new address does not work even at the first try, another account may have used the code. See
  [privacy](privacy.md#who-can-see-the-office).

## The office forgets agents after a restart

- The service says at the start or while running if it cannot write `~/.officommand/office.json`. Check that the folder
  exists and is writable.
- A file that is damaged or comes from another version is ignored, and the office starts empty.
- Closed sessions, sessions without news for an hour and the sessions of `npm run simulate` do not come back. A session
  in which somebody is waiting for you is kept for four hours.

If the office shows something wrong after a restart, run `npm run stop`, delete `~/.officommand/office.json` and start
again.

## "Port 47615 is used by another program"

Choose another `port` in `~/.officommand/config.json` and start again. The hook reads the same file, so nothing else has
to change. The browser has to be let in again at the new address, which `npm start` does.

## The office on the port "is not the one of this data folder"

It did not prove that it knows the token in your data folder. It gets no events from you, and is neither opened nor
stopped.

- Another account on this computer runs its own office: choose another `port` as above.
- It is yours but was started before an update: press Ctrl+C in its window. If it has none, sign out of the computer and
  in again.
- It is yours but was started with another data folder: set `OFFICOMMAND_DATA_DIR` to that folder and run the command
  again.
- You have deleted the token while it was running: end it as after an update.

## No button for a new version

- It appears only if you have agreed: settings menu, "Look for new versions".
- The office looks once a day, or again after an hour if it could not reach GitHub. After you switch the setting off and
  on again it looks at once.
- The service has to reach `api.github.com` and `github.com` directly. It does not use a proxy. In a network that needs
  one, [update by hand](installation.md#by-hand). It does not ask either while `NODE_TLS_REJECT_UNAUTHORIZED` is `0`,
  because the answer could then come from anybody.

## An update did not work

The office says why, and the version from before goes on running. You can try again or
[update by hand](installation.md#by-hand).

- "Did not start": the new version gave no answer in time or ended right after its start, so the old one was started
  again. `~/.officommand/autostart.log` says more. The same is shown when `~/.officommand/config.json` cannot be read.
- If the office is gone altogether, start it with `npm start`.
- If it ends again and again since an update, go back to the version in the project folder: `npm run stop`, delete
  `~/.officommand/versions`, then `npm start`.

## The page is blank after an update

The service lists the built pages once, when it starts. If you ran `npm run setup` or `npm run build` while it was
running, run `npm run stop`, start it again with `npm start` and reload the page. If it normally runs in the background,
use `npm run autostart -- on` instead of `npm start`.

## The office does not start with the computer

1. `npm run autostart -- status` says whether it is on, whether you switched it off in Windows, and whether the project
   folder or Node.js has moved. `npm run autostart -- on` repairs the last two.
2. Windows starts such programs one after another and can wait up to half a minute for each. With several of them the
   office comes two or three minutes after you sign in. `npm run autostart -- on` starts it at once.
3. `~/.officommand/autostart.log` holds what the last starts had to say, for example that the built program is missing
   or that another program uses the port.

"Windows does not see the new entry" means that the terminal keeps changes to itself. That happens in terminals inside
some other apps, such as the Claude desktop app. Open PowerShell from the Start menu and run the command there.

## Files "are in the way"

The data folder already contains files with names that Officommand uses, but not its hook. That happens when
`OFFICOMMAND_DATA_DIR` names a folder that is used for something else. Choose another folder, or move the files.

## The settings file "was left untouched"

- Claude Code's settings file is not valid JSON, or its hooks have an unexpected form. The message names the file and the
  reason. Repair it and run the command again. Comments are not allowed in it.
- Or the file is read-only, or another program holds it. Make it writable or close the program, and run the command
  again. The other projects have been taken care of in the meantime.

## PowerShell: "running scripts is disabled on this system"

Write `npm.cmd` in place of `npm`. See [installation](installation.md#powershell).

## An agent keeps "waiting for you" although I answered

Claude Code does not report the approval itself. The office looks for it every few seconds, or about every 15 seconds
when the agent has been waiting for some minutes. That needs the Claude Code
[command line](https://code.claude.com/docs/en/setup), also if you use the desktop app. To check it, run
`claude agents --json` in a terminal: it has to print a list. After a failed attempt the office waits five minutes before
the next one.

Without the command line, or if you answered within the first two or three seconds, the state changes when the approved
tool has finished or the turn goes on.

If the agent has ended its turn with a question or a card that suggests a new session, it waits until you write in that
conversation or close it. Pressing a button on the card is not reported.

## An agent asked me something but shows "done"

There has to be a question mark in the last paragraph of its closing message, in the list at its end or right before
that list. Questions further up do not count. After an update restart the office, because that renews the hook: `npm run
stop`, then `npm start`.

## An agent is "unknown"

It was working and then nothing was heard for a long time. Either a tool runs for very long, or Claude Code was closed
without saying goodbye. Agents are also unknown when Officommand itself was off for two minutes or more while they
were working or waiting for you. The next event corrects it; otherwise the agent leaves after a while.

## The conversation has no name

The name arrives with your next message in that conversation, so write something there first. Sessions in a terminal
have a name only if you gave them one, for example with `/rename`.

## The link does not open the conversation

It needs the Claude desktop app. The address it uses is not officially documented and may change.

## Talking to agents does not work

- "Turned off": set `chat` to `true` in `~/.officommand/config.json` and restart the service.
- "Claude Code was not found": the Claude desktop app alone is not enough. Install the
  [command line](https://code.claude.com/docs/en/setup). The service looks for `claude` in the `PATH` of the terminal it
  was started from and in `~/.local/bin`, where the official installer puts it. If yours is somewhere else, start the
  service from a new terminal in which `claude` works.
- Other failures: run `claude` in a terminal. It has to be signed in once, even if you are signed in to the desktop app.
  If `claude --resume` does not work there either, update Claude Code.

## Restore my Claude Code settings by hand

Every changed file has a dated copy in `~/.officommand/backups`.
