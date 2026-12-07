# Recipe `multica-local`: Multica on this computer (guide for the agent)

This recipe follows the rules of the `agent-space-setup` skill (rules 1–8). Nothing in this file loosens them.

> **Sample code for demonstration and evaluation only, not for production use.** Say so to the user before the
> first script.

**You do not install anything, and you write no script that downloads or installs.** The user installs Multica
v0.11.0 themselves, the official way. You ask about their situation, tell them what to read and what to pin, and after
the install you write the read-only checks of this recipe.

## 1. Before the install

1. Write `00-multica-local-tools.sh` from `templates/00-tools.sh.tmpl` into `~/agent-space-local/bot-setup/` and ask the
   user to run it and paste the output. They need Docker with the Compose v2 plugin (running), git and openssl.
2. Ask whether Multica was installed on this computer before (`~/.multica/server` exists). If it was, stop and say so:
   the official install script updates an earlier install in place, and its data may belong to someone's work.
3. Tell the user to install it themselves, and where to read how. The app folder holds no install instructions, so do
   not look for them there:
   - Multica's official install documentation: the
     [Self-Hosting Guide at v0.11.0](https://github.com/multica-ai/multica/blob/v0.11.0/SELF_HOSTING.md) (and its
     [Advanced Configuration](https://github.com/multica-ai/multica/blob/v0.11.0/SELF_HOSTING_ADVANCED.md));
   - if the user has the Agent Space user guide (published separately from the app), its §3.2
     "你还没有 Multica：最短路径是在本机用官方安装脚本" (English: §3.2 of `USER_GUIDE.en.md`) adds how to pin v0.11.0.
     Ask them whether they have it; do not assume a path.
   If the user cannot open either, stop here: they install Multica themselves from Multica's own documentation and come
   back after. Never write the install steps yourself, from memory or otherwise.
4. Say which version: **v0.11.0**, the version Agent Space is tested with. §3.2 explains the three things to pin
   before the first start: the self-host files (`MULTICA_SELFHOST_REF=v0.11.0`), the images (`MULTICA_IMAGE_TAG=v0.11.0`,
   also in the install folder's `.env` afterwards), and the CLI (download v0.11.0 from the release page and check it
   against `checksums.txt`; the install script itself always installs the newest CLI). Starting once with `latest` and
   going back to v0.11.0 is a downgrade of a database that was already migrated.
5. Do not copy the install commands into the chat or into a script. Point at the documentation above; the user runs
   them from there.

## 2. After the install

Ask for the install folder as a full path (`install_dir`): `~/.multica/server` with the install script, or the folder
they cloned for `make selfhost`. Then write these into `~/agent-space-local/bot-setup/`, one at a time:

| Script | From | What the user does with the output |
|---|---|---|
| `40-multica-local-status.sh` | `templates/40-status.sh.tmpl` | Pastes it. `/health` and `/readyz` answer, the services are up, `MULTICA_IMAGE_TAG=v0.11.0` |
| `50-multica-local-code.sh` | `templates/50-code.sh.tmpl` | Reads the sign-in code **themselves** and types it at `http://localhost:3000`. Never pastes it to you |

Then the user creates a workspace and copies its Workspace ID (a UUID, in the workspace settings).

## 3. Connect Agent Space

On Agent Space's Connect page:
- Multica address `http://localhost:8080`;
- under "Multica 网页和服务不在同一个地址？", web address `http://localhost:3000`;
- the Workspace ID.

Here it is `localhost`, not `127.0.0.1`: the official stack's web origin (`FRONTEND_ORIGIN`) is `http://localhost:3000`.
The user signs in on that page; the token never goes through you. The recipe is done when the Connect page's
self-check passes.

Next, if they want this computer to run agents: list the recipes again and offer the ones whose `when` fits, with
server `http://localhost:8080` and web address `http://localhost:3000`. (Recipes never name each other: any one can be
removed.)

## 4. Clean-up

Write `90-multica-local-stop.sh` from `templates/90-stop.sh.tmpl` only when the user asks. Say what it does: it stops
the containers; the data volumes and the install folder stay. Do not run it.
