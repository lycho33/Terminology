---
name: feature-playbook
description: Guide a new Terminology feature from design and a prototype demo through tests, implementation, validation, and a guided PR walkthrough.
---

# Terminology feature playbook

The lead Codex session owns the decisions, worktree, and handoffs. Read each
stage skill as its work starts. Keep one [feature record](references/feature-record.md)
outside the tracked product diff, or use the user's existing task record.
Record the result before moving to the next stage. Use separate agents only
when the session authorizes delegation. The same lead can run every stage.

## Design

1. Identify the user outcome, current behavior, and smallest useful change.
   Read the entry point and relevant tests. Name the data that changes
   across the UI, API, and database where applicable.
2. Propose a design grounded in the current app. Show alternatives when they
   change the user flow, data contract, or implementation boundaries. Explain
   the tradeoff in terms of the feature outcome.
3. Define observable acceptance criteria with IDs. Include applicable empty,
   error, and recovery cases. State what must persist and what must stay the
   same. Ask one focused question when different answers change the outcome.
4. Record the actual base commit. For a new PR from main, use the current
   remote main in an isolated checkout. Keep existing work separate.

## Run the stages in order

| Stage | Instructions | Handoff |
| --- | --- | --- |
| Prototype | [Feature Prototype](../feature-prototype/SKILL.md) | For a visible change, show a video or screenshots tied to a prototype commit. Use the user's feedback to settle design choices that change behavior. For work without a visible flow, show the smallest observable demonstration or record why it cannot run. |
| Test first | [TDD](../tdd/SKILL.md) | Give the Implementer the criteria, assertion locations, and failure output from the target base with the new tests applied. |
| Implement | [Implementer](../implementer/SKILL.md) | Give Validation the implementation head, diff, passing results, and behavior-to-assertion map. |
| Validate | [Validation](../validation/SKILL.md) | Report checked behavior, findings, remaining gaps, and exact tested head. Return defects to Implementer. Send test gaps through TDD and rerun affected checks. |

If a prototype changes an acceptance criterion, update the criterion before
writing the test. If implementation changes the agreed behavior, return to
design. Keep prototype code and fixtures separate from implementation commits.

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
