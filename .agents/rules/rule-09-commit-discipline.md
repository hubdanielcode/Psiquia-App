# Rule 09 - Commit Discipline

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that writes, suggests, amends, or reviews a commit message, stages or commits changes, opens or describes a pull request, rebases or rewrites history, or prepares a release, even when the task does not explicitly mention commits.

Names used in this rule and in the examples (`billing`, `appointments`, `chore(release)`) are illustrative. When the project already has an equivalent (the `git-commit` workflow in `.agents/workflows/git-commit.md`, the `pre-commit-check` skill and its script), use the existing implementation. Never create a second commit convention, and never rename existing code just to match these examples.

This rule establishes how the history of the project is written:

- Conventional Commits 1.0.0 as the only message format.
- One logical change per commit.
- Staged changes inspected with `git status` and `git diff --staged` before any message is written or any commit is made.
- Verification before every commit, and again on the resulting commit.
- The user's confirmation before every commit, and again before every push.
- No force push in any form, unless the user explicitly asks for it.

A readable history is a requirement of the project, not a preference. If a task conflicts with this rule, fix the commit instead of bypassing the restriction.

## What This Rule Protects

Git history is the permanent record of the project. Anything written to it stays there, can be read by every collaborator and every automated tool, and is expensive to remove. This rule protects the project against four problems:

- **Unreadable history:** messages such as `update`, `fix stuff`, or a single commit that mixes a feature, a refactor, and a dependency bump make debugging, `git bisect`, code review, and changelog generation guesswork.
- **Secrets and useral data in history:** a secret that was committed once is compromised even in a deleted branch (Rule 03, Restriction 1), and a patient's name or CPF in a message or in a staged file is a privacy leak that no later commit undoes.
- **Unverified commits:** a commit that does not compile or fails `npm run test` breaks the history for every later `bisect` and for every release built from it.
- **Unsafe history operations:** a commit, an amend, a rebase, or a force push made without the user's knowledge can destroy work or rewrite shared history.

### Commit Map

| Stage               | Where it happens                                       | Required behavior                                                                                                         |
| ------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Before staging      | Working tree                                           | No `.env*` file, no secret, no useral data staged (Restriction 8).                                                        |
| Inspecting          | `git status`, `git diff --staged`                      | The exact files and changes that are staged are confirmed before any message is written (Restriction 10).                 |
| Before committing   | `pre-commit-check` skill                               | Secret check, typecheck, and `npm run test` pass (Restriction 9).                                                             |
| Writing the message | `git-commit` workflow                                  | Conventional Commits format, allowed type, subject of at most 72 characters (Restrictions 1 to 6).                        |
| Committing          | Terminal                                               | One logical change, and only after the user confirms the message (Restrictions 7 and 10).                                 |
| After committing    | `git show --stat HEAD`, `git status`                   | The commit contains only what was intended, and the checks pass on the resulting commit (Restriction 9).                  |
| Pushing             | `git push`                                             | Only after the user confirms the remote and the branch (Restriction 10).                                                  |
| Rewriting history   | `git rebase`, `git commit --amend`, `git push --force` | Never on shared commits without an explicit warning and a backup branch, and no force push unless asked (Restriction 10). |
| Releasing           | Version bump, tag, changelog                           | Built from the commit types, with the user's confirmation (Restriction 11).                                               |

## Relationship With Other Rules

This rule complements Rules 01 to 08 and does not restate them:

- Rule 03, Restriction 1, requires a secret scan before every commit and treats a committed secret as compromised. Restriction 10 of Rule 03 forbids real secrets and useral data in commit messages and pull request descriptions. Restrictions 8 and 9 below apply both to the commit.
- Rule 08 requires `npm run typecheck` and `npm run test` to pass before a task is declared done, and requires a test to fail before the implementation exists. This rule decides how that work is recorded, and never asks for a commit to hide a failing test.
- Rule 08, Restriction 10, forbids deleting, skipping, or loosening a test to get green. A commit message never describes such a change as a fix.
- Rule 05 decides where code lives. A commit that moves logic between layers is a `refactor` and never changes behavior.
- Rule 01, Restriction 7, requires `src/prisma/rls-lockdown.sql` and the data model in `GEMINI.md` to change in the same task as `src/prisma/schema.prisma`. They also belong in the same commit, so the history never contains a schema without its lockdown.

