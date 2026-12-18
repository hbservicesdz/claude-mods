# claude-mods

Two Claude Code mods.

## handoff

Hand work from one Claude Code session to another, cloud sessions and the phone app included.

- `/handoff` writes a short summary of what you are doing, the next steps and the files involved, and saves it. Add a note to steer it: `/handoff focus on the login part`.
- The **Handoff** pane, in every session, shows the latest handoff. **Load** puts it in the prompt box, ready to send. The 5 newest handoffs are kept, newest first.
- `/handoffs` reopens the pane.
- Handoffs are kept in the database of a private claude.ai artifact (the **Handoffs** page), reached through the `claude-artifacts` connector, so every session on your account sees them. The page lists them too, with a Copy button. Where that connector cannot be reached, a handoff is kept in the session alone and `/handoff` says so.
- The artifact's id is `SLUG` in `plugins/handoff/hooks/register.tsx`: someone else who installs this mod needs their own Handoffs page and their own id there.

## quick

`/quick <question>` sends a one-off question to the smallest model (`haiku`) and prints the answer in the transcript without starting a normal turn. The answer ends with the model that answered and the tokens it used. The main model never sees the question or the answer.

## Install

At the prompt of a terminal session:

```
/plugin install handoff --marketplace hbservicesdz/claude-mods
/plugin install quick --marketplace hbservicesdz/claude-mods
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install handoff --marketplace hbservicesdz/claude-mods
claude plugin install quick --marketplace hbservicesdz/claude-mods
```

## Also useful: find-skills

Not part of this repository. To let Claude search for and install agent skills for you:

```
npx skills add https://github.com/vercel-labs/skills --skill find-skills --agent claude-code -g
```
