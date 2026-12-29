import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCreateTermInput,
  canSaveDiagram,
  compareSavedSvg,
  planTermUpdate,
} from "../src/terms/term-save.ts";

const original = { name: "Graph", definition: "Nodes" };
const svg = {
  source: "  <svg/>  ",
  preview: { image: "preview", omittedElements: [] },
  error: "",
};

test("creation trims text, omits blank optional fields, and keeps SVG source intact", () => {
  assert.deepEqual(buildCreateTermInput(" Graph ", "  ", ""), {
    name: "Graph", definition: undefined, diagram: undefined,
  });
  assert.deepEqual(buildCreateTermInput(" Graph ", " Nodes ", svg.source), {
    ...original, diagram: svg.source,
  });
});

test("only an explicit choice permits an incomplete preview, never an invalid draft", () => {
  const partial = { ...svg, preview: { ...svg.preview, omittedElements: ["foreignObject"] } };
  assert.equal(canSaveDiagram(svg), true);
  assert.equal(canSaveDiagram(partial), false);
  assert.equal(canSaveDiagram(partial, true), true);
  assert.equal(canSaveDiagram({ ...svg, preview: null, error: "Invalid" }, true), false);
});

test("only an SVG edit with unchanged text uses the recoverable save", () => {
  const draft = { name: " Graph ", definition: " Nodes " };
  assert.deepEqual(planTermUpdate(original, draft, svg), {
    kind: "svg-only", source: svg.source,
  });
  for (const fields of [{ ...draft, name: " Tree " }, { ...draft, definition: " Edges " }]) {
    assert.deepEqual(planTermUpdate(original, fields, svg), {
      kind: "term",
      input: {
        term: "Graph", newTerm: fields.name.trim(),
        definition: fields.definition.trim(), diagram: svg.source,
      },
    });
  }
});

test("an unchanged diagram is omitted, while empty text clears the saved fields", () => {
  const draft = { name: "Graph", definition: "  " };
  const cleared = { source: "", preview: null, error: "" };
  const input = { term: "Graph", newTerm: "Graph", definition: "" };
  assert.deepEqual(planTermUpdate(original, draft), {
    kind: "term", input: { ...input, diagram: undefined },
  });
  assert.deepEqual(planTermUpdate(original, draft, cleared), {
    kind: "term", input: { ...input, diagram: "" },
  });
});

test("confirmation compares exact SVG source and keeps the stored term for conflicts", () => {
  const stored = { ...original, id: "1", diagram: svg.source };
  assert.deepEqual(compareSavedSvg(svg.source, stored), { status: "confirmed" });
  assert.deepEqual(compareSavedSvg(svg.source.trim(), stored), { status: "conflict", stored });
  for (const diagram of [null, "", undefined]) {
    assert.deepEqual(compareSavedSvg(svg.source, { ...stored, diagram }), { status: "missing" });
  }
});