When two rules seem to conflict, the stricter requirement wins.

## Non-Negotiable Restrictions

### 1. Every Commit Follows Conventional Commits

- Every commit message uses this format, with one blank line between the subject and the body and one between the body and the footer:

```
<type>(<scope>): <description>

[body]

[footer]
```

- The body and the footer are optional. The type and the description are mandatory.
- A message that does not match the format is rewritten before the commit exists. Never commit with a message that is meant to be fixed later.
- Merge commits created by Git (`Merge branch ...`) are the only accepted exception, and a conflict resolution that needs explanation says so in the body (see the `git-conflict` workflow).

**Correct example:**

```
fix(appointments): reject slots outside working hours

The conflict check accepted a start time at 20:00 because the end
boundary was compared with <= instead of <.
```

**Incorrect example:**

```
Fixed bug
```

### 2. Only the Allowed Types

| Type       | Use when                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------- |
| `feat`     | A new capability for the user using the product.                                         |
| `fix`      | A bug fix that changes behavior from wrong to correct.                                   |
| `docs`     | Documentation only: README, rules, skills, workflows, comments.                          |
| `style`    | Formatting only: whitespace, indentation, ordering. The logic is byte-for-byte the same. |
| `refactor` | A code change that neither fixes a bug nor adds a feature, with no change in behavior.   |
| `test`     | Adding or correcting tests, with no change to production code.                           |
| `chore`    | Maintenance: configuration, dependencies, tooling, versioning.                           |

- No other type is allowed. `perf` and `ci` appear in `.agents/workflows/git-commit.md` and are not part of this rule (see Legacy Patterns). Adding a type is a decision of the project owner.
- Choose the type by what the diff does, not by how large it is. A change that fixes a bug and adds a test is a `fix`, and its test travels in the same commit (Restriction 7).
- A change that alters behavior is never a `refactor`, `style`, or `chore`. Hiding a behavior change under one of them breaks changelogs and bisects.

### 3. The Scope Names the Area, in Lowercase

- The scope is a single lowercase noun in parentheses that names the area the commit touches: a domain (`appointments`, `patients`, `billing`, `booking`, `schedule`, `assistant`, `fiscal`, `integrations`, `auth`), a layer (`api`, `ui`), or a tooling area (`deps`, `config`, `rules`, `prisma`).
- The scope is optional only when the commit genuinely spans the whole project. When one area is clearly the main subject, use it.
- Reuse the scopes already present in `git log --oneline` before inventing a new one. Never use a file name, a ticket number, or a user's name as a scope.
- A commit that needs two scopes is usually two commits (Restriction 7).

### 4. The Subject Line Is Short, Lowercase, Imperative, and Final

- Maximum of **72 characters** on the first line, counting the type, the scope, and the description.
- The description starts with a lowercase letter. Code identifiers, file names, environment variable names, and acronyms keep their own case (`fix(billing): handle PAST_DUE in isProSubscription`).
- No period at the end.
- Imperative mood: `add`, `fix`, `remove`, never `added`, `fixes`, or `adding`. The subject completes the sentence "If applied, this commit will ...".
- Specific and concise. It says what changed, not that something changed (`update`, `fix stuff`, `wip`, `changes` are never acceptable).
- If the subject needs the word "and", the commit is probably two commits (Restriction 7).

**Correct example:**

```
feat(booking): add public self-booking slot picker
```

**Incorrect example:**

```
Feat(Booking): Added the new slot picker and fixed the calendar bug.
```

### 5. The Body Explains What and Why, Never How

- Add a body whenever the reason for the change is not obvious from the subject: a bug fix (what was wrong and what the effect was), a behavior change, a decision between alternatives, or a trade-off.
- The body states **what** changed and **why** it was needed. The diff already shows **how**, so the body never narrates the code line by line.
- Wrap lines at 72 characters.
- A body never contains secrets, tokens, reset links, patient names, CPF, phone numbers, e-mail addresses, or clinical content (Restriction 8).
- A `refactor` or a `fix` that touches a business rule says which rule, so the reader can find it in Rule 05 terms (pure module or service).

