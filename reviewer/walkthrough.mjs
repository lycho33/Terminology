import { readFile, lstat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { diffLines } from "./github.mjs";

export function canReadSource(path) {
  return /(?:^|\/)(?:Dockerfile(?:\.[\w-]+)?|Makefile)$|\.(?:[cm]?[jt]sx?|py|css|json|md|ya?ml|toml|sql|cypher|sh|html|svg|txt|jq|lock)$/i.test(path);
}

const sections = [
  { id: "frontend", name: "Frontend", matches: (path) => path.startsWith("frontend/") },
  { id: "api", name: "API", matches: (path) => path.startsWith("api/") },
  { id: "data", name: "Database", matches: (path) => /^(?:db\/|database\/|migrations\/|schema\.json$)|\.cypher$/.test(path) },
  { id: "tests", name: "Tests", matches: (path) => /(^|\/)(?:tests?|__tests__|e2e)\/|\.(?:test|spec)\./.test(path) },
  { id: "other", name: "Other files", matches: () => true },
];

function layerFor(path) {
  return sections[3].matches(path) ? sections[3].id : sections.find(({ matches }) => matches(path)).id;
}

function text(value) {
  return typeof value === "string" && value.trim() !== "";
}

export async function loadWalkthrough(path) {
  return path ? { path, data: JSON.parse(await readFile(path, "utf8")) } : null;
}

export async function makeWalkthrough({ number, pr, files, sources, lineCount, manifest, repository }) {
  const frames = new Map(sections.map(({ id }) => [id, []]));
  const recordings = new Map();
  const forThisPR = manifest?.data.number === number;
  const hasManifest = forThisPR && manifest.data.head === pr.head;
  const behavior = hasManifest ? manifest.data.behavior : "Inspect the changed files and related tests for this PR.";
  const fileTarget = (path, line, name, detail, bounds) => ({
    name, path, line, start: Math.max(1, line - 4), end: Math.min(bounds, line + 8), detail,
  });

  if (hasManifest) {
    if (!text(behavior) || !Array.isArray(manifest.data.steps) || !manifest.data.steps.length) {
      throw new Error("The walkthrough needs a behavior and at least one step.");
    }
    for (const step of manifest.data.steps) {
      const { path, line, title, detail, screenshot, test } = step;
      if (!sources.has(path) || !Number.isInteger(line) || line < 1 || !text(title) || !text(detail)) {
        throw new Error("Each walkthrough step needs a title, detail and a source line in the reviewed commit.");
      }
      const end = await lineCount(path);
      if (line > end) throw new Error("The walkthrough line is outside " + path + ".");
      if (screenshot !== undefined) {
        if (typeof screenshot !== "string" || !/^[\w.-]+\.png$/i.test(screenshot)) {
          throw new Error("Store each PNG screenshot beside the walkthrough JSON.");
        }
        const asset = join(dirname(manifest.path), screenshot);
        if (!(await lstat(asset)).isFile()) throw new Error("Use a regular PNG screenshot for " + title + ".");
        recordings.set(screenshot, asset);
      }
      let testLink;
      if (test) {
        if (!sources.has(test.path) || !Number.isInteger(test.line) || test.line < 1 ||
          test.line > await lineCount(test.path) || !text(test.assertion)) {
          throw new Error("Each walkthrough test needs an assertion and a reviewed test line.");
        }
        testLink = { label: basename(test.path), path: test.path, line: test.line, assertion: test.assertion };
      }
      frames.get(layerFor(path)).push({
        name: title, detail, screenshot, evidence: testLink ? [testLink] : [],
        functions: [fileTarget(path, line, basename(path), detail, end)],
      });
    }
  }

  for (const file of files) {
    const path = file.filename;
    if (!sources.has(path)) continue;
    const layer = frames.get(layerFor(path));
    if (layer.some(({ functions }) => functions.some((fn) => fn.path === path))) continue;
    const line = diffLines(file.patch).find((row) => row.side === "RIGHT" && row.changed)?.line ?? 1;
    const detail = "Inspect the reviewed source and its diff.";
    layer.push({ name: path, detail, functions: [fileTarget(path, line, basename(path), detail, line + 8)] });
  }

  return {
    recordings,
    walkthrough: {
      repository, number, behavior, head: pr.head, steps: [],
      evidenceStatus: forThisPR && !hasManifest
        ? "Saved evidence refers to an earlier revision."
        : hasManifest ? "" : "No storyboard evidence is attached to this revision.",
      layers: sections.filter(({ id }) => frames.get(id).length).map(({ id, name }) => ({
        id, name, detail: id === "tests" ? "Changed test files" : "Review the affected files",
        frames: frames.get(id),
        files: Array.from(new Map(frames.get(id).flatMap(({ functions }) =>
          functions.map((fn) => [fn.path, fn]))).values()),
      })),
    },
  };
}
