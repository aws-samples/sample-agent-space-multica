# Recipe `device-runtime`: this computer as a runtime

[中文](README.md) · English

> **Sample code for demonstration and evaluation only, not for production use.** Review and test the scripts the
> agent writes before you run them.

> **Before you start**: this recipe turns your own computer into a Multica runtime. Agents assigned to it act on
> issue text with your local rights on this computer. So connect it only to a workspace you control, and keep the
> runtime's `shared_with` empty (do not share it with anyone in Multica).

- **What it does**: signs this computer's Multica CLI (v0.11.0) in to your Multica, then starts a daemon named
  `device-<name>`, so agents can run here. The scripts only run the CLI you installed; nothing is downloaded.
- **You need**:
  - the CLI v0.11.0, installed by you as in §3.2 of the user guide: downloaded from the release page and checked
    against `checksums.txt`;
  - Multica's API address reachable from this computer;
  - a Multica sign-in in this computer's browser.
- **Only this computer**: a teammate's computer is not part of this recipe.
- **Time**: about 10 minutes once the CLI is installed.
- **Steps that ask for `yes`**:
  - `setup`: configures the CLI, signs in in the browser and starts a daemon. It registers this computer in Multica;
  - `daemon`: restarts the daemon with the device name.
- **Done when**:
  1. the status script shows the daemon running;
  2. Agent Space's Agents page shows `device-<name>` online;
  3. after you create an agent on it in Multica, a small step handed to it comes back once.
- **Clean-up**: stops the daemon, only after you type `yes`. The runtime stays in Multica and shows offline.
- **Status**: pilot; not yet run end to end.
