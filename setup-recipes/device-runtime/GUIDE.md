# Recipe `device-runtime`: this computer as a runtime (guide for the agent)

This recipe follows the rules of the `agent-space-setup` skill (rules 1–8). Nothing in this file loosens them.

> **Sample code for demonstration and evaluation only, not for production use.** Say so to the user before the
> first script.

> **Before you start**, tell the user, in their language: this recipe turns their own computer into a Multica
> runtime, and agents assigned to it act on issue text with the user's local rights on this computer. So use it only
> with a workspace they control, and keep the runtime's `shared_with` empty (do not share it with anyone in Multica).

Only **this computer**: the computer the user is talking to you from. The scripts run the user's own Multica CLI;
none of them downloads anything.

## 1. Before you write anything

1. **The CLI.** Ask whether the Multica CLI v0.11.0 is on this computer, and its full path (`cli_path`). If it is not,
   tell the user to install it themselves the way the Agent Space user guide §3.2 describes: download
   `multica-cli-0.11.0-<system>-<arch>` from the [v0.11.0 release](https://github.com/multica-ai/multica/releases/tag/v0.11.0),
   check it against that release's `checksums.txt`, unpack it into a folder of its own, and use it by its full path.
   Do not write a download script. A newer CLI than the server is not something Agent Space was tested with.
2. **Which Multica.** Ask for the API address this computer reaches (`server_url`) and the web address (`app_url`):
   - an official install on this computer: `http://localhost:8080` and `http://localhost:3000`;
   - the AWS private mode: `http://127.0.0.1:8080` and `http://127.0.0.1:3000`, while both SSM port forwards are open
     (the daemon stops reaching Multica when they close);
   - the AWS public mode: `https://<DomainName>` for both.
   Check the answers against the patterns in `recipe.json`.
3. **The name.** Ask for a short name (`device_user`): lower-case letters, digits and `-`. The runtime is called
   `device-<name>`; Agent Space shows a `device-` runtime as a personal computer.
4. **Sign-in.** The user signs in in this computer's browser, during `10-device-runtime-setup.sh`. The token is kept by
   the CLI on this computer. Never ask for it, and never ask them to paste anything the browser or the CLI shows
   about it.

## 2. The scripts

Write them into `~/agent-space-device/bot-setup/`, one at a time, from `templates/`, and give the user the one line
to run each:

| Script | Writes | What it does |
|---|---|---|
| `00-device-runtime-check.sh` | none | The CLI version and `GET <server_url>/health`. The version must be 0.11.0 |
| `10-device-runtime-setup.sh` | remote (asks for `yes`) | `multica setup self-host --server-url … --app-url …`: configures the CLI, opens the browser to sign in, and starts a daemon. Multica v0.11.0 requires `--app-url` when the server is not on this computer. The script sets `MULTICA_DAEMON_DEVICE_NAME=device-<name>` on that line, so the daemon `setup` starts already has the right name |
| `20-device-runtime-daemon.sh` | local (asks for `yes`) | `daemon stop`, then `daemon start --device-name device-<name>`. Use it when the daemon runs under another name (for example after it was started without the name), not as a routine step |
| `30-device-runtime-status.sh` | none | `daemon status` |

`setup self-host` refuses to run inside a daemon-managed task: the user runs it in their own terminal. If it reports
that the daemon has active tasks, the user waits for them to finish and runs `20-device-runtime-daemon.sh` afterwards.

## 3. Done

- The status script shows the daemon running.
- On Agent Space's Agents page the runtime `device-<name>` shows online (the page refreshes by itself).
- If the Agents page also shows an offline runtime from this computer whose name does not start with `device-` (a
  daemon that once ran under the default name), the user can delete it in Multica. Whether Multica v0.11.0 keeps a
  separate runtime per device name has not been checked.
- The user creates an agent on it in Multica; Agent Space's "New agent" links there. A small step handed to it comes
  back once.
- If this computer runs a daemon, the Agent Space token is better kept in memory only (user guide §8.2).

## 4. Clean-up

Write `90-device-runtime-stop.sh` from `templates/90-stop.sh.tmpl` only when the user asks. It stops the daemon. The
runtime stays in Multica and shows offline, and the CLI's sign-in stays on this computer. Do not run it.
