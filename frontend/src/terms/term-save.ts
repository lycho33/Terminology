import type { DiagramDraft } from "./svg-preview";
import type { CreateTermInput, Term } from "./types";

export function canSaveDiagram(draft: DiagramDraft, acceptedOriginal = false): boolean {
  return !draft.error && (!draft.preview?.omittedElements.length || acceptedOriginal);
}

export function buildCreateTermInput(
  name: string,
  definition: string,
  diagram: string,
): CreateTermInput {
  return {
    name: name.trim(),
    definition: definition.trim() || undefined,
    diagram: diagram || undefined,
  };
}

type TermFields = { name: string; definition: string };

export function planTermUpdate(
  original: TermFields,
  draft: TermFields,
  changedDiagram?: DiagramDraft,
) {
  const newTerm = draft.name.trim();
  const definition = draft.definition.trim();

  // Reading the SVG back can only confirm a write that changed nothing else.
  if (
    changedDiagram?.preview &&
    newTerm === original.name &&
    definition === original.definition.trim()
  ) {
    return { kind: "svg-only", source: changedDiagram.source } as const;
  }

  // An empty string clears a field. An omitted diagram leaves it unchanged.
  return {
    kind: "term",
    input: { term: original.name, newTerm, definition, diagram: changedDiagram?.source },
  } as const;
}

export function compareSavedSvg(source: string, stored: Term) {
  if (stored.diagram === source) return { status: "confirmed" } as const;
  if (!stored.diagram) return { status: "missing" } as const;
  return { status: "conflict", stored } as const;
}