**Correct example:**

```
refactor(appointments): move conflict check to a pure module

The conflict rule was repeated in the action and in the public booking,
and only one copy had the working-hours boundary right. One tested
function now owns it.
```

**Incorrect example:**

```
refactor(appointments): move conflict check to a pure module

I created a new file, copied the for loop, changed the if to use <,
renamed two variables and then imported it in the action.
```

### 6. Footers and Breaking Changes Are Explicit

- A breaking change is marked with `!` after the type or scope and with a `BREAKING CHANGE:` footer that says what breaks and what to do about it. A breaking change in this project is a change to a public route contract, an exported data format, a stored value, or an environment variable that existing deployments must adapt to.
- Reference issues in the footer when they exist (`Closes #123`, `Refs #45`).
- Never use a footer for a secret, a useral identifier, or a credential.

**Correct example:**

```
feat(export)!: change the column order of the csv account export

BREAKING CHANGE: /api/export/account?format=csv returns the new column
order. Anything that parses the file by position must be updated.
```

### 7. One Commit, One Logical Change

- A commit contains one change that can be described by one subject, can be reverted alone, and leaves the project compiling with the tests passing.
- A feature, a refactor, a dependency bump, and a formatting pass are four commits, never one.
- A change and the tests that protect it travel together (a `fix` carries its regression test), unless the tests are added alone as a `test` commit. A commit that changes production behavior and removes or weakens the test that guarded it is rejected (Rule 08, Restriction 10).
- A schema change and its `src/prisma/rls-lockdown.sql` and `GEMINI.md` updates travel together (Rule 01, Restriction 7).
- Never commit generated files, build output, `tsconfig.tsbuildinfo`, or `src/prisma/generated/prisma`. Generated files stay in `.gitignore`.

### 8. No Secrets or Useral Data in the Message or in the Staged Files

- Never put a secret, a token, an API key, a reset link, a CPF, a phone number, an e-mail address, a patient name, or clinical content in a commit message, a pull request title or description, a branch name, or a tag. Use obviously fake values when an example is needed (Rule 03, Restriction 10).
- Never stage a real `.env*` file. Only `.env.example`, with placeholders, may be staged (Rule 03, Restriction 1).
- Never stage a file that contains a string with a known key prefix (`sk_live_`, `sk_test_`, `whsec_`, `AIza`, `re_`, `EAA`), a private key, or a database URL with credentials.
- A secret that was staged, committed, or pushed, even once and even if the commit was amended, is compromised. Report it, rotate it first, and clean the history afterwards (Rule 03, Restriction 1).
- The development agent never reads, prints, or pastes `.env*` content while preparing a commit.

### 9. Verify Before and After Committing

- Run the `pre-commit-check` skill before every commit, every pull request, and before declaring a feature or bug fix done. It checks staged `.env` files, the `SelectTrigger` rule, `npm run typecheck`, and `npm run test`.
- The commit happens only after every check passes (`ALL CHECKS PASSED`, exit code `0`). A commit made on a failing check, or on the assumption that the failure is "probably fine", is a violation.
- After every commit, verify the commit itself: run `git show --stat HEAD` to confirm that it contains only the intended files, and `git status` to confirm that nothing was left unstaged or untracked by mistake.
- The checks run on the working tree, not only on the commit. When anything was left unstaged, run the checks again, because a passing result may depend on a change that is not in the commit.
- Never skip, disable, or edit a check to get a commit through. A check that is wrong is fixed in its own commit, with the owner's knowledge.
- Never use `--no-verify` or any other option that bypasses a hook or a check.
- When the checks cannot run in the current environment (for example, the PowerShell script on a system without PowerShell), say so, run the equivalent commands by hand (`npm run typecheck`, `npm run test`, and a review of `git diff --cached --name-only`), and report what remains unverified.

### 10. Commits and Pushes Need Confirmation, and History Is Not Rewritten Silently

