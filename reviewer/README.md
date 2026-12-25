# Terminology PR review

Use **Choose PR** to open a Terminology pull request. Pick an open PR from the
list or enter its number. To link directly, add `?pr=NUMBER` to the browser URL,
or append `&pr=NUMBER` when the URL already has a query. The reviewer pins the source and
comment targets to the selected revision.

Switch between **Feature review** and **Technical debt** above the diagram.
Each view keeps its selection while the page is open. Switching to debt pauses
feature playback. Choosing another PR opens a fresh review in the same view.
The source workspace is available in both views.

## Compare responsibilities in PR #19

Open `/?pr=19&review=debt` on the reviewer server. Select **API · Term endpoints**
and **Name rule**. The diagram shows which functions format names before and
after the change. Below it, select a cleanup to see its purpose, all applicable
skills, and a single comparison with links to both commits. Expand **Test
evidence** to read the assertions. The reviewer does not run these tests.
In **Feature review**, select **Test double** to see the parameters that the
rename test checks. This test bypasses the browser and uses a mock driver.

The [PR #19 sample](examples/term-debt.mjs) covers selected changes. It has six
resolved findings with nine skill tags, no verified new debt and one remaining
issue. See **Review coverage by playbook skill** for the scope. This is a manual
review. A missing review gives no information about the amount of debt.

The server checks the base, head and common ancestor before reading excerpts
from Git. The local worktree cannot change these excerpts. If history is missing,
fetch the PR history into the local clone and restart the reviewer. If either
revision changes, verify the findings and source ranges again before updating
the sample. A custom walkthrough for this PR replaces only the feature example.

## Use the architecture view

[Partial term search (PR #12)](https://github.com/lycho33/Terminology/pull/12)
has 17 behaviors linked to the tests
at that PR's head. The dropdown separates **Main behavior** from **Edge cases**.
A new PR can attach its own behavior walkthrough. Without one, the reviewer
shows a missing-evidence message and keeps changed files available in the
**Source workspace and recordings** section. It does not reuse another PR's
behavior list. Use **Open GitHub diff** for files the source viewer cannot open.

Select a behavior, then use the timeline or a component to select a step.
The browser contains the form, context provider, query hook, and HTTP action.
The API and database have separate shapes. Each step shows values, the handoff,
and the relevant source. Network failures break the client/API link. Database
outages mark the database offline; recovery restores its state.

- Press **Left Arrow** for **Back** or **Right Arrow** for **Next**.
  The shortcuts stop playback when you change steps. The behavior dropdown,
  source workspace, and dialogs keep their own keyboard controls.
- **Play flow** starts at step 1, advances through all steps once, and stops.
- **Play step** animates only the selected step and stops there.
- **Pause** stops the timer and freezes the animation in place. **Resume**
  continues from that position. These controls work in both playback modes.
- Selecting another behavior or step stops playback. It does not auto-play.
- **Step code** and **Test assertions** show exact source from the reviewed
  commit. **Open in code workspace** opens that file and line in the full editor.

The diagram uses illustrative values and timing. It sends no app or database
requests. Test assertions and source-derived handoffs are identified separately.
Recorded app evidence remains in **Source workspace and recordings** when
using recordings mode.

## Start the browser reviewer

Use Node.js 24 or later and sign in to GitHub CLI with access to Terminology.
From the repository root, run:

```sh
npm ci --prefix reviewer
npm start --prefix reviewer
```

Open the loopback URL printed by the command. It opens the architecture view,
recordings, and full code workspace in your browser. No app or database starts
until you choose **Live app review** and **Start live app**. The browser reviewer
uses Node.js to serve the page and build its local editor assets. Docker is only
needed for the optional live app.

## Code navigation and recordings

Open **Source workspace and recordings**. In the PR #12 example, select **Frontend**, **API**, or **Neo4j** on the architecture board. The board
marks the parts with changes in the PR. Select a step to play its clip on the
left and see its related code on the right. Use **Replay step** to play it again.
The clips come from the reviewed PR running in an isolated test worktree. Steps
that run on the server share the relevant browser clip. The browser
plays the recordings without starting the app or its database.
Resize the window to fit your screen. The video and editor stack when there is
too little room for two columns. References move above the editor when the
code pane gets narrow.

**Edge cases and errors** shows the search cases added in PR #12. Each case
links to the handling code and the assertions in the reviewed tests. The
recordings identify real requests, delayed responses, and simulated failures.
The API workflow also shows the observed HTTP 422 response for a missing query.
The **Test gap** badge marks a missing assertion in the reviewed PR's suite.
Open a marked step to see the missing check and what the isolated reviewer run
observed. Each gap links to the closest existing assertion or test setup.

The **Code workspace** uses Monaco, the editor engine used by VS Code. It opens
full, read-only source files from the reviewed commit. **Open file** (Cmd/Ctrl+P)
filters the frontend, API, and browser test source files. Open files stay in tabs.
Use **Find** to search the current file, **Symbols** to jump to its declarations,
or **F12** to go to the definition under the cursor. TypeScript and JavaScript
use Monaco's language service. Python links resolve declarations in the reviewed
files. The **Vim** toggle adds **]m** and **[m** for
walkthrough functions, and **Ctrl+O** and **Ctrl+I** for jump history.

Select a function or put the cursor on its name, then choose **References**,
press **Shift+F12**, or type **gd** in Vim mode. Type **j** or **k** in the list
and press **Enter** to open a result. In the code editor, **]r** and **[r** jump
to the next and previous result. TypeScript and JavaScript references use the
language service. Python results list call sites that match the function name.

Select the gutter **+** or **Comment on line** to draft a comment on a changed
line. **Comment on behavior** starts a comment for the current step. Both use
the same preview and send flow as the live reviewer. The app opens GitHub links
in a browser tab.

## Start the browser reviewer with a live app

Run Docker and sign in to GitHub CLI with an account that can read Terminology.
The account also needs permission to post comments if you use **Send to GitHub**.
From the repository root, use Node.js 24 or later:

```sh
npm ci --prefix reviewer
npm ci --prefix frontend
npm run test:e2e:setup --prefix frontend
node reviewer/server.mjs
```

Open the loopback URL from the last command and select **Live app review**.
For trusted branches in this
repository, choose **Start live app** to run the reviewed commit in a separate
worktree with seeded, temporary Neo4j data. Fork PRs open with source and any
attached evidence. The reviewer fetches the PR head if the local clone needs it.
Keep the dependencies and setup required by the reviewed app available.

An existing checkout with the same dependency files can supply the installed
tools instead:

```sh
REVIEWER_TOOLING=/absolute/path/to/terminology node reviewer/server.mjs
```

## Attach a walkthrough

Use the [architecture manifest format](architecture.md) for the behavior dropdown
and animated timeline. The older screenshot format below can be used alone or
with the architecture field.

Create a local JSON file outside the reviewed source tree. Save PNG screenshots
in the same folder. Start the reviewer with `REVIEWER_WALKTHROUGH` set to
the JSON file's absolute path, then open the PR. The reviewer loads the
walkthrough only when the PR number and full head SHA match. It keeps the
changed-file view available when evidence refers to an earlier revision.

```json
{
  "number": 42,
  "head": "<full PR head SHA>",
  "behavior": "Search for part of a term name.",
  "steps": [
    {
      "title": "Find a matching term",
      "detail": "The result list shows Graph database for base.",
      "path": "frontend/src/terms/Term.tsx",
      "line": 485,
      "screenshot": "matching-term.png",
      "test": {
        "path": "frontend/e2e/search.spec.mjs",
        "line": 11,
        "assertion": "The test checks that the matching term appears."
      }
    }
  ]
}
```

Use line numbers from the reviewed commit. Order the steps within each layer.
Both `screenshot` and `test` are optional. When they are present, the reviewer
shows the evidence on the left and the linked source on the right.

## Walk through one change

1. Open **Source workspace and recordings**. Pan or zoom the source board. Select **Frontend**, **API**, or **Neo4j**
   to show its storyboard. Use live Terminology on the left. Select a step and
   a related function to see the reviewed code on the right. With **Follow app
   actions** on, searching for `base` and opening **Graph database** selects the
   matching steps for the current layer.
   Choose **Focus code** to use Vim keys. Use `]m` and `[m` to jump between
   walkthrough functions in this workflow. Use `gd` on a function name to open
   its definition when the walkthrough includes it. Use `Ctrl+O` and `Ctrl+I`
   to go back or forward after a jump. Open **Vim keys** for cursor motions.
2. In the **API** storyboard, select **Build the term query**. **Open in editor**
   opens the file and line in VS Code through a `vscode://` link. The file is in
   the live worktree. **Edit in browser** opens the same live file in the reviewer.
   Change `CONTAINS` to `STARTS WITH`, save, and allow the API to reload. Search
   for `base` again to see no matches. Search for `graph` to find **Graph database**.
3. Select **View reviewed code** and use the **+** on a line from the PR diff.
   **Comment on behavior** adds a conversation comment with the frame in its
   draft. **Comment on PR** starts a general conversation comment. Each route
   shows a preview and sends only after you choose **Send to GitHub**.

The app and API use separate loopback ports and the temporary database. The
review session routes the existing frontend API calls to that session's API
without changing the worktree source. The panel displays the path of the live
worktree. Use **Stop live app** to shut down its services, or Ctrl+C to close
the reviewer. The reviewer keeps the worktree if you saved source edits there.

## Check the reviewer

```sh
npm --prefix reviewer test
node reviewer/architecture-smoke.mjs
node reviewer/debt-smoke.mjs
node reviewer/smoke.mjs
node reviewer/browser-smoke.mjs
```

To regenerate the clips, prepare the live browser setup above and run

```sh
node reviewer/record-clips.mjs
```

Add `--edges` to record just the edge cases and check the missing-query response.

The recorder starts a fresh test instance at the pinned PR revision. Set
`REVIEWER_TOOLING` to an existing checkout with the matching E2E dependencies
if you use it for the live setup. The **Submit search** clip holds the actual
search request briefly so the loading state is visible.

The unit tests and debt smoke test need both PR #19 commits and the PR #12
head in your local Git history. The debt smoke test checks switching views and
PRs, saved selections, playback, source evidence and three screen widths.

The architecture smoke test uses local PR metadata fixtures and real git-backed
source. It checks all 94 individual step stops, all 17 complete flows, pause and
resume, failure states, code links, reduced motion, and small screens. It needs
Playwright from `frontend` or `REVIEWER_TOOLING`, but no GitHub or Docker session.
Set `REVIEWER_BROWSER_CHANNEL=chrome` to use installed Chrome.

The browser smoke test checks the Monaco code workspace, architecture-to-source
navigation, references, Vim keys, recordings, and resizing. It uses local PR
metadata and the reviewed git source. It does not start the app or database.

The live smoke test reads the real PR metadata, runs the browser and isolated
database, edits the frontend and API, and checks the resulting changes in the UI. It
simulates GitHub submissions so it can check both comment payloads without
leaving test comments on the PR. You can set `REVIEWER_TOOLING` for the smoke
test as well.
