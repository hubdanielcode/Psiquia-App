---
name: commit-messages-writer
description: >-
  Reads staged git changes and writes a Conventional Commit message, then commits after user confirmation. 

  Use when asked to commit, write a commit message,  summarize staged changes, or when a committing subagent is invoked.
---

# Commit Messages Writer

## Steps

1. Run git diff --staged to see what's waiting to be commited. If it's empty, give a feedback to the user saying that theres nothing staged and stop.
2. Choose the type of the commit accordingly: feat, fix, docs, refactor, test, chore.
3. Write the commit message as clear as possible, using conventional commits:
   <type>[optional scope]: <description>
   [optional body]
   [optional footer(s)]
4. Show the drafted message to the user and ask for confirmation before running git commit.
5. Once confirmed, run git commit with the approved message.

## Verify

- The first line starts with a valid type and is 72 characters or fewer.
- The commit was successfully applied and you recieved the new commit after using the git log -1 --oneline command.

## Don't

- Never commit without confirmation.
- Never use --no-verify, --amend, or git push --force.
- Never invent changes that are not in git diff --staged.
- If anything goes wrong, get back to the user and ask for permissions or instructions on what to do next.
