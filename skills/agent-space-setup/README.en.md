# agent-space-setup: let AI help you set it up

[中文](README.md) · English

> **Sample code for demonstration and evaluation only, not for production use.** What it sets up is a sample
> environment: use a non-production account, and review and test the scripts it writes before you run them.

This skill ships with Agent Space. A Kiro Crew agent that reads it helps you, by conversation, to build what Agent
Space needs in **your own AWS account**:
- a Multica control plane, in private or public mode;
- a runtime: an EC2 runner, or AgentCore (pilot).

**How to start**: click "Let AI set it up" in Agent Space (the "No Multica yet?" card on the Connect page, or "Prepare a
runtime" on the Agents page). It opens a new Kiro Crew chat with the message filled in, and you press Send yourself. You
can also just say "use the agent-space-setup skill to set up Multica (private)" in any chat.

**What the agent does**:
1. It asks about your situation.
2. It writes the parameter file and one script per step into `bot-setup/` under the wizard's work folder
   (`~/multica-control-plane` or `~/agent-space-deploy`), so you can switch to the step-by-step wizard at any point.
3. You run each script yourself and paste the output back.

**What it never does**:
- It never calls AWS or Multica, not even read-only.
- It never handles a PAT, code, password or key.
- It never answers the `yes` prompt that every writing step asks.
- It never runs clean-up itself: it writes the command for you.

Parameter names and steps come only from the app's `deploy/` folder. `backend/tests/test_setup_skill.py` checks that
`SKILL.md` matches the three templates' Parameters and `provision.sh`'s keys.
