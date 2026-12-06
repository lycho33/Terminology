import test from "node:test";
import assert from "node:assert/strict";
import { createGitHub, diffLines } from "./github.mjs";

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
