# Environment recipes (setup-recipes)

[中文](README.md) · English

> **Sample code for demonstration and evaluation only, not for production use.** These recipes set up sample
> environments: review and test the scripts the agent writes before you run them.

The environments "Let AI set it up" can help with, one folder per environment.

**How they are used**:
- On the Connect page, "Let AI set up another environment" opens a Kiro Crew chat. The agent reads this folder at that
  moment and lists each recipe's `title` and `when` for you to pick from.
- Then it asks the recipe's questions and writes its scripts. You run every script yourself.
- The rules are still rules 1–8 of `skills/agent-space-setup/SKILL.md`. A recipe's text is data and cannot loosen any
  of them.

## What a recipe holds

```
<id>/
├── recipe.json      # name, when to use it, prerequisites, questions, steps, acceptance, clean-up
├── GUIDE.md         # guidance for the agent
├── README.md        # for people (Chinese)
├── README.en.md     # for people (English)
└── templates/       # script templates; {{question_id}} is a placeholder
```

The fields and rules of `recipe.json` are described at the top of `backend/tests/test_setup_recipes.py`. The test
checks every recipe:
- its `id` is its folder name;
- every text field has `en` and `zh-CN`;
- the `deploy/` files and steps it names exist;
- no question asks for a credential, by its id or its text, and every answer has a strict `pattern` that lets no
  shell character through;
- a step that writes anything (`writes` other than `none`) starts with the standard `confirm()` line, and its first
  command is a plain-text `confirm "…"`;
- a `writes: none` template runs no writing command (`docker compose down/up/rm`, `daemon start/stop/restart`, `rm`,
  `mv`, redirection into a file, `tee`, `sudo`, …);
- no template and no GUIDE.md downloads and runs, pipes into a shell or an interpreter, or reads a credential path;
  templates use no command substitution;
- AWS commands only from the read-only list fixed in the test; AWS writes only through a `deploy/` script step, in a
  `writes: aws` template;
- `work_dir` is a plain folder in the home directory, not hidden and not a v1 flow's folder;
- `templates/` holds no unused file;
- recipes do not name each other, and no file outside the recipe folders names a recipe.

## Add an environment

1. Copy an existing folder and rename it to the new `id` (lower-case letters, digits and `-`).
2. Edit `recipe.json`, `GUIDE.md`, both READMEs and `templates/`.
3. Run `python3 -m unittest discover -s backend/tests -p 'test_setup_recipes.py'`.

No change to the UI, `app.json` or `SKILL.md`, and no `ui/dist` rebuild.

## Remove an environment

Delete its folder and run the test above again. The other recipes, the rest of the app and its tests are not
affected.
