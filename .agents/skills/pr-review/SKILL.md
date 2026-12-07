---
name: pr-review
description: Teach and review any Terminology pull request from its intent, diff, tests, and observed behavior. Open the visual reviewer for a selected PR so the user can trace code, try live changes, and draft GitHub comments.
---

# Terminology PR review

Read the PR intent from the linked issue or the PR description. Read the diff
and relevant tests at the reviewed revision. Apply the [Pstack Teach workflow](https://github.com/cursor/plugins/blob/main/pstack/skills/teach/SKILL.md):
explain how the behavior runs and find why the change was made in the review
record. Mark inferred reasons and keep uncovered behaviors visible.

1. Open the selected PR with [the reviewer instructions](../../../reviewer/README.md).
   Use the built-in PR #12 walkthrough as an example of the format.
2. Name each changed behavior and the assertions that cover it. Call an
   assertion missing only after checking the tests at the reviewed commit.
   Start with one user action and follow its data across the affected components.
3. To build a storyboard for a new PR, capture the app in an isolated run.
   Use the [walkthrough format](../../../reviewer/README.md#attach-a-walkthrough)
   to pair each screenshot with the relevant source line and test assertion.
   Keep source explanations and observed results distinct. When a step shares
   an earlier screen, describe what changed in the code or data. If evidence
   is missing, leave the screenshot or test link out and report the gap.
4. For a challenged claim, reproduce it as in
   [Pstack Interrogate](https://github.com/cursor/plugins/blob/main/pstack/skills/interrogate/SKILL.md)
   and present the evidence. Keep experiments in the review worktree. Use
   the reviewed diff for inline anchors. Let the user preview and explicitly
   send GitHub comments.
