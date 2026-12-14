---
name: feature-playbook
description: Design and build a Terminology feature through a prototype, user-led architecture, tests, implementation, validation, and a PR walkthrough.
---

# Terminology feature playbook

The lead Codex session coordinates the worktree and handoffs. The user owns
the workflow and architecture choices. Read each stage skill as its work
starts. Keep one [feature record](references/feature-record.md) outside the
tracked product diff, or use the user's existing task record.
Record the result before moving to the next stage. Use separate agents only
when the session authorizes delegation. The same lead can run every stage.

## Prepare

Identify the user's outcome and the current behavior. Locate the entry point
and relevant tests. Record the actual base commit. For a new PR from main,
use the current remote main in an isolated checkout. Preserve existing work.
A request for only a sketch uses [Feature Prototype](../feature-prototype/SKILL.md)
on its own.

## Prototype and architecture loop

Run **Feature Prototype → Architect → Feature Prototype** before test-first
work. The user can give feedback, change direction, or pause during any
step. State the current step. When the user interjects, acknowledge the
direction, update the feature record, and use it for the next action.

1. **Feature Prototype.** Use [Feature Prototype](../feature-prototype/SKILL.md)
   to establish the exact workflow or endpoint and show a sketch. Let the
   user revise the behavior or direct the session to continue to Architect.
2. **Architect.** Use [Architect](../architect/SKILL.md) to draw the user's design,
   explore trade-offs, and offer alternatives. The user can revise their
   design during this step. Record their choice and hand it back to Feature
   Prototype.
3. **Feature Prototype again.** Show the chosen design in a second prototype
   pass. Show the agreed flow and the results or edge cases that matter to the
   choice. Let the user review or revise it before TDD, including when the
   chosen design keeps the original flow.

Within a step, act on feedback that fits its scope. If second-pass feedback
changes an architecture decision, return to Architect with that decision and
then run Feature Prototype again. For a change to the sketch alone, revise
the prototype in place. Carry forward confirmed decisions. Wait at each
handoff for the user's direction, using any instruction they already gave to
continue. Record the user's approval of the second pass before moving to TDD.
A request limited to this loop ends at its prototype review.

## Continue to delivery

| Stage | Instructions | Handoff |
| --- | --- | --- |
| Test first | [TDD](../tdd/SKILL.md) | Test the approved behavior and consequences of the chosen architecture. Give the Implementer the case IDs, assertion locations, and failure output from the target base with the new tests applied. |
| Implement | [Implementer](../implementer/SKILL.md) | Give Validation the implementation head, diff, passing results, and behavior-to-assertion map. |
| Validate | [Validation](../validation/SKILL.md) | Report checked behavior, findings, remaining gaps, and exact tested head. Return defects to Implementer. Send test gaps through TDD and rerun affected checks. |

If implementation exposes a material new trade-off, return to Architect and
review the affected behavior in Feature Prototype. Keep prototype code and
fixtures separate from implementation commits.

## Open and walk through the PR

When the user asks for a PR, open it against the agreed base and verify its
base and head on GitHub. Include the criteria, evidence, and any gaps. For the
walkthrough, start with one changed behavior and show:

- The user action and observable result. Link the matching demo when available.
- The actual changed path and what happens to the data at each boundary.
- The assertion that checks the result, with a source link and its result.
- An untested case or a boundary that the current assertion does not prove,
  when the audit found one.

Use the desktop reviewer only if it supports the PR and exact head. Otherwise
use PR diff links and the recorded evidence. Let the user advance one behavior
at a time. Record their walkthrough status separately from validation. When
walkthrough feedback requires a code change, follow the
[Validation feedback loop](../validation/SKILL.md#respond-to-feedback) and
return to the walkthrough with fresh evidence.

Validation ends feature development. A future shipping playbook can use the
evidence and verify the final head independently. A green test run or a
completed walkthrough gives no authorization to merge or deploy.
