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

## Test report

After the test runs finish, present the full report only in the final chat
response, before implementation. Link to the changed test files for the
Implementer. Start with the branch, base commit, test command, and counts.
Use these headings, in this order:

```markdown
## Main expected behavior

### E2E

### Unit

## Edge cases

### E2E

### Unit
```

Under each heading, list the cases using **Case**, **Assertions**, and
**Observed result**. Link each case to its assertions in the test source.
Include the starting state or action when needed to make an assertion clear.
Say what the test compares, such as the exact stored value, response status,
rendered output, or number of writes. Include only checks present in the test.
Identify the test boundary when it matters, such as a browser flow or a direct
API call against a live database. If a section has no tests, say so.

For a test that fails on the base, give the first failed assertion and say
whether it is the expected test-first failure or an unrelated failure.
A failure can stop the test before it reaches later assertions. Record tests
that already pass and tests that could not run. If a prototype or another
revision was tested, report that result separately with its revision, command,
and evidence. Use the test runner's existing output as evidence. Link existing
run results when available. State the blocker if no run was possible. Use the
[E2E guide](../../../docs/e2e-testing.md) for browser tests.
