---
name: pr-review
description: Teach and review any Terminology pull request from its intent, diff, tests, and observed behavior. Open the visual reviewer for a selected PR so the user can trace code, try live changes, and draft GitHub comments.
---

# Terminology PR review

Read the PR intent from the linked issue or the PR description. Read the diff
and relevant tests at the reviewed revision. Apply the [Pstack Teach workflow](https://github.com/cursor/plugins/blob/main/pstack/skills/teach/SKILL.md):
explain how the behavior runs and find why the change was made in the review
record. Mark inferred reasons and keep uncovered behaviors visible.

1. Open the selected PR in the browser with [the reviewer instructions](../../../reviewer/README.md).
   Use the built-in PR #12 walkthrough as an example of the format.
2. Name each changed behavior and the assertions that cover it. Call an
   assertion missing only after checking the tests at the reviewed commit.
   Start with one user action and follow its data across the affected components.
3. Build the [architecture manifest](../../../reviewer/architecture.md) at the PR
   head. Group the behaviors into **Main behavior** and **Edge cases**, using
   actual test assertions. Put context, query, and action steps inside the
   client. Describe network and database failures with failed components,
   broken links, and recovery steps. Use **Play flow** for the full sequence,
   **Play step** for one step, and **Pause / Resume** to inspect a handoff.
   Use **Left Arrow** for **Back** and **Right Arrow** for **Next** on the
   architecture timeline. The dropdown and code editor keep their own keys.
   Do not describe the simulation as an executed test or live trace.
   To add recorded evidence, capture the app in an isolated run.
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
5. When authorized to update the PR description, embed feature media as
   described below.

## Embed feature media in the PR description

- Use screenshots or short recordings of the actual feature at the reviewed
  commit. Reuse walkthrough captures that show what the user sees. Select the
  steps that explain the change, and give each image alt text and a short caption.
  Use only fixture data or other data approved for the PR audience.
- Upload local captures through an authorized GitHub attachment tool or the PR
  description editor. If a capture already has a stable URL that the PR audience
  can access, use it directly. Embed screenshots as Markdown images and use
  GitHub's inline player for supported videos. Use a screenshot if a video only
  renders as a link.
- Keep the rest of the description. Save the update, then reopen the PR and check
  that the images load or the video plays in the description. If there is no
  suitable capture or GitHub cannot host or render it with the available access,
  report what is missing and provide an available link as a fallback. An archive
  or local file link does not count as embedded media.
