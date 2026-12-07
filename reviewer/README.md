# Live Terminology PR review

The first walkthrough uses [partial term search](https://github.com/lycho33/Terminology/pull/12).
It is tied to the reviewed commit so the highlighted source and the comment targets match.

## Start the reviewer

Run Docker and sign in to GitHub CLI with an account that can read Terminology.
The account also needs permission to post comments if you use **Send to GitHub**.
From the repository root, use Node.js 24 or later:

```sh
npm ci --prefix frontend
npm run test:e2e:setup --prefix frontend
node reviewer/server.mjs
```

Open the loopback URL from the last command. Select **Start live app** to launch
the reviewed commit in a separate worktree with seeded, temporary Neo4j data.
The reviewer can fetch the pinned commit from the remote if the clone lacks it.

An existing checkout with the same dependency files can supply the installed
tools instead:

```sh
REVIEWER_TOOLING=/absolute/path/to/terminology node reviewer/server.mjs
```

## Walk through one change

1. Pan or zoom the architecture board. Select **Frontend**, **API**, or **Neo4j**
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
node --test reviewer/reviewer.test.mjs
node reviewer/smoke.mjs
```

The smoke test reads the real PR metadata, runs the browser and isolated
database, edits the frontend and API, and checks the resulting changes in the UI. It
simulates GitHub submissions so it can check both comment payloads without
leaving test comments on the PR. You can set `REVIEWER_TOOLING` for the smoke
test as well.
