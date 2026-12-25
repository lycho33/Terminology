import DOMPurify from "dompurify";

const svgNamespace = "http://www.w3.org/2000/svg";
const svgOpening = /^(?:\s|<!--[\s\S]*?-->|<\?xml[\s\S]*?\?>)*(?:<!DOCTYPE\s+svg\b|<(?:[\w.-]+:)?svg(?=[\s/>]|$))/i;
const svgSizeLimit = 100_000;
export const saveOriginalSvg = "save-original-svg";

type SvgPreview = {
  image: string;
  omittedElements: string[];
};

export type DiagramDraft = {
  source: string;
  preview: SvgPreview | null;
  error: string;
};

function countElements(root: Element) {
  const counts = new Map<string, number>();
  for (const { localName } of root.querySelectorAll("*")) {
    counts.set(localName, (counts.get(localName) ?? 0) + 1);
  }
  return counts;
}

export function readDiagramDraft(source: string): DiagramDraft {
  if (!svgOpening.test(source)) {
    return { source: source.trim(), preview: null, error: "" };
  }

  const invalid = {
    source,
    preview: null,
    error: "Use complete SVG with an SVG namespace, no document type, and at most 100,000 characters.",
  };
  if (source.length > svgSizeLimit || /<!DOCTYPE\b/i.test(source) || !DOMPurify.isSupported) {
    return invalid;
  }

  // Work on a detached document. The original source remains available for saving.
  const document = new DOMParser().parseFromString(source.trim(), "image/svg+xml");
  const svg = document.documentElement;
  if (svg.localName !== "svg" || svg.namespaceURI !== svgNamespace || document.querySelector("parsererror")) {
    return invalid;
  }

  const before = countElements(svg);
  try {
    DOMPurify.sanitize(svg, {
      IN_PLACE: true,
      USE_PROFILES: { svg: true, svgFilters: true },
    });
  } catch {
    return invalid;
  }

  const after = countElements(svg);
  const omittedElements = Array.from(before)
    .filter(([name, count]) => (after.get(name) ?? 0) < count)
    .map(([name]) => name);
  const image = new XMLSerializer().serializeToString(svg);
  return {
    source,
    preview: {
      image: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(image),
      omittedElements,
    },
    error: "",
  };
}

export function canSaveDiagram(draft: DiagramDraft, event?: Event): boolean {
  const acceptedOriginal = event instanceof SubmitEvent &&
    event.submitter?.getAttribute("value") === saveOriginalSvg;
  return !draft.error && (!draft.preview?.omittedElements.length || acceptedOriginal);
}
