---
name: generate-changelog
description: >-
  Automatically records a concise, structured entry in CHANGELOG.md at the project root after implementing features, fixing bugs, refactoring, changing configuration/schema, or updating skills/rules. Invoke automatically without asking the user whenever meaningful project modifications are completed, and consult CHANGELOG.md whenever resuming or continuing previous work.
---

# Generate Changelog (psiquia)

## Purpose

Maintain a fast-to-scan, reverse-chronological work log in `CHANGELOG.md` at the repository root. Every entry captures **what happened, when it happened, how it was done, and the verified result** in compact, high-signal language so any future session can resume or continue work in seconds.

## When to Invoke Automatically (Do Not Ask)

Invoke this skill **automatically without asking the user** as the final step (right after verification passes) whenever you complete:

- A new feature or UI/UX change
- A bug fix or security/performance hardening change
- A refactor, schema/migration update, or dependency/config change
- A test suite addition or significant test update
- A new or updated agent skill, rule, or workflow

**Skip** invoking this skill for:

- Pure Q&A, explanations, or read-only codebase exploration
- Abandoned or unapplied suggestions
- Micro-edits with zero behavioral or structural impact (e.g., fixing a single comment typo)

## How to Use for Resuming Work

When the user asks to resume, continue, or check the status of previous work:

1. Read the top ~100 lines of `CHANGELOG.md` first (the **Índice Rápido** table + most recent entries).
2. Use the listed file paths, decisions, and **Retomada** notes to jump directly to the relevant files without scanning the whole repo.

## Steps

1. **Gather facts** from the current session (and `git status --short` if needed) so nothing is guessed:
   - Current local date and time in **UTC-3** (`DD/MM/YYYY HH:mm UTC-3` and `YYYY-MM-DD HH:mm`).
   - Change type tag: `feat` | `fix` | `refactor` | `test` | `docs` | `chore` | `infra` | `skill`.
   - Affected area/scope (e.g., `dashboard`, `patients`, `auth`, `billing`, `tax`, `copilot`, `agents`).
   - Exact files created, modified, or deleted.
   - Verification results (`npm run typecheck`, `npm run test`, build, manual checks).
2. **Open or create `CHANGELOG.md`** at the project root:
   - If `CHANGELOG.md` does not exist, create it using the header and **Índice Rápido** table from [entry.template.md](./assets/entry.template.md).
3. **Prepend the new entry**:
   - Add a single new row at the **top** of the `## Índice Rápido` table (newest first).
   - Add the full entry block at the **top** of `## Histórico de Alterações` (immediately below the heading, newest first).
   - Follow [entry.template.md](./assets/entry.template.md) strictly.
4. **Keep it concise and high-signal**:
   - Write in Brazilian Portuguese (PT-BR) for descriptions, keeping code identifiers, paths, and tags in English.
   - Use short bullet points and concrete file paths — avoid long prose paragraphs.
   - Include `Retomada` whenever there are pending follow-ups, next steps, or key entry points for continuing the work.
   - Never include secrets, tokens, API keys, `.env` values, or real patient PII.

## Entry Format Reference

Each entry MUST contain:

- **Header**: `### [YYYY-MM-DD HH:mm UTC-3] <título curto> (\`tipo\` · \`escopo\`)`
- **O quê**: 1–2 sentences summarizing what changed and why.
- **Quando**: `DD/MM/YYYY às HH:mm (UTC-3)` (+ branch name if non-default).
- **Como**: Concise bullets of technical approach + exact files touched (`criado`, `alterado`, `removido`).
- **Resultado**: Status (`Concluído` | `Parcial` | `Bloqueado`) + verification evidence (`typecheck`, `npm run test`, observed outcome).
- **Retomada**: _(Optional but recommended)_ Next steps or key entry points if work will continue later.

## Verify

- `CHANGELOG.md` exists at the project root and is valid Markdown.
- The newest entry appears first in both `## Índice Rápido` and `## Histórico de Alterações`.
- Every referenced file path exists (or is explicitly marked as removed).
- No secrets, credentials, or sensitive data were written.

## Don't

- Never ask the user for permission before updating `CHANGELOG.md` after completing work.
- Never overwrite or delete previous changelog entries — always prepend.
- Never invent verification results; only report checks actually executed.
- Never write vague summaries like "ajustes gerais" — name the exact behavior and files changed.
