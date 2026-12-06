---
name: pr-review
description: Teach and review a Terminology pull request from its intended behavior, source, and evidence. Open the live reviewer for partial term search and let the user inspect the code, try edits, and draft GitHub comments.
---

# Terminology PR review

Read the PR intent from the linked issue or the PR description. Read the diff
and relevant tests at the reviewed revision. Apply the [Pstack Teach workflow](https://github.com/cursor/plugins/blob/main/pstack/skills/teach/SKILL.md):
explain how the behavior runs and find why the change was made in the review
record. Mark inferred reasons and keep uncovered behaviors visible.

For the live partial search walkthrough, use [the reviewer instructions](../../../reviewer/README.md).
Start with one user action and follow its data through the affected components.
Use the captured browser or HTTP result for observed behavior. State when
source inspection is the basis for an explanation. For a challenged claim,
reproduce it as in [Pstack Interrogate](https://github.com/cursor/plugins/blob/main/pstack/skills/interrogate/SKILL.md)
and present the evidence.

Save experiments in the review worktree. Use the reviewed diff for inline
anchors. Let the user preview and explicitly send GitHub comments.
