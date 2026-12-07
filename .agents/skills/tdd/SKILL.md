---
name: tdd
description: Write and run Terminology behavior tests before implementation using observable feature acceptance criteria.
---

# Test first

Start from the recorded implementation base with the agreed criteria. Read
existing tests and choose the smallest test boundary that can prove each
outcome. Use frontend unit tests for local logic, API tests for response
contracts, and the isolated Playwright stack for user flows and persisted state.

- For each criterion record initial state, action, and expected observable
  result. Include agreed error, empty, and recovery behavior.
- Check the relevant side effect directly. A read-back proves saved data.
  If the criterion says zero write requests, count requests as well.
- Add the assertion and run the focused test **before** editing product code.
  Confirm the expected assertion fails. A setup failure or an unrelated
  failure gives no regression evidence. If a test already passes on the base,
  record the existing behavior and check whether the criterion still needs a
  feature change.
- Keep the tests separate from the prototype and do not weaken them to fit
  implementation. Send an ambiguous expected outcome to the lead.

Give the Implementer the test patch, exact assertion links, command,
selected case, and observed result. Record tests that could not run as
unverified. Use the [E2E guide](../../../docs/e2e-testing.md) for browser tests.
