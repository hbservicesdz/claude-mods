# claude-mods

Two Claude Code mods.

## handoff

Hand work from one Claude Code session to another on the same computer.

- `/handoff` writes a short summary of what you are doing, the next steps and the files involved, and saves it. Add a note to steer it: `/handoff focus on the login part`.
- The **Handoff** pane, in every session, shows the latest handoff. **Load** puts it in the prompt box, ready to send. The 5 newest handoffs are kept, newest first.
- `/handoffs` reopens the pane.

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
