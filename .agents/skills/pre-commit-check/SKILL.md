---
name: pre-commit-check
description: >-
  Runs psiquia's deterministic pre-commit verification: TypeScript typecheck, unit
  tests, shadcn SelectTrigger span check, and staged secret/env safety check. Use
  before committing, opening a PR, or finishing a feature/bugfix.
---

# Pre-Commit Check (psiquia)

## Steps

1. Run [pre-commit-check.ps1](./scripts/pre-commit-check.ps1) from the project root:
   ```powershell
   powershell -NoProfile -File .agents\skills\pre-commit-check\scripts\pre-commit-check.ps1
   ```
2. Read the output. If any check fails:
   - Fix the underlying code or unstage any `.env` file (`git reset HEAD .env`).
   - Re-run the script until it exits `0`.
3. Report the summary of checks to the user. If the user also wants to commit, hand off to the `write-commit-messages` skill.

## Verify

- `pre-commit-check.ps1` exits with code `0` and prints `ALL CHECKS PASSED`.

## Don't

- Never skip a failing check or tell the user it's "probably fine".
- Never commit automatically from this skill — committing belongs to `write-commit-messages` (and requires user confirmation).
- Never stage or print `.env`.
