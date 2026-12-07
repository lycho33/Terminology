---
name: feature-prototype
description: Make a disposable Terminology design prototype and capture a browser video or screenshots for a design decision.
---

# Feature prototype

Use the acceptance criteria and design question from the lead. Build only
enough behavior to answer that question. Use a separate worktree at the
recorded base and synthetic fixtures. Keep production services and data out
of the prototype. Report any simulated API or storage behavior.

## Capture the design

Write a short Playwright scenario in `frontend/e2e/` for the user action and
visible result. Add a named screenshot at a decision point when the last screen
alone cannot explain the behavior. Run through the isolated wrapper in the
[E2E guide](../../../docs/e2e-testing.md). The wrapper starts React, FastAPI,
and temporary Neo4j and cleans up its services.

For a hosted capture, when authorized to publish the prototype branch, push
only the prototype and its scenario. Use the **CRUD E2E** workflow with the
scenario file as `prototype_spec`. Use the prototype branch as the workflow ref.

```sh
gh workflow run e2e.yml --ref <prototype-branch> -f prototype_spec=e2e/<scenario>.spec.mjs
gh run list --workflow e2e.yml --commit <prototype-sha> --event workflow_dispatch
gh run download <run-id> --pattern 'feature-prototype-*' --dir <output-dir>
```

Confirm the run uses the intended commit and inspect the downloaded video or
screenshots. A failed run can supply diagnostic artifacts. Mark them with the
failure. If GitHub Actions is unavailable, use local capture from the same
commit and state where it ran.

```sh
E2E_CAPTURE=1 npm run test:e2e --prefix frontend -- --project=chromium 'e2e/<scenario>\.spec\.mjs$'
```

Give the lead the scenario steps, commit, artifact link, and what the demo
shows. State the design question the user needs to decide. Keep the
prototype branch separate from the implementation branch. Return to the
recorded base for the test-first stage.