- Before writing any message and before committing, run `git status` and `git diff --staged`. `git status` shows which files are staged, unstaged, or untracked, and `git diff --staged` shows the content that will actually enter the commit. Both are needed, and never one without the other.
- Only analyze staged changes. Never stage files on the user's behalf without saying which ones, and never commit when nothing is staged.
- Present the proposed message and wait for the user's confirmation before running `git commit`. The `pre-commit-check` skill never commits by itself.
- After the commit and its verification (Restriction 9), ask the user to confirm the push, naming the remote and the branch. Never push on the strength of the commit confirmation alone.
- Never force push in any form (`git push -f`, `--force`, `--force-with-lease`, or a `+` refspec) unless the user explicitly asks for it for that branch. Warn about what will be overwritten and create a backup branch first.
- Never run `git commit --amend`, `git rebase`, `git reset --hard`, or `git branch -D` without an explicit request.
- Never rewrite commits that were already pushed or shared without a clear warning. Create a backup branch before any rebase and run the checks again afterwards (see the `git-rebase` workflow).
- Never resolve a merge conflict without the user's confirmation (see the `git-conflict` workflow).

### 11. Releases Are Built From the History

- Release preparation follows the same restrictions as any commit. The version bump is its own commit, `chore(release): ...`, and it is never mixed with a feature or a fix.
- The version increases according to the commit types since the last release: a `BREAKING CHANGE` is a major version, a `feat` is a minor version, and a `fix` is a patch. Commits of other types do not change the version on their own.
- The changelog is generated from the commit history, grouped by type. Never hand-edit it to hide a `fix`, a breaking change, or a revert.
- Before a release, run the `pre-commit-check` skill, confirm that every commit since the last release follows this rule, and report the ones that do not.
- Creating a tag, pushing, or publishing requires the user's explicit confirmation.

### 12. Compatibility With Rules 01 to 08

- Writing a clean commit never justifies weakening authentication, validation, ownership, rate limiting, secret handling, or a test to make the diff smaller.
- A commit message never claims more than the diff does. A message that says `fix` for a change that was not verified, or `test` for a change that also touched production code, is inaccurate and rejected.
- Moving files, renaming, or squashing commits to look tidier never removes a protection that another rule requires.

## Existing Patterns to Follow

- The `git-commit` workflow (`.agents/workflows/git-commit.md`): analyze only staged changes, choose the type and the scope, write the message in imperative mood, present it, and confirm before committing.
- The `pre-commit-check` skill and its script (`.agents/skills/pre-commit-check/scripts/pre-commit-check.ps1`) as the deterministic gate: staged `.env` check, `SelectTrigger` check, typecheck, and `npm run test`.
- The `git-pr` workflow for pull request descriptions, with a title in the same `<type>: <description>` shape.
- The `git-rebase` and `git-conflict` workflows for any history rewrite or conflict, with a backup branch and the user's confirmation.
- `git log --oneline -10` to match the scopes and the style already in use.

## Legacy Patterns Not To Copy

Parts of the existing tooling predate this rule. When a task touches one of these, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new work, and never treat it as precedent.

- `.agents/workflows/git-commit.md` allows the types `perf` and `ci`, which this rule does not (Restriction 2). This rule prevails until the owner decides whether to add them.
- `GEMINI.md` lists a `commit-messages-writer` skill, and `.agents/skills/pre-commit-check/SKILL.md` hands off to a `write-commit-messages` skill. Neither exists in `.agents/skills`, and the two names differ. The `git-commit` workflow is the only procedure that exists today (Restrictions 1 and 10).
- `pre-commit-check.ps1` names its first step "Secret & .env check" but only blocks staged `.env*` files. It does not scan staged content for the known key prefixes that Rule 03, Restriction 1, requires (`sk_live_`, `sk_test_`, `whsec_`, `AIza`, `re_`, `EAA`), so Restriction 8 is not enforced by it yet.
- `.gitignore` excludes only `.env` and `.env.local`, while the check blocks every `.env.*` variant except `.env.example` (Rule 03, legacy list). A variant such as `.env.production` is not ignored and is caught only at staging time.
- `.agents/workflows/git-commit.md` stops at the commit. It has no `git status` step, no verification of the resulting commit, and no confirmation before the push (Restrictions 9 and 10).
- `pre-commit-check.ps1` is a PowerShell script, and there is no CI workflow and no Git hook (Rule 08, legacy list). Nothing forces the checks to run before a commit, and nothing validates the message format. Adding a hook, a CI workflow, or a commit linter is an architectural decision for the project owner, and it is never introduced as a side effect of another task.

