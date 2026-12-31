# Claude skills

Personal Claude Code skills, in `.claude/skills`. A Claude Code session opened on this repository can use them directly.

- `trader-*`: stock research, sizing, risk checks and order tickets
- `*-delegate`, `delegate-setup`: hand coding tasks to other CLIs (each needs its own CLI installed)
- `market-researcher`, `whale-hunter`, `demo-builder`, `pricing`, `offer-builder`, `objection-handler`, `follow-up`, `pre-sale`, `requirements`, `launch-planner`, `case-study`: find a problem, sell the product to businesses, and launch it
- `replica-*`: plan, build, rebrand and ship your own version of an app
- `notebooklm-research`: research with Google NotebookLM (needs the `notebooklm-skill` Python package and a signed-in Google account)
- `omniroute`: use a running OmniRoute AI gateway (needs `OMNIROUTE_URL` and `OMNIROUTE_KEY`; copied from `funcodingdev/omniroute`)
- `find-skills`: find and install more skills

To use them in every project on a computer:

```bash
mkdir -p ~/.claude/skills && cp -R .claude/skills/. ~/.claude/skills/
```

This overwrites files of the same name. Never commit API keys, or the `trader/` folder: it holds portfolio data.
