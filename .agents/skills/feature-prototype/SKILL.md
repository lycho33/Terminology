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

Write a short Playwright scenario in `frontend/e2e/prototype.spec.mjs` for the user action and
visible result. Add a named screenshot at a decision point when the last screen
alone cannot explain the behavior. Run through the isolated wrapper in the
[E2E guide](../../../docs/e2e-testing.md). The wrapper starts React, FastAPI,
and temporary Neo4j and cleans up its services.

For a hosted capture, when authorized to publish the prototype branch, commit
only the prototype and its scenario. Push a dedicated branch under
`codex/prototype/`. That push starts the **CRUD E2E** workflow in capture
mode. The prototype branch must contain the capture workflow from main.

```sh
git push origin HEAD:refs/heads/codex/prototype/<feature-name>
gh run list --workflow e2e.yml --commit <prototype-sha> --event push
gh run download <run-id> --pattern 'feature-prototype-*' --dir <output-dir>
```

Confirm the run uses the intended commit and inspect the downloaded video or
screenshots. A failed run can supply diagnostic artifacts. Mark them with the
failure. If GitHub Actions is unavailable, use local capture from the same
commit and state where it ran.

```sh
E2E_CAPTURE=1 npm run test:e2e --prefix frontend -- --project=chromium 'e2e/prototype\.spec\.mjs$'
```

Give the lead the scenario steps, commit, artifact link, and what the demo
shows. State the design question the user needs to decide. Keep the
prototype branch separate from the implementation branch. Return to the
recorded base for the test-first stage.
