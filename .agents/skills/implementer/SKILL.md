---
name: implementer
description: Implement a Terminology feature against its design and tests, then hand off the verified diff to Validation.
---

# Implementer

Read the feature record and the test-first result. Check the base and
working tree. Start with the production source and the test patch. Keep
prototype files out of the implementation.

1. Trace the changed behavior through the actual callers. Reuse the
   repository pattern that supports the agreed data shape and error behavior.
2. Make the smallest change that satisfies the criteria. Preserve existing
   caller behavior and data outside the agreed change. Send a material
   behavior or interface decision to the lead.
3. Run the same focused tests from TDD and the affected regression checks.
   Use the repository's [E2E guide](../../../docs/e2e-testing.md) and workflow
   for commands. Record exact commands and results. Keep the criteria and
   assertions intact when correcting a failure.
4. Review the full diff against the base. Record changed entry points,
   data flow, side effects, failure paths, and any deliberate differences
   from the design.

Hand Validation the comparison base, implementation revision, changed
files, and evidence tied to each criterion. If a PR is already open, keep
its head and evidence in sync when authorized to push. The feature lead
owns the PR and user walkthrough.
