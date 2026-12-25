import { readFile } from "node:fs/promises";

export const componentIds = [
  "form",
  "context",
  "query",
  "action",
  "api",
  "driver",
  "db",
];
const groups = new Set(["Main behavior", "Edge cases"]);
const tones = new Set(["normal", "error", "success", "warning"]);
const motionKinds = new Set(["normal", "error", "success", "blocked"]);
const isText = (value) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 5000;
const isNode = (value) => componentIds.includes(value);
const sourceTest = (path) =>
  /(?:^|\/)(?:tests?|__tests__|e2e)\/|\.(?:test|spec)\./.test(path);

function requireValue(condition, message) {
  if (!condition) throw new Error("Architecture walkthrough: " + message);
}

// A source walkthrough is evidence at one PR head, never an executable script or live trace.
export async function validateArchitecture(
  architecture,
  { sources, lineCount },
) {
  requireValue(architecture?.version === 1, "use version 1.");
  requireValue(
    Array.isArray(architecture.behaviors) &&
      architecture.behaviors.length > 0 &&
      architecture.behaviors.length <= 100,
    "provide 1–100 behaviors.",
  );
  const counts = new Map();
  async function source(ref, test = false) {
    requireValue(
      ref && sources.has(ref.file),
      "source must exist in the reviewed workspace.",
    );
    requireValue(
      !test || sourceTest(ref.file),
      "behavior evidence must point to a test file.",
    );
    if (!counts.has(ref.file)) counts.set(ref.file, await lineCount(ref.file));
    requireValue(
      Number.isInteger(ref.start) &&
        Number.isInteger(ref.end) &&
        ref.start >= 1 &&
        ref.end >= ref.start &&
        ref.end <= counts.get(ref.file),
      "source range is outside " + ref.file + ".",
    );
  }
  const ids = new Set();
  for (const behavior of architecture.behaviors) {
    requireValue(
      isText(behavior.id) && !ids.has(behavior.id),
      "behavior IDs must be nonempty and unique.",
    );
    ids.add(behavior.id);
    requireValue(
      groups.has(behavior.group) &&
        isText(behavior.name) &&
        isText(behavior.kind) &&
        isText(behavior.assertion),
      "each behavior needs a group, name, evidence kind, and assertion.",
    );
    requireValue(
      behavior.records === undefined || typeof behavior.records === "string",
      "example records must be text.",
    );
    requireValue(
      behavior.components === undefined ||
        (behavior.components &&
          typeof behavior.components === "object" &&
          Object.entries(behavior.components).every(
            ([id, value]) =>
              isNode(id) && value && isText(value.label) && isText(value.code),
          )),
      "component labels need a known ID, label, and code name.",
    );
    await source(behavior.test, true);
    requireValue(
      Array.isArray(behavior.flow) &&
        behavior.flow.length > 0 &&
        behavior.flow.length <= 100,
      "each behavior needs 1–100 steps.",
    );
    for (const step of behavior.flow) {
      requireValue(
        isNode(step.node) &&
          [
            "label",
            "where",
            "title",
            "text",
            "before",
            "after",
            "change",
          ].every((key) => isText(step[key])),
        "each step needs a component, labels, explanation, and before/after values.",
      );
      await source(step);
      requireValue(
        step.values &&
          componentIds.every((id) => typeof step.values[id] === "string"),
        "provide a value for every component at each step.",
      );
      requireValue(
        Object.keys(step.values).every(isNode),
        "unknown component value.",
      );
      requireValue(
        Array.isArray(step.edges) &&
          step.edges.every(
            (edge) =>
              Array.isArray(edge) && edge.length === 2 && edge.every(isNode),
          ),
        "step edges must connect known components.",
      );
      const visual = step.visual;
      if (!visual) continue;
      requireValue(
        isText(visual.message) && tones.has(visual.tone),
        "visual needs a status message and tone.",
      );
      requireValue(
        !visual.nodes ||
          (typeof visual.nodes === "object" &&
            Object.entries(visual.nodes).every(
              ([id, label]) => isNode(id) && isText(label),
            )),
        "invalid component status.",
      );
      for (const list of ["failed", "muted", "restored"])
        requireValue(
          visual[list] === undefined ||
            (Array.isArray(visual[list]) && visual[list].every(isNode)),
          "invalid " + list + " components.",
        );
      requireValue(
        visual.breakLink === undefined ||
          (Array.isArray(visual.breakLink) &&
            visual.breakLink.length === 2 &&
            visual.breakLink.every(isNode)),
        "invalid broken link.",
      );
      requireValue(
        visual.dbOffline === undefined || typeof visual.dbOffline === "boolean",
        "dbOffline must be a boolean.",
      );
      requireValue(
        Array.isArray(visual.motions) &&
          visual.motions.length <= 20 &&
          visual.motions.every(
            (m) =>
              isNode(m.from) &&
              isNode(m.to) &&
              isText(m.label) &&
              m.label.length <= 24 &&
              motionKinds.has(m.kind),
          ),
        "invalid packet motion.",
      );
      requireValue(
        !visual.motions.some((m) => m.kind === "blocked") || visual.breakLink,
        "a blocked packet needs a broken link.",
      );
    }
  }
  return architecture;
}

export async function architectureForReview({
  number,
  head,
  pilot,
  hasPilot,
  manifest,
  sources,
  lineCount,
}) {
  let architecture;
  if (hasPilot)
    architecture = JSON.parse(
      await readFile(
        new URL("./examples/search-architecture.json", import.meta.url),
        "utf8",
      ),
    );
  else if (manifest?.data.number === number && manifest.data.head === head)
    architecture = manifest.data.architecture;
  if (!architecture)
    return {
      architecture: null,
      architectureStatus:
        manifest?.data.number === number && manifest.data.head !== head
          ? "Behavior evidence belongs to an earlier revision. Attach a walkthrough for the current head."
          : "No behavior walkthrough is attached to this revision. Open the source workspace to inspect its changed files and tests.",
    };
  // The pilot gate is checked by the caller, but keep its revision constraint local too.
  requireValue(
    !hasPilot || (number === pilot.number && head === pilot.head),
    "pilot revision does not match.",
  );
  return {
    architecture: await validateArchitecture(architecture, {
      sources,
      lineCount,
    }),
    architectureStatus: "",
  };
}
