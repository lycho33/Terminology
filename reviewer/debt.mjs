import {
  revision,
  skills,
  findings,
  comparisons,
  tests,
} from "./examples/term-debt.mjs";

export async function debtForReview(number, pr, git) {
  if (number !== revision.number) {
    return {
      status: "missing",
      message:
        "No technical debt review is attached to this PR. Its debt is unknown.",
    };
  }
  const stale = {
    status: "stale",
    message:
      "The reviewed revisions changed. Verify the findings again before using them.",
  };
  if (pr.base !== revision.base || pr.head !== revision.head) return stale;

  // Never read from the live workspace or take paths or revisions from the browser.
  const files = new Map();
  async function excerpt(range) {
    const ref = range.side === "before" ? revision.base : revision.head;
    const path = ref + ":" + range.file;
    if (!files.has(path)) {
      files.set(
        path,
        git(["show", path]).then(({ stdout }) =>
          stdout.replace(/\n$/, "").split(/\r?\n/),
        ),
      );
    }
    const lines = await files.get(path);
    if (
      range.start < 1 ||
      range.end < range.start ||
      range.end > lines.length
    ) {
      throw new Error("Invalid reviewed range in " + range.file);
    }
    return {
      ...range,
      ref,
      source: lines.slice(range.start - 1, range.end).join("\n"),
    };
  }

  try {
    const { stdout } = await git(["merge-base", revision.base, revision.head]);
    if (stdout.trim() !== revision.base) return stale;
    const samples = {};
    for (const [key, ranges] of Object.entries(comparisons)) {
      samples[key] = await Promise.all(ranges.map(excerpt));
    }
    const assertions = {};
    for (const [key, range] of Object.entries(tests))
      assertions[key] = await excerpt(range);
    return {
      status: "ready",
      revision,
      findings,
      skills,
      samples,
      tests: assertions,
    };
  } catch (error) {
    console.warn("Cannot load PR #19 comparison:", error.message);
    return {
      status: "unavailable",
      message:
        "The committed comparison is unavailable. Check that both reviewed commits are present locally.",
    };
  }
}
