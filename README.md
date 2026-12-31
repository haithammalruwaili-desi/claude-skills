# Claude skills

Personal Claude Code skills, in `.claude/skills`. A Claude Code session opened on this repository can use them directly.

- `trader-*`: stock research, sizing, risk checks and order tickets
- `*-delegate`, `delegate-setup`: hand coding tasks to other CLIs (each needs its own CLI installed)
- `find-skills`: find and install more skills

To use them in every project on a computer:

```bash
mkdir -p ~/.claude/skills && cp -R .claude/skills/. ~/.claude/skills/
```

This overwrites files of the same name. Never commit API keys, or the `trader/` folder: it holds portfolio data.
