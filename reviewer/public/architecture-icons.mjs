// Small system symbols built from SVG primitives. No network or icon runtime is needed.
const drawings = {
  "panel-top": [
    ["rect", { x: 3, y: 4, width: 18, height: 16, rx: 2 }],
    ["path", { d: "M3 9h18" }],
  ],
  layers: [["path", { d: "m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" }]],
  network: [
    ["rect", { x: 8, y: 2, width: 8, height: 6, rx: 1 }],
    ["rect", { x: 2, y: 16, width: 7, height: 6, rx: 1 }],
    ["rect", { x: 15, y: 16, width: 7, height: 6, rx: 1 }],
    ["path", { d: "M12 8v4H5v4m7-4h7v4" }],
  ],
  braces: [["path", { d: "M9 3H7v7l-3 2 3 2v7h2m6-18h2v7l3 2-3 2v7h-2" }]],
  server: [
    ["rect", { x: 3, y: 3, width: 18, height: 7, rx: 2 }],
    ["rect", { x: 3, y: 14, width: 18, height: 7, rx: 2 }],
    ["path", { d: "M7 6h1m-1 11h1" }],
  ],
  cable: [
    [
      "path",
      {
        d: "M5 2v5m-2-5v5m-1 0h4v4H2zm2 4v4a5 5 0 0 0 10 0V9m0 0h4V5h-4zm1-4V2m2 3V2",
      },
    ],
  ],
  database: [
    ["ellipse", { cx: 12, cy: 5, rx: 9, ry: 3 }],
    ["path", { d: "M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0" }],
  ],
};

export function renderArchitectureIcons(root) {
  for (const placeholder of root.querySelectorAll("[data-lucide]")) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [key, value] of Object.entries({
      viewBox: "0 0 24 24",
      width: 16,
      height: 16,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.5,
      "aria-hidden": "true",
    }))
      svg.setAttribute(key, value);
    for (const [tag, attributes] of drawings[placeholder.dataset.lucide] ??
      []) {
      const shape = document.createElementNS(svg.namespaceURI, tag);
      for (const [key, value] of Object.entries(attributes))
        shape.setAttribute(key, value);
      svg.append(shape);
    }
    placeholder.replaceWith(svg);
  }
}
