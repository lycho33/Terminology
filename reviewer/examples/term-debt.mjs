// Manual review of selected PR #19 changes. Only these ranges can supply evidence.
export const revision = {
  number: 19,
  base: "52627a70141dd599a814ddc3fbe8c26a58e058e9",
  head: "23232020e98339665e1cb736980f45f4c745cab9",
};
export const skills = {
  separation: {
    name: "Separation of concerns",
    description:
      "Give each component one clear task. Keep business rules independent of infrastructure.",
    coverage: "Selected examples checked",
  },
  duplication: {
    name: "Duplication",
    description: "Find one rule that must be changed in multiple places.",
    coverage: "Selected examples checked",
  },
  reading: {
    name: "Human readability",
    description:
      "Make it clear what the code does and what a caller needs to know.",
    coverage: "Selected examples checked",
  },
  dead: {
    name: "Dead code",
    description: "Identify unused code and check callers before removing it.",
    coverage: "Skipped",
  },
  over: {
    name: "Overengineering",
    description:
      "Find layers or abstractions that add work without a clear benefit.",
    coverage: "Skipped",
  },
  docs: {
    name: "Documentation debt",
    description:
      "Find missing, incorrect or outdated instructions by checking them against the code.",
    coverage: "Outside this review",
  },
};
export const findings = {
  consent: {
    title: "Separate save permission from the browser event",
    area: "Term form",
    node: "form",
    tags: {
      separation:
        "The form reads the button choice. The pure function checks the draft and that choice without reading the browser event.",
    },
    status: "resolved",
    label: "Save permission",
    purpose: "Separate the save rule from browser events",
    before: [
      [
        "canSaveDiagram",
        "Read the submit button from the browser event and decide if saving is allowed.",
      ],
    ],
    after: [
      ["isOriginalSvgSubmit", "Read the browser event."],
      [
        "canSaveDiagram",
        "Pure function · Decide from the draft and a yes or no value.",
      ],
    ],
    note: "The create and update forms share this rule in Term.tsx at lines 118 and 330.",
    evidence:
      "The test checks four cases. A partial preview needs explicit consent. An invalid draft fails even with consent.",
  },
  save: {
    title: "Extract the update decision from the form",
    area: "Term form",
    node: "form",
    tags: {
      separation:
        "The pure function planTermUpdate chooses the request. The form sends it.",
      reading:
        "The submit handler now branches on plan.kind. The reader can see the two save paths without tracing three comparisons.",
    },
    status: "resolved",
    label: "Update choice",
    purpose: "Move the save decision into a pure function",
    before: [
      ["handleSubmit", "Compare text, choose an update and start the save."],
    ],
    after: [
      ["planTermUpdate", "Pure function · Choose the update."],
      ["handleSubmit", "Start the selected save."],
    ],
    note: "Only an edit that changes the diagram alone can use the diagram recovery path.",
    evidence:
      "The test checks the diagram-only path and two mixed edits. A name or definition change requires a full update.",
  },
  query: {
    title: "Move the database query out of the endpoint",
    area: "API",
    node: "api",
    tags: {
      separation:
        "The endpoint handles HTTP responses. The store owns the database query and its parameters.",
    },
    status: "resolved",
    label: "Database query",
    purpose: "Separate database access from HTTP handling",
    before: [
      [
        "update_term",
        "Build the query, bind values and handle the HTTP response.",
      ],
    ],
    after: [
      ["update_term", "Translate the result into an HTTP response."],
      ["term_store.update_by_name", "Own the query and its parameters."],
    ],
    note: "This cleanup narrows the endpoint’s job. The store still writes to the database.",
    evidence:
      "The test checks both normalized names and the diagram passed to a mock database driver. It does not execute the database query.",
  },
  type: {
    title: "Move the update type out of the hooks module",
    area: "Hook, context, action",
    node: "hook",
    tags: {
      separation:
        "The shared type describes the input. The action and context can now use it without importing the hooks module.",
    },
    status: "resolved",
    label: "Update input",
    purpose: "Share the update type without importing the hooks module",
    before: [
      ["hooks.tsx", "Define UpdateTermInput."],
      ["Actions and context", "Import the type from hooks."],
    ],
    after: [
      ["terms/types.tsx", "Define the shared input type."],
      ["Hooks, actions and context", "Read the type from the shared module."],
    ],
    note: "This change removes two circular type imports. Type-only imports do not run in the browser.",
    evidence:
      "The hooks module imports actions and context. Both previously imported UpdateTermInput from hooks. Select each component to check its import.",
  },
  name: {
    title: "Replace repeated name formatting with one rule",
    area: "API",
    node: "api",
    tags: {
      duplication:
        "Create and update each called capitalize() directly. Both now use canonical_term_name, so the rule can change in one place.",
      separation:
        "The pure function takes a name and returns the formatted name. It needs no HTTP request or database connection.",
    },
    status: "resolved",
    label: "Name rule",
    purpose: "Share one pure function for formatting term names",
    before: [
      ["create_term", "Format the incoming name."],
      ["update_term", "Repeat the rule for the current and new names."],
    ],
    after: [
      ["create_term + update_term", "Both call the same rule."],
      ["canonical_term_name", "Pure function · Format each name."],
    ],
    note: "The database lookup also uses this function in api/main.py at line 72.",
    evidence:
      "The test checks both normalized names and the diagram passed to a mock database driver. It does not execute the database query.",
  },
  rename: {
    title: "Name the button handler after its task",
    area: "Term form",
    node: "form",
    tags: {
      reading:
        "The button binding now tells the reader what opens without requiring a jump to the handler.",
      separation:
        "The new name matches the existing task of opening the create form. The handler’s responsibilities stayed the same.",
    },
    status: "resolved",
    label: "Button name",
    purpose: "Match the handler name to the action",
    before: [
      [
        "handleSubmitClick",
        "The name suggests a submission. The handler opens the create form.",
      ],
    ],
    after: [
      [
        "handleOpenCreateTermForm",
        "The name identifies the action and the form it opens.",
      ],
    ],
    note: "The search form owns this button. The rename changes no request or database operation.",
    evidence:
      "The button still opens the create form. Compare the two handler bodies and the button bindings. This is a source check.",
  },
  conflict: {
    title: "Two handlers still define the same error response",
    area: "API",
    node: "api",
    status: "remaining",
    tags: {
      duplication:
        "The create and update handlers still repeat the same conflict response. Changing its wording requires two edits.",
    },
    label: "Name conflict",
    purpose: "Two handlers still define one error response",
    before: [
      ["create_term", "Map a constraint error to HTTP 409."],
      ["update_term", "Repeat the same mapping."],
    ],
    after: [
      ["create_term", "Keep the mapping."],
      ["update_term", "Keep the same mapping."],
    ],
    note: "Error handling belongs in the endpoint. The duplicated response is the concern.",
    evidence:
      "One test loops over create and update. Both must return 409 and the same public error details. The driver error is simulated.",
  },
};
const before = (file, start, end, label) => ({
  file,
  start,
  end,
  label,
  side: "before",
});
const after = (file, start, end, label) => ({
  file,
  start,
  end,
  label,
  side: "after",
});
export const comparisons = {
  rename: [
    before("frontend/src/terms/Term.tsx", 42, 47, "Original name"),
    before("frontend/src/terms/Term.tsx", 66, 71, "Button binding"),
    after("frontend/src/terms/Term.tsx", 48, 53, "Revised name"),
    after("frontend/src/terms/Term.tsx", 72, 77, "Button binding"),
  ],
  consent: [
    before(
      "frontend/src/terms/svg-preview.ts",
      73,
      77,
      "Decision and browser event",
    ),
    after("frontend/src/terms/svg-preview.ts", 73, 76, "Browser event"),
    after("frontend/src/terms/term-save.ts", 4, 6, "Pure save rule"),
    after("frontend/src/terms/Term.tsx", 118, 118, "Create form"),
    after("frontend/src/terms/Term.tsx", 330, 332, "Update form"),
  ],
  save: [
    before("frontend/src/terms/Term.tsx", 332, 348, "Decision and submission"),
    after("frontend/src/terms/term-save.ts", 22, 44, "Pure update rule"),
    after("frontend/src/terms/Term.tsx", 334, 346, "Form submission"),
  ],
  name: [
    before("api/main.py", 97, 101, "Create endpoint"),
    before("api/main.py", 136, 143, "Update endpoint"),
    after("api/models.py", 6, 8, "Shared rule"),
    after("api/main.py", 80, 84, "Create endpoint"),
    after("api/main.py", 103, 109, "Update endpoint"),
  ],
  query: [
    before("api/main.py", 127, 144, "Endpoint with embedded query"),
    after("api/main.py", 103, 109, "Endpoint"),
    after("api/term_store.py", 49, 72, "Database store"),
  ],
  conflict: [
    before("api/main.py", 111, 114, "Create endpoint"),
    before("api/main.py", 145, 148, "Update endpoint"),
    after("api/main.py", 87, 90, "Create endpoint"),
    after("api/main.py", 110, 113, "Update endpoint"),
  ],
  hook: [
    before("frontend/src/hooks.tsx", 7, 14, "Dependencies"),
    before("frontend/src/hooks.tsx", 43, 49, "Local type"),
    after("frontend/src/terms/types.tsx", 8, 14, "Shared type"),
    after("frontend/src/hooks.tsx", 15, 15, "Hook import"),
  ],
  context: [
    before("frontend/src/context.tsx", 3, 3, "Context import"),
    after("frontend/src/context.tsx", 3, 3, "Context import"),
    after("frontend/src/terms/types.tsx", 8, 14, "Shared type"),
  ],
  action: [
    before("frontend/src/actions.tsx", 2, 2, "Action import"),
    after("frontend/src/actions.tsx", 2, 2, "Action import"),
    after("frontend/src/terms/types.tsx", 8, 14, "Shared type"),
  ],
};
const renameTest = after(
  "tests/test_api.py",
  131,
  151,
  "Rename with a mock driver",
);
export const tests = {
  name: renameTest,
  query: renameTest,
  conflict: after("tests/test_api.py", 153, 169, "Duplicate names"),
  consent: after(
    "frontend/tests/term-save.test.mjs",
    26,
    32,
    "Save permission",
  ),
  save: after("frontend/tests/term-save.test.mjs", 34, 48, "Update choice"),
};
