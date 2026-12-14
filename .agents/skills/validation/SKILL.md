---
name: validation
description: Verify a Terminology implementation by rerunning its tests, exercising changed behavior in the running application, and reviewing the diff.
---

# Validation

Use the agreed criteria, comparison base, and exact implementation revision.
Read the whole diff and the relevant tests, even when those tests are outside
the diff. If the head changes, refresh affected evidence before reporting.

1. For each criterion, identify the assertion that would fail if the outcome
   regressed. Check setup, inputs, observed state, and simulated boundaries.
   A test title, screenshot, or passing result alone cannot establish coverage.
2. Review the changed code for repository patterns, supported data, error
   handling, and unintended changes to caller behavior or stored data.
   Cite the changed line and the consequence for each finding.
3. Rerun the agreed tests and affected regressions on the implementation
   revision. Use the Implementer's results to select checks for your own run.
   Follow the [E2E workflow](../../../.github/workflows/e2e.yml). For frontend
   changes run lint, build, and the applicable unit and browser tests. For API
   changes run the existing Python tests.
4. Exercise each changed workflow through its normal entry point in the
   running implementation. Use a browser for UI changes and real HTTP
   requests for API changes. Use the [isolated E2E wrapper](../../../docs/e2e-testing.md)
   to run the React app, FastAPI, and disposable Neo4j for paths that use them.
   Replay the agreed actions and edge cases. Check the visible result and
   read back saved data when persistence is part of the criterion. Use a
   live E2E test for the walkthrough when it performs those actions and
   reaches those assertions. Exercise any remaining scenario directly.
   For a fault-injection test, record which boundary was simulated.
5. Send missing assertions through TDD and follow the feedback loop below
   for implementation defects. Keep unrelated findings out of the
   implementation unless the lead expands scope.

## Respond to feedback

When feedback during validation or the walkthrough requires a code change,
record the newly agreed behavior. Use [TDD](../tdd/SKILL.md) if an assertion
needs to change or a case is missing. Run [Implementer](../implementer/SKILL.md)
with the agreed behavior, then run Validation again on the updated revision.
When the implementation change is already in place, start with the Validation
rerun. Rerun the affected tests and exercise the changed behavior in the
running application before reporting the new revision as verified.

Report the exact tested revision, commands, results, and reasons for skipped
or blocked checks. Use a short table with the behavior, test assertion
location, action taken in the running app, observed result, and remaining
gap. Mark a behavior unverified if the application could not run or the
check could not reach it. Return this evidence to the feature lead for the
walkthrough and any later shipping verification.
