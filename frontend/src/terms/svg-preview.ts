import type { FormEvent } from "react";
import DOMPurify from "dompurify";

const svgNamespace = "http://www.w3.org/2000/svg";
const svgOpening = /^(?:\s|<!--[\s\S]*?-->|<\?xml[\s\S]*?\?>)*(?:<!DOCTYPE\s+svg\b|<(?:[\w.-]+:)?svg(?=[\s/>]|$))/i;

export function isSvgSource(value: string) {
  return svgOpening.test(value);
}

export function diagramValue(value: string) {
  return isSvgSource(value) ? value : value.trim();
}

export type SvgPreview = { image: string; omittedElements: string[] };

export function svgPreview(value: string): SvgPreview | null {
  if (!isSvgSource(value) || value.length > 100_000 || /<!DOCTYPE\b/i.test(value)) {
    return null;
  }

  const parsed = new DOMParser().parseFromString(value.trim(), "image/svg+xml");
  const svg = parsed.documentElement;
  if (parsed.querySelector("parsererror") || svg.localName !== "svg" || svg.namespaceURI !== svgNamespace) {
    return null;
  }

  const tagCounts = (root: Element) => {
    const counts = new Map<string, number>();
    for (const node of root.querySelectorAll("*")) {
      counts.set(node.localName, (counts.get(node.localName) ?? 0) + 1);
    }
    return counts;
  };
  const before = tagCounts(svg);
  try {
    DOMPurify.sanitize(svg, {
      IN_PLACE: true,
      USE_PROFILES: { svg: true, svgFilters: true },
    });
  } catch {
    return null;
  }
  const after = tagCounts(svg);
  const omittedElements = [...before.keys()].filter((tag) =>
    (before.get(tag) ?? 0) > (after.get(tag) ?? 0));
  const image = new XMLSerializer().serializeToString(svg);
  return { image: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(image), omittedElements };
}

export const saveOriginal = "save-original-svg";

export function acceptsDiagramPreview(event: FormEvent<HTMLFormElement>, preview: SvgPreview | null) {
  const submitter = (event.nativeEvent as SubmitEvent).submitter;
  return !preview?.omittedElements.length || submitter?.getAttribute("value") === saveOriginal;
}
