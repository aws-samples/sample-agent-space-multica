# Recipe `multica-local`: Multica on this computer (official install, v0.11.0)

[中文](README.md) · English

> **Sample code for demonstration and evaluation only, not for production use.** Review and test the scripts the
> agent writes before you run them.

- **What it does**: you install Multica v0.11.0 on this computer yourself, the official way with Docker, following
  §3.2 of the Agent Space user guide. The agent asks about your situation and tells you what to read and which version
  to pin. After the install it writes read-only checks and tells you what to enter on the Connect page.
- **What it does not do**: the agent installs nothing, and writes no script that downloads or installs.
- **For**: trying it on your own, on this computer, without AWS. Cloud runtimes and teammates cannot reach it.
- **Time**: about 20–30 minutes.
- **Done when**:
  1. `/health` and `/readyz` answer in the check script;
  2. you signed in at `http://localhost:3000` and created a workspace;
  3. Agent Space's Connect page passes its self-check with `http://localhost:8080` and web address
     `http://localhost:3000`.
- **Clean-up**: when you want it gone, the agent writes a script that stops the containers (`docker compose down`).
  It runs only after you type `yes`. The data volumes and the install folder stay.
- **Status**: pilot; not yet run end to end.
