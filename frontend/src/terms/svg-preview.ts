import DOMPurify from "dompurify";

const svgNamespace = "http://www.w3.org/2000/svg";
const svgOpening = /^(?:\s|<!--[\s\S]*?-->|<\?xml[\s\S]*?\?>)*(?:<!DOCTYPE\s+svg\b|<(?:[\w.-]+:)?svg(?=[\s/>]|$))/i;

export function isSvgSource(value: string) {
  return svgOpening.test(value);
}

export function diagramValue(value: string) {
  return isSvgSource(value) ? value : value.trim();
}

export function svgPreview(value: string) {
  if (!isSvgSource(value) || value.length > 100_000 || /<!DOCTYPE\b/i.test(value)) {
    return null;
  }

  const parsed = new DOMParser().parseFromString(value.trim(), "image/svg+xml");
  const svg = parsed.documentElement;
  if (parsed.querySelector("parsererror") || svg.localName !== "svg" || svg.namespaceURI !== svgNamespace) {
    return null;
  }

  DOMPurify.sanitize(svg, {
    IN_PLACE: true,
    USE_PROFILES: { svg: true, svgFilters: true },
  });
  const image = new XMLSerializer().serializeToString(svg);
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(image);
}
