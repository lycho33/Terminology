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

## Run the stages in order

| Stage | Instructions | Handoff |
| --- | --- | --- |
| Prototype | [Feature Prototype](../feature-prototype/SKILL.md) | Interview the user about the exact flow or endpoint before building. Show the sketch and record the confirmed behavior and evidence. |
| Architecture | [Architect](../architect/SKILL.md) | Draw the user's design, interview them about trade-offs, and offer at least three other designs. Record the user's choice and the scenarios it must handle. |
| Test first | [TDD](../tdd/SKILL.md) | Test the agreed behavior and consequences of the chosen architecture. Give the Implementer the case IDs, assertion locations, and failure output from the target base with the new tests applied. |
| Implement | [Implementer](../implementer/SKILL.md) | Give Validation the implementation head, diff, passing results, and behavior-to-assertion map. |
| Validate | [Validation](../validation/SKILL.md) | Report checked behavior, findings, remaining gaps, and exact tested head. Return defects to Implementer. Send test gaps through TDD and rerun affected checks. |

Wait for the user to choose an architecture before starting TDD. If the
prototype or architecture choice changes the agreed workflow, settle that
behavior before testing. If implementation exposes a material new trade-off,
return to Architect. Keep prototype code and fixtures separate from
implementation commits.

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
at a time. Record their walkthrough status separately from validation.

Validation ends feature development. A future shipping playbook can use the
evidence and verify the final head independently. A green test run or a
completed walkthrough gives no authorization to merge or deploy.
