# Changes

Versions follow [Semantic Versioning](https://semver.org): the middle number goes up with a new feature, the last one
with a fix. 0.9.0 is the first version with a published state of the code. The ones before it are steps of the
development, numbered afterwards; they cannot be downloaded separately.

## 0.10.0 (2026-12-25)

- New versions with one button. The office asks once whether it may look for them. If you agree, it asks GitHub once a
  day, shows what changed and updates itself when you say so. If the new version does not start, the old one comes back.
  The files in your project folder are not touched
- Copies of the program that you have changed yourself, or that come from another repository, are never replaced; the
  office shows the commands instead
- `remove` deletes nothing in a data folder that does not look like ours
- README: how to download the program, with and without Git. Autostart can take two or three minutes after you sign in

This version has to be installed by hand for the last time: run `npm run stop`, then `git pull` or put the
folder from the new ZIP in place of the old one, then `npm run setup` and `npm start`.

## 0.9.2 (2026-12-25)

Security and safety, found in a review of the whole program. Before the update run `npm run stop`.

- Only browsers you have let in can see the office, talk to agents and open conversations. `npm start` lets your usual
  browser in, once is enough. Before, other accounts on the same computer could look in
- The hook and the commands send nothing before the service has proved that it belongs to your data folder. The office of
  another account is neither opened nor stopped
- `--dry-run` also holds when npm keeps the option to itself, and commands that do not know it refuse it
- `remove` deletes only our own backups, setup leaves files of others in the data folder alone, and read-only settings
  files are not touched
- A reminder to keep hooks for a single project out of git
- The development server refuses other websites
- Documents: which Claude Code version the hooks need, version managers, WSL, PowerShell, shared computers

## 0.9.1 (2026-12-24)

- The details of a waiting agent say how soon the office notices a permission you have already given
- README with pictures from the demo

## 0.9.0 (2026-12-24)

- Agents go back to work on the screen soon after you have given a permission, answered a question or approved a plan,
  if the Claude Code command line is installed

## 0.8.0 (2026-12-24)

- Home page and office for phone sizes from 320 px, upright and on the side
- Agents' names no longer cover the screen that says the service is not running
- Road map brought up to date

## 0.7.1 (2026-12-24)

- New texts on the home page: "Agents in the office. You in command."

## 0.7.0 (2026-12-24)

- New home page: a tour through the living office

## 0.6.1 (2026-12-24)

- Logo and name in one line on the wall of the office

## 0.6.0 (2026-12-24)

- The name is Officommand. The data folder, the hooks and the environment variables carry it too

## 0.5.1 (2026-12-24)

- New logo: the lit window

## 0.5.0 (2026-12-24)

- An agent whose tests, build or other work goes on in the background is shown as working

## 0.4.5 (2026-12-24)

- A sign with the name on the wall, readable from the opening view

## 0.4.4 (2026-12-24)

- The licence texts of all libraries and fonts lie next to the built pages

## 0.4.3 (2026-12-24)

- Sessions without news leave after one hour instead of four. Whoever waits for you still stays for four

## 0.4.2 (2026-12-24)

- A green box next to the name of agents that have finished

## 0.4.1 (2026-12-24)

- Subagents that never report their end no longer stay in the list

## 0.4.0 (2026-12-24)

- "Waiting for you" also for turns that end with a question, a decision or a suggestion

## 0.3.0 (2026-12-24)

- Starting together with the computer, in the background and without a window (Windows, off by default)
- A command that saves and stops the office, wherever it runs

## 0.2.0 (2026-12-23)

- Agents, names, conversation names and last activity come back after a restart

## 0.1.0 (2026-12-23)

First version.

- 3D office that shows Claude Code sessions and subagents, with six themes and a walk-in view
- Agent list, activity list and details, in English and Turkish
- "Waiting for you" for permissions, questions and plans
- Demo that runs entirely in the browser
- Hooks that pass on a short list of fields and nothing else
- Local service with a token, host and origin checks, and limits
- Guided setup, removal that leaves other settings alone, and simulated events
- Talking to a read-only copy of a session, off by default
