# Architecture walkthrough data

The reviewer reads a local manifest from `REVIEWER_WALKTHROUGH`. The manifest
must contain the selected PR's `number`, full `head` SHA, and `architecture`.
The architecture view does not run code from the manifest. It reads source
through the reviewer's existing revision-pinned source endpoint.

Use [examples/search-architecture.json](examples/search-architecture.json) as a
complete example of the `architecture` object. That example is valid only for
PR #12 at `ec57d54b1a20fd77bff72bb4ca607b2d9bcea752`. Do not copy its evidence
to a new revision without checking the source and assertions again.

```json
{
  "number": 42,
  "head": "<full PR head SHA>",
  "architecture": {
    "version": 1,
    "behaviors": ["<behavior objects defined below>"]
  }
}
```

Replace the placeholder strings with reviewed data. `steps` from the older
screenshot manifest are optional. If they are absent, the reviewer builds the
source workspace navigation from the architecture steps.

## Derive the behavior list

Read the diff and tests at the PR head. List what the assertions establish.
Separate normal user paths from boundaries, rejected input, and failures.
Do not infer coverage from a test name alone. Each behavior requires:

| Field | Content |
| --- | --- |
| `id` | Unique identifier within the manifest. |
| `group` | `Main behavior` or `Edge cases`. |
| `name` | The behavior shown in the dropdown. |
| `kind` | Evidence type, such as browser assertion or simulated response. |
| `assertion` | What the linked test checks; include its limits. |
| `test` | `{ "file": "frontend/e2e/search.spec.mjs", "start": 18, "end": 29 }`. |
| `components` | Optional overrides keyed by component ID, each with `label` and `code` text. Use these when a behavior calls different hooks or endpoints. |
| `records` | Optional illustrative database records, separated by newlines. |
| `flow` | Ordered step objects. |

The UI always says that tests were inspected, not executed by the diagram.
Keep untested behavior in the review notes or source workspace. Do not invent
an assertion to place it in this dropdown.

## Define each step

The diagram models Terminology's client, API, and Neo4j topology. Its component
IDs are `form`, `context`, `query`, `action`, `api`, `driver`, and `db`.
The first four appear inside the browser. A new topology requires a renderer
change; the manifest cannot insert arbitrary nodes, scripts, or URLs.

| Field | Content |
| --- | --- |
| `label` | Short timeline label, such as `Request` or `Retry`. |
| `node` | The active component ID. |
| `where` | Component or source context. |
| `title`, `text` | Step heading and explanation. |
| `before`, `after` | Concrete state before and after this step. |
| `change` | The behavior change introduced by the PR. |
| `file`, `start`, `end` | Source path and inclusive line range at the reviewed head. |
| `values` | An object with a text value for every component ID. |
| `edges` | Directed pairs, such as `[["action", "api"]]`. Empty is valid. |
| `visual` | Optional animation and failure state, defined below. |

Use a source-derived explanation for internal handoffs that a browser test
does not directly assert. The line range must contain the code being explained.
Include full state at each step so a user can select any step out of order.

## Show failures and recovery

```json
{
  "message": "The connection fails before the API receives the request.",
  "tone": "error",
  "nodes": { "action": "Request failed", "api": "Not reached" },
  "failed": ["action"],
  "muted": ["api", "driver", "db"],
  "breakLink": ["action", "api"],
  "motions": [
    { "from": "action", "to": "api", "label": "GET", "kind": "blocked" }
  ]
}
```

`tone` accepts `normal`, `warning`, `error`, or `success`. `nodes` supplies text
badges; `failed`, `muted`, and `restored` are component ID lists. `dbOffline: true`
marks the database unavailable. Omit it when the database is available again.
`breakLink` cuts one connection. A `blocked` packet stops at that break.

`motions` is ordered. Each packet has `from`, `to`, `label` (up to 24 characters),
and `kind`: `normal`, `error`, `success`, or `blocked`. The player derives the
step duration from the packets and stops after the selected scope. The manifest
cannot set looping or override pause behavior. Reduced-motion mode keeps the
state and timeline controls but does not animate packets.

Validate a manifest by opening its PR. The server checks all source ranges,
test paths, groups, IDs, and animation references before returning the review.
Missing or stale evidence produces a clear empty state. It never falls back
to another PR's behaviors.
