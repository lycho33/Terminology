import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createGitHub, diffLines } from "./github.mjs";
import { createReviewer } from "./server.mjs";
import { pilot } from "./pilot.mjs";

test("diff line targets use file line numbers and keep both sides distinct", () => {
  const patch = [
    "@@ -4,3 +6,3 @@",
    " context",
    "-old line",
    "+new line",
    " another context line",
    "@@ -20 +22,2 @@",
    " context",
    "+added",
    "\\ No newline at end of file",
  ].join("\n");
  assert.deepEqual(diffLines(patch), [
    { side: "RIGHT", line: 6, changed: false },
    { side: "LEFT", line: 5, changed: true },
    { side: "RIGHT", line: 7, changed: true },
    { side: "RIGHT", line: 8, changed: false },
    { side: "RIGHT", line: 22, changed: false },
    { side: "RIGHT", line: 23, changed: true },
  ]);
});

test("inline and overall comments use separate GitHub endpoints and preserve literal text", async () => {
  const calls = [];
  const github = createGitHub("lycho33/Terminology", {
    async run(program, args, options, input) {
      calls.push({ command: [program, ...args], payload: JSON.parse(input) });
      return { stdout: '{"html_url":"https://github.com/lycho33/Terminology/pull/12#comment"}' };
    },
  });
  await github.postLine(12, {
    body: "@mention\n\nA detail.",
    head: "head",
    path: "api/main.py",
    line: 70,
    side: "RIGHT",
  });
  await github.postOverall(12, { body: "Behavior note" });
  assert.deepEqual(calls, [
    {
      command: ["gh", "api", "repos/lycho33/Terminology/pulls/12/comments", "--method", "POST", "--input", "-"],
      payload: { body: "@mention\n\nA detail.", commit_id: "head", path: "api/main.py", line: 70, side: "RIGHT" },
    },
    {
      command: ["gh", "api", "repos/lycho33/Terminology/issues/12/comments", "--method", "POST", "--input", "-"],
      payload: { body: "Behavior note" },
    },
  ]);
});

test("selected PRs pin separate revisions, evidence, and comments", async (t) => {
  const repository = fileURLToPath(new URL("..", import.meta.url));
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repository, encoding: "utf8" }).trim();
  const directory = await mkdtemp(join(tmpdir(), "reviewer-evidence-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await copyFile(new URL("./public/frames/match.png", import.meta.url), join(directory, "result.png"));
  const manifestPath = join(directory, "walkthrough.json");
  await writeFile(manifestPath, JSON.stringify({
    number: 42, head, behavior: "Find a term.",
    steps: [{ title: "Return the match", detail: "See a result in the app.", path: "api/main.py",
      line: 1, screenshot: "result.png",
      test: { path: "frontend/e2e/crud.spec.mjs", line: 11, assertion: "Checks a match." } }],
  }));
  const sent = [];
  let revised = false;
  const files = [
    { filename: "api/main.py", patch: "@@ -1 +1 @@\n-old\n+new" },
    { filename: "removed.py", status: "removed" },
  ];
  const reviewer = await createReviewer({
    manifestPath,
    github: {
      read: async (number) => ({
        number, head: number === 42 && revised ? pilot.head : head,
        base: "base", url: "https://github.com/lycho33/Terminology/pull/" + number,
        title: "PR " + number, state: "open", sameRepository: number === 42,
      }),
      files: async () => files,
      list: async () => [{ number: 42, title: "PR 42" }],
      viewer: async () => "test",
      postLine: async (number, payload) => {
        sent.push({ number, ...payload });
        return { url: "https://github.com/lycho33/Terminology/pull/42#test" };
      },
    },
  });
  t.after(() => reviewer.close());
  reviewer.server.listen(0, "127.0.0.1");
  await once(reviewer.server, "listening");
  const origin = "http://127.0.0.1:" + reviewer.server.address().port;
  const review = async (number) => {
    const response = await fetch(origin + "/api/review?refresh=1&pr=" + number);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };
  assert.deepEqual(await (await fetch(origin + "/api/pull-requests")).json(), [{ number: 42, title: "PR 42" }]);
  const first = await review(42);
  const second = await review(43);
  const [frame] = first.pilot.layers[0].frames;
  assert.equal(frame.name, "Return the match");
  assert.deepEqual(frame.evidence, [{
    label: "crud.spec.mjs", path: "frontend/e2e/crud.spec.mjs", line: 11, assertion: "Checks a match.",
  }]);
  assert.equal(second.pilot.layers[0].frames[0].name, "api/main.py");
  assert.deepEqual(first.unlisted, ["removed.py"]);
  assert.equal(second.canLaunch, false);
  assert.equal((await fetch(origin + "/api/screenshot?pr=42&file=result.png")).status, 200);
  assert.equal((await fetch(origin + "/api/screenshot?pr=43&file=result.png")).status, 404);
  const comment = (number, token) => fetch(origin + "/api/comment?pr=" + number, {
    method: "POST",
    headers: { "content-type": "application/json", "x-review-token": token },
    body: JSON.stringify({ kind: "line", path: "api/main.py", line: 1, side: "RIGHT", body: "Check this." }),
  });
  assert.equal((await comment(43, first.token)).status, 403);
  assert.equal((await comment(42, first.token)).status, 201);
  assert.deepEqual(sent, [{ number: 42, head, path: "api/main.py", line: 1, side: "RIGHT", body: "Check this." }]);
  revised = true;
  assert.equal((await comment(42, first.token)).status, 409);
  const next = await review(42);
  assert.equal(next.pr.head, pilot.head);
  assert.notEqual(first.token, next.token);
  assert.match(next.pilot.evidenceStatus, /earlier revision/);
  assert.equal((await fetch(origin + "/api/screenshot?pr=42&file=result.png")).status, 404);
});