## Mandatory Commit Discipline Audit

Before completing any task that writes, suggests, or reviews a commit message, stages or commits changes, describes a pull request, rewrites history, or prepares a release, audit the entire affected change. The audits of Rules 01 to 08 still apply.

### Required Verification Checklist

1. Identify every commit, staged file, and message the task creates, suggests, or reviews.
2. Verify that every message follows `<type>(<scope>): <description>`, with one blank line before the body and before the footer.
3. Verify that every type is one of `feat`, `fix`, `docs`, `style`, `refactor`, `test`, or `chore`, and that the type matches what the diff actually does.
4. Verify that every scope is a single lowercase noun that names the area, and that it matches the scopes already used in the history.
5. Verify that every subject is at most 72 characters, starts with a lowercase letter (except code identifiers and acronyms), is in imperative mood, and has no final period.
6. Verify that every body explains what and why and not how, is wrapped at 72 characters, and exists where the reason is not obvious.
7. Verify that every breaking change has `!` and a `BREAKING CHANGE:` footer, and that issue references are in the footer.
8. Verify that each commit is one logical change that can be reverted alone, and that no commit mixes a feature, a refactor, a dependency bump, or a formatting pass.
9. Verify that every fix carries its regression test, and that a schema change travels with `src/prisma/rls-lockdown.sql` and the `GEMINI.md` data model.
10. Verify that no message, pull request text, branch name, or tag contains a secret, a token, a reset link, a CPF, a phone number, an e-mail address, a patient name, or clinical content.
11. Verify that no `.env*` file other than `.env.example` is staged, that no staged file contains a known key prefix, and that no generated file or build output is staged.
12. Verify that the `pre-commit-check` skill ran and passed before the commit, that no check was skipped, and that `--no-verify` was not used. When the checks could not run, verify that the equivalent commands were run and that the gap was reported.
13. Verify that `git show --stat HEAD` and `git status` were reviewed after the commit, that the commit contains only the intended files, and that the checks were run again when anything was left unstaged (Restriction 9).
14. Verify that `git status` and `git diff --staged` were both run before the message was written and before the commit (Restriction 10).
15. Verify that the user confirmed the message before the commit, and that no amend, rebase, reset, tag, or branch deletion happened without an explicit request.
16. Verify that the user confirmed the push after the commit, with the remote and the branch named, and that no push happened on the commit confirmation alone.
17. Verify that no force push of any kind (`-f`, `--force`, `--force-with-lease`, or a `+` refspec) happened without an explicit request, and that any rewritten history had a backup branch and a warning.
18. Verify that a release bump is its own commit, that the version follows the commit types, and that the changelog was generated from the history.
19. Verify that every legacy pattern the task touched was fixed or reported, and that none was copied.
20. Verify that Rules 01 to 08 protections were not weakened, and that `npm run typecheck` and `npm run test` pass.

### Audit Reporting Requirements

- Report malformed messages, mixed commits, and staged files that should not be there, and fix them before the commit is created.
- If a requirement cannot be verified (for example, the PowerShell check on a system without PowerShell, or whether a past commit was already pushed), state what remains unverified and why.
- Never claim a commit is clean merely because the message looks right or the checks passed once.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not weaken a check, a test, or a restriction to get a commit through without first addressing the underlying defect.

## Final Commit Discipline Principle

The history is the only part of the project that nobody can refactor later. Every message that says `update`, every commit that mixes three changes, every secret that reached a staged file, and every check skipped to save a minute is a cost that the next user pays during a bisect, a review, a release, or an incident.

Write each commit as one change with one clear reason, verify it before it exists and again after, and ask before it is created and again before it is pushed. The people who read this history include a professional's future self, at the moment something has broken.

**Never sacrifice history for speed, convenience, or a commit that only looks finished.**
