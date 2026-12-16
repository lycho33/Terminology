import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  architectureForReview,
  validateArchitecture,
} from "./architecture.mjs";
import { createReviewer } from "./server.mjs";
import { pilot } from "./pilot.mjs";

const repository = fileURLToPath(new URL("..", import.meta.url));
const git = (args) =>
  execFileSync("git", args, { cwd: repository, encoding: "utf8" });
const example = JSON.parse(
  await readFile(
    new URL("./examples/search-architecture.json", import.meta.url),
    "utf8",
  ),
);
const sources = new Set(
  git(["ls-tree", "-r", "--name-only", pilot.head]).trim().split("\n"),
);
const evidence = {
  sources,
  lineCount: async (path) =>
    git(["show", pilot.head + ":" + path]).split("\n").length,
};

test("all example behaviors link to existing source and test ranges at the reviewed head", async () => {
  await validateArchitecture(example, evidence);
  assert.equal(
    example.behaviors.filter((b) => b.group === "Main behavior").length,
    4,
  );
  assert.equal(
    example.behaviors.filter((b) => b.group === "Edge cases").length,
    13,
  );
  assert.equal(
    example.behaviors.reduce((count, b) => count + b.flow.length, 0),
    94,
  );
});

test("reject invalid evidence, component names, and unsafe animation data", async () => {
  const cases = [
    [(a) => a.behaviors.push(a.behaviors[0]), /unique/],
    [(a) => (a.behaviors[0].test.file = "api/main.py"), /test file/],
    [(a) => (a.behaviors[0].test.end = 10000), /source range/],
    [(a) => (a.behaviors[0].flow[0].file = "../.env"), /reviewed workspace/],
    [(a) => (a.behaviors[0].flow[0].node = "unknown"), /component/],
    [(a) => (a.behaviors[0].flow[0].values.unknown = "x"), /unknown component/],
    [
      (a) =>
        (a.behaviors[0].flow[0].visual.motions = [
          { from: "action", to: "api", kind: "blocked", label: "GET" },
        ]),
      /broken link/,
    ],
    [
      (a) =>
        (a.behaviors[0].flow[0].visual.motions = [
          { from: "action", to: "secret", kind: "normal", label: "GET" },
        ]),
      /packet motion/,
    ],
  ];
  for (const [mutate, error] of cases) {
    const data = structuredClone(example);
    mutate(data);
    await assert.rejects(validateArchitecture(data, evidence), error);
  }
});

test("pilot evidence cannot be reused for another PR or head", async () => {
  for (const [number, head] of [
    [42, pilot.head],
    [12, "other-head"],
  ]) {
    await assert.rejects(
      architectureForReview({
        number,
        head,
        pilot,
        hasPilot: true,
        ...evidence,
      }),
      /revision does not match/,
    );
    const result = await architectureForReview({
      number,
      head,
      pilot,
      hasPilot: false,
      ...evidence,
    });
    assert.equal(result.architecture, null);
  }
});

test("architecture-only manifests drive the selected PR; stale and unrelated evidence is hidden", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "architecture-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const manifestPath = join(directory, "walkthrough.json");
  const architecture = {
    version: 1,
    behaviors: [structuredClone(example.behaviors[0])],
  };
  architecture.behaviors[0].name = "A separately selected behavior";
  await writeFile(
    manifestPath,
    JSON.stringify({ number: 42, head: pilot.head, architecture }),
  );
  let moved = false;
  const reviewer = await createReviewer({
    manifestPath,
    github: {
      read: async (number) => ({
        number,
        head: moved ? git(["rev-parse", "HEAD"]).trim() : pilot.head,
        base: "base",
        title: "Selected review",
        state: "open",
        sameRepository: true,
      }),
      files: async () => [{ filename: "api/main.py" }],
      viewer: async () => "fixture",
    },
  });
  t.after(() => reviewer.close());
  reviewer.server.listen(0, "127.0.0.1");
  await once(reviewer.server, "listening");
  const origin = "http://127.0.0.1:" + reviewer.server.address().port;
  const load = async (number) => {
    const response = await fetch(origin + "/api/review?refresh=1&pr=" + number);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };
  const review = await load(42);
  assert.equal(review.hasPilot, false);
  assert.equal(review.architecture.behaviors.length, 1);
  assert.equal(
    review.architecture.behaviors[0].name,
    "A separately selected behavior",
  );
  assert.ok(
    review.pilot.layers.some((layer) =>
      layer.frames.some(
        (frame) => frame.name === architecture.behaviors[0].flow[0].title,
      ),
    ),
  );
  const source = await (
    await fetch(origin + "/api/source?pr=42&path=api/main.py")
  ).json();
  assert.equal(source.reviewed, git(["show", pilot.head + ":api/main.py"]));
  assert.equal((await load(43)).architecture, null);
  moved = true;
  const stale = await load(42);
  assert.equal(stale.architecture, null);
  assert.match(stale.architectureStatus, /earlier revision/);
});
