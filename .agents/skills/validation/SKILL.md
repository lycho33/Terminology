---
name: validation
description: Check a Terminology feature diff, lint and build results, and actual test assertions against each agreed behavior.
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
3. Run applicable checks from the [E2E workflow](../../../.github/workflows/e2e.yml).
   For frontend changes use `npm run lint --prefix frontend`,
   `npm run build --prefix frontend`, and applicable unit or browser tests.
   For API changes use the existing Python tests. For browser runs use the
   [isolated wrapper](../../../docs/e2e-testing.md). Record skipped or blocked
   checks with the reason.
4. Send missing assertions through TDD and implementation defects to the
   Implementer. Recheck the corrected revision. Keep unrelated findings out
   of the implementation unless the lead expands scope.

Report the exact head, commands and results, and a short table of behavior,
assertion location, and remaining gap. Distinguish failures, missing checks,
and verified outcomes. Return this evidence to the feature lead for the
walkthrough. It is development evidence for any later shipping verification.
