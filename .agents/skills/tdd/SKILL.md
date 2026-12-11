---
name: tdd
description: Write and run Terminology tests before implementation for agreed behavior and the observable consequences of the selected architecture.
---

# Test first

Start from the recorded implementation base with the agreed criteria. For a
feature-playbook run, use the [Architect](../architect/SKILL.md) handoff and
the shared [feature record](../feature-playbook/references/feature-record.md).
Start after the user chooses a design and approves the second Feature
Prototype pass. For a standalone TDD request or validation follow-up, use the
agreed criteria from that task.

Read existing tests. Choose the smallest test boundary that proves each case.
Use frontend unit tests for local logic, API tests for contracts, and the
isolated Playwright stack for user flows and persisted state.

- Map each agreed behavior, architecture guarantee, and edge case to a test
  and its specific assertion. Use the case ID, starting state, action or
  failure, and expected output and side effects from the record. Ask the lead
  about unresolved expected results. Record explicit exclusions with the reason.
- Test boundaries by their consequences. For example, assert which service
  receives a request, which data is persisted after a partial failure, or what
  the user can still do. Check imperfect inputs, empty and error outcomes, and
  retries when the chosen design specifies them.
- For idempotency, repeat the same operation under the agreed conditions.
  Assert both the caller's result and the stored state or count of effects.
  A read-back proves saved data. When the criterion says zero writes, count
  the write requests as well.
- Add the assertion and run the focused test **before** editing product code.
  Confirm the expected assertion fails. A setup failure or an unrelated
  failure gives no regression evidence. If a test already passes on the base,
  record the existing behavior and check whether the criterion still needs a
  feature change.
- Keep the tests separate from the prototype and do not weaken them to fit
  implementation. Send an ambiguous expected outcome to the lead.

Give the Implementer the case-to-assertion map, test patch, exact links, command,
selected case, and observed result. Record tests that could not run as
unverified. Use the [E2E guide](../../../docs/e2e-testing.md) for browser tests.
