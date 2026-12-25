import assert from "node:assert/strict";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { debtForReview } from "./debt.mjs";
import { revision } from "./examples/term-debt.mjs";

const git = (args) =>
  promisify(execFile)("git", args, { cwd: new URL("..", import.meta.url) });

test("the manual review uses exact Git ranges and counts findings once", async () => {
  const paths = new Set();
  const review = await debtForReview(19, revision, async (args) => {
    if (args[0] === "show") {
      assert.ok(!paths.has(args[1]));
      paths.add(args[1]);
    }
    return git(args);
  });
  assert.equal(review.status, "ready");
  const rows = Object.values(review.findings);
  const resolved = rows.filter((item) => item.status === "resolved");
  assert.equal(resolved.length, 6);
  assert.equal(resolved.flatMap((item) => Object.keys(item.tags)).length, 9);
  assert.deepEqual(
    rows.filter((item) => item.status === "remaining"),
    [review.findings.conflict],
  );
  for (const row of rows) {
    assert.ok(row.purpose && row.evidence);
    for (const [id, text] of Object.entries(row.tags))
      assert.ok(review.skills[id] && text);
  }
  for (const ranges of Object.values(review.samples)) {
    assert.deepEqual(
      [...new Set(ranges.map((range) => range.ref))],
      [revision.base, revision.head],
    );
    for (const range of ranges)
      assert.equal(
        range.source.split("\n").length,
        range.end - range.start + 1,
      );
  }
  assert.match(review.samples.name[0].source, /payload.name.capitalize\(\)/);
  assert.match(
    review.samples.name[2].source,
    /\n    return name.capitalize\(\)$/,
  );
  assert.match(review.tests.consent.source, /canSaveDiagram\(partial, true\)/);
  assert.match(review.tests.name.source, /current_name.*Old\/name/);
  assert.equal(review.tests.name.ref, revision.head);
});

test("unrelated PRs, changed revisions and missing history withhold findings", async (t) => {
  const noRead = () => assert.fail("must not read evidence");
  assert.equal((await debtForReview(12, revision, noRead)).status, "missing");
  for (const field of ["head", "base"]) {
    const review = await debtForReview(
      19,
      { ...revision, [field]: "changed" },
      noRead,
    );
    assert.equal(review.status, "stale");
    assert.equal(review.findings, undefined);
  }
  const otherAncestor = await debtForReview(19, revision, async () => ({
    stdout: "other",
  }));
  assert.equal(otherAncestor.status, "stale");
  t.mock.method(console, "warn", () => {});
  const unavailable = await debtForReview(19, revision, async ([cmd]) => {
    if (cmd === "merge-base") return { stdout: revision.base };
    throw new Error("missing object");
  });
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.samples, undefined);
});
