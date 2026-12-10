---
name: feature-prototype
description: Interview the user about a Terminology workflow or endpoint, then sketch the behavior for a prototype-only request or the prototype stage of the feature playbook.
---

# Feature prototype

## Interview before building

Read the relevant entry point and tests. Show the user the current behavior
only where it helps them explain what should change. Ask one concrete question
at a time and wait for the answer. Use the answers to specify an example the
prototype can show.

- For a user flow, ask what starts it, what the user does in order, and what
  they should see after each action. Identify the point where data changes
  and the relevant empty, failure, or recovery state.
- For an endpoint, ask for one concrete call and its expected response. Confirm
  the caller, method and path if they matter, input, status, response body, and
  what it reads or writes. Ask about missing or invalid data, repeat calls, or
  incomplete work when those outcomes affect the sketch.

Restate the example and record its starting state, actions or request, and
expected result. Resolve behavior decisions the sketch needs. Record open
architecture decisions for later. For example, confirm what a retry shows the
caller if the sketch includes a retry. Leave how the system recognizes that
retry for Architect. Carry forward decisions the user already gave. Keep
small assumptions visible.

## Capture the design

Build the smallest sketch that lets the user check the agreed behavior. Use
synthetic data in a separate worktree at the recorded base. Identify simulated
API or storage behavior. For an endpoint without a browser flow, show the
request, response, and resulting state or mock transcript.

For a browser flow, write a short Playwright scenario in
`frontend/e2e/prototype.spec.mjs` for the agreed user actions and results. Add a named screenshot at a decision point when the last screen
alone cannot explain the behavior. Run through the isolated wrapper in the
[E2E guide](../../../docs/e2e-testing.md). The wrapper starts React, FastAPI,
and temporary Neo4j and cleans up its services.

For a hosted browser capture, when authorized to publish the prototype branch, commit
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

Show the user the sketch. Ask about any remaining decision that changes the
flow or endpoint behavior. Update the sketch when the user's feedback changes
a material step or outcome. Record the scenario, base, evidence, and agreed
behavior. Include the prototype commit when there is one.

In the feature playbook, hand the reviewed sketch and behavior to
[Architect](../architect/SKILL.md). If Architect sent back a specific behavior
to confirm, return that result to the existing architecture discussion. For a
prototype-only request, finish with the sketch and its evidence. Keep its
branch separate from the implementation.
