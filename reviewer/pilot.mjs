import { searchCases } from "./search-cases.mjs";

export const pilot = {
  repository: "lycho33/Terminology",
  number: 12,
  head: "4e46487b8b6bb1ab3a2c306dd195d842affd1839",
  behavior: "Find a term by part of its name, then open its details.",
  intent: "A search fragment finds candidates. Selecting a full name opens the existing detail view.",
  edgeCases: searchCases,
  test: {
    path: "frontend/e2e/search.spec.mjs",
    line: 11,
    label: "Partial search trims input, ignores case, and selects a matching term",
  },
  layers: [
    {
      id: "frontend",
      name: "Frontend",
      detail: "Form → request → results → term details",
      files: [
        { path: "frontend/src/terms/Term.tsx", line: 21, name: "Search form and result cards" },
        { path: "frontend/src/provider.tsx", line: 12, name: "Submitted search and selected term" },
        { path: "frontend/src/hooks.tsx", line: 29, name: "Search query and cache" },
        { path: "frontend/src/actions.tsx", line: 11, name: "HTTP request" },
      ],
    },
    {
      id: "api",
      name: "API",
      detail: "Search request → term query",
      files: [{ path: "api/main.py", line: 64, name: "FastAPI search route" }],
    },
    {
      id: "data",
      name: "Neo4j",
      detail: "Query adapter → graph records",
      files: [{ path: "api/database.py", line: 11, name: "Neo4j query adapter" }],
    },
  ],
  steps: [
    {
      id: "type",
      label: "Type a fragment",
      layer: "frontend",
      path: "frontend/src/terms/Term.tsx",
      line: 16,
      note: "Type base or any other text in the running app. The form keeps the raw input in local state.",
    },
    {
      id: "submit",
      label: "Submit search",
      layer: "frontend",
      path: "frontend/src/actions.tsx",
      line: 17,
      note: "The form trims the submitted text and the HTTP action encodes it as the search query.",
    },
    {
      id: "match",
      label: "Read matches",
      layer: "api",
      path: "api/main.py",
      line: 70,
      note: "The route passes the text as a parameter. Neo4j returns the names that contain it, ignoring case.",
    },
    {
      id: "open",
      label: "Open a term",
      layer: "frontend",
      path: "frontend/src/terms/Term.tsx",
      line: 496,
      note: "The selected full name becomes the input to the detail lookup. The search results close.",
    },
  ],
};
