import { mountArchitecture } from "./architecture.mjs";
import { mountDebt } from "./debt.mjs";
const byId = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const playback = params.get("view") !== "live";
const selectedPR = params.get("pr");
const modeParams = new URLSearchParams(location.search);
if (playback) modeParams.set("view", "live");
else modeParams.delete("view");
byId("review-mode").href = "/" + (modeParams.size ? "?" + modeParams : "");
byId("review-mode").textContent = playback ? "Live app review" : "Architecture and recordings";
let codeWorkspace;
const state = {
  review: null,
  frame: null,
  layer: null,
  file: null,
  source: null,
  live: null,
  editing: false,
  fullFile: false,
  editDrafts: new Map(),
  comment: null,
  sourceRequest: 0,
};
const layerButtons = new Map();

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function reviewURL(path) {
  const url = new URL(path, location.origin);
  if (selectedPR) url.searchParams.set("pr", selectedPR);
  return url;
}

async function request(path, data) {
  const response = await fetch(reviewURL(path), data === undefined ? undefined : {
    method: "POST",
    headers: { "content-type": "application/json", "x-review-token": state.review.token },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function status(text, url) {
  const slot = byId("status");
  slot.textContent = text;
  if (url) {
    const urlObject = new URL(url);
    if (urlObject.origin !== "https://github.com") return;
    const link = element("a", "Open on GitHub");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    slot.append(" ", link);
  }
}

function button(text, className, callback) {
  const node = element("button", text, className);
  node.type = "button";
  node.addEventListener("click", callback);
  return node;
}

function prLocation(number) {
  const url = new URL(location.href);
  url.searchParams.set("pr", number);
  url.hash = "";
  return url.href;
}

byId("choose-pr").addEventListener("click", async () => {
  const picker = byId("pr-picker");
  const message = byId("pr-picker-status");
  const list = byId("pr-picker-list");
  message.textContent = "Loading open pull requests…";
  list.replaceChildren();
  picker.showModal();
  try {
    const pulls = await request("/api/pull-requests");
    message.textContent = pulls.length ? "" : "There are no open pull requests.";
    list.replaceChildren(...pulls.map(({ number, title }) => {
      const row = element("li");
      const link = element("a", "#" + number + " " + title);
      link.href = prLocation(number);
      row.append(link);
      return row;
    }));
  } catch {
    message.textContent = "The list is unavailable. You can still enter a PR number.";
  }
});
byId("close-pr-picker").addEventListener("click", () => byId("pr-picker").close());
byId("pr-picker-form").addEventListener("submit", (event) => {
  event.preventDefault();
  location.assign(prLocation(byId("pr-number").value));
});

function changed(path) {
  return state.review.changedFiles.includes(path);
}

function renderNavigation() {
  for (const [id, node] of layerButtons) {
    if (id === state.layer.id) node.setAttribute("aria-current", "location");
    else node.removeAttribute("aria-current");
  }
}

const storyList = byId("storyboard");
let storyFrames = [];
let storyControls = [];

function workflowFor(layer) {
  if (layer.frames) return layer.frames;
  const { layers } = state.review.pilot;
  const [frontend, api, data] = layers;
  const [terms, provider, hooks, actions] = frontend.files.map(({ path }) => path);
  const [route] = api.files.map(({ path }) => path);
  const [database] = data.files.map(({ path }) => path);
  const scope = (name, path, start, end, line, detail) => ({ name, path, start, end, line, detail });
  const frame = (name, detail, event, ...functions) => ({ name, detail, event, functions });

  const searchRoute = (line, detail) => scope("search_terms", route, 64, 77, line, detail);
  const queryRows = (line, detail) => scope("query_rows", database, 12, 16, line, detail);
  if (layer.id === "frontend") {
    return [
      frame("Type a fragment", "Type base in the search field.", "type",
        scope("handleChange", terms, 16, 19, 17, "Store the text in local form state and clear the validation message.")),
      frame("Submit search", "Select Search to send the fragment.", "submit",
        scope("handleSearchSubmit", terms, 21, 35, 25, "Trim the text and store it as the submitted search."),
        scope("TermProvider", provider, 12, 25, 25, "Pass the submitted search text to the query hook."),
        scope("useSearchTerm", hooks, 29, 39, 34, "Key the query by the fragment and call searchTerms."),
        scope("searchTerms", actions, 11, 46, 17, "Send the fragment as the q parameter and check the response.")),
      frame("Show matching terms", "Look for Graph database in the results.", "match",
        scope("TermsList", terms, 437, 490, 485, "Render one card for each result when the query succeeds.")),
      frame("Open a term", "Select Graph database to see its definition.", "open",
        scope("handleClick", terms, 492, 499, 497, "Select the full term name and clear the search results."),
        scope("useFetchTerm", hooks, 18, 27, 23, "Use the selected name to fetch its details."),
        scope("getTerm", actions, 49, 59, 51, "Send a detail request for the full name.")),
    ];
  }
  if (layer.id === "api") {
    return [
      frame("Receive the search request", "Select Search to send a GET request with q=base.", "submit",
        searchRoute(65, "FastAPI passes the q parameter and the database driver to search_terms.")),
      frame("Build the term query", "Compare the fragment with each term name.",
        null, searchRoute(70, "Match part of the name without regard to case.")),
      frame("Run the graph query", "Pass the query and its parameters to Neo4j.", null,
        queryRows(15, "The driver runs the parameterized query.")),
      frame("Return the results", "The live app shows the matching terms or an error.", "match",
        searchRoute(77, "Convert the rows to term records. Return HTTP 404 when there are no matches.")),
    ];
  }
  return [
    frame("Read graph records", "Select Search to run the graph query.", "submit",
      queryRows(15, "Pass the query and its parameters to the Neo4j driver.")),
    frame("Return rows to the API", "The app can show the match after the API sends the response.", "match",
      queryRows(16, "Convert the graph records to dictionaries for the API.")),
  ];
}

function selectFrame(index, fn = storyFrames[index].functions[0]) {
  return selectSourceFrame(storyFrames[index], fn);
}

function selectSourceFrame(frame, fn = frame.functions[0]) {
  const index = storyFrames.indexOf(frame);
  if (state.frame !== frame) {
    if (frame.architecture) {
      clip.pause();
      showStepEvidence(frame);
      showCaseEvidence("case-coverage", "case-coverage-list", []);
      showCaseGaps([]);
      byId("case-observation").hidden = true;
      byId("clip-origin").textContent = "Source-based architecture step. Use the recordings list to open captured app behavior.";
    } else {
      if (state.review.hasPilot && playback) showClip(frame);
      if (!state.review.hasPilot) showStepEvidence(frame);
    }
  }
  state.frame = frame;
  for (const [step, control] of storyControls.entries()) {
    if (step === index) control.setAttribute("aria-current", "step");
    else control.removeAttribute("aria-current");
  }
  byId("step-description").textContent = frame.detail;
  const controls = frame.functions.map((fn) => {
    const control = button(fn.name, "function-button", () => selectFunction(fn));
    control.setAttribute("aria-controls", codeWorkspace ? "ide-editor" : "code");
    return control;
  });
  byId("functions").replaceChildren(...controls);
  return selectFunction(fn);
}

function selectFunction(fn) {
  for (const [index, control] of Array.from(byId("functions").children).entries()) {
    control.setAttribute("aria-pressed", String(sameFunction(state.frame.functions[index], fn)));
  }
  return openFile(fn);
}

byId("frame-comment").addEventListener("click", () => {
  openComment({ kind: "overall", frame: state.frame.name });
});

function renderWorkflow(layer, moveFocus = false) {
  state.layer = layer;
  renderNavigation();
  const heading = byId("workflow-title");
  heading.textContent = layer.name + " workflow";
  byId("workflow").hidden = false;
  const steps = workflowFor(layer);
  const layerPaths = new Set(layer.files.map(({ path }) => path));
  const edgeCases = playback ? (state.review.pilot.edgeCases ?? [])
    .filter(({ layers }) => layers.includes(layer.id))
    .map((edge) => ({ ...edge, functions: edge.functions.toSorted((left, right) =>
      Number(layerPaths.has(right.path)) - Number(layerPaths.has(left.path))) })) : [];
  storyFrames = [...steps, ...edgeCases];
  storyControls = [];
  vim.back.length = vim.forward.length = 0;
  const items = storyFrames.map((frame, index) => {
    const item = element("li");
    const control = button("", "story-step", () => selectFrame(index));
    const number = element("span", String(index + 1), "step-number");
    number.setAttribute("aria-hidden", "true");
    if (index < steps.length) control.append(number);
    control.append(element("span", frame.name));
    const markers = [];
    if (frame.newCoverage?.length) markers.push(["New test coverage", "new-test-marker"]);
    if (frame.gaps?.length) markers.push(["Test gap", "test-gap-marker"]);
    if (markers.length) {
      control.setAttribute("aria-description", markers.map(([label]) => label).join(". "));
      for (const [label, className] of markers) {
        const marker = element("span", label, "coverage-marker " + className);
        marker.setAttribute("aria-hidden", "true");
        control.append(marker);
      }
    }
    control.setAttribute("aria-controls", codeWorkspace ? "ide-editor" : "code");
    storyControls.push(control);
    item.append(control);
    return item;
  });
  storyList.replaceChildren(...items.slice(0, steps.length));
  byId("edge-list").replaceChildren(...items.slice(steps.length));
  byId("edge-cases").hidden = !edgeCases.length;
  const addedCount = edgeCases.filter(({ newCoverage }) => newCoverage?.length).length;
  const gapCount = edgeCases.filter(({ gaps }) => gaps?.length).length;
  const { pr, pilot } = state.review;
  byId("coverage-summary").textContent = [
    addedCount + (addedCount === 1 ? " case" : " cases") + " with new test coverage",
    gapCount + (gapCount === 1 ? " case" : " cases") + " with a test gap",
    "PR #" + pilot.number + " at " + pr.head.slice(0, 7),
  ].join(" · ");
  const opening = selectFrame(0);
  if (moveFocus) {
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: playback ? "nearest" : "start" });
  }
  return opening;
}

const clip = byId("clip");
const clipCaptions = {
  type: "Enter base in the search field.",
  submit: "Start the search and watch the app wait for its response.",
  match: "See Graph database in the search results.",
  open: "Select Graph database to open its definition.",
};

function replayClip() {
  clip.currentTime = 0;
  // If autoplay is disabled, the native play control remains available.
  void clip.play().catch(() => {});
}

function showStepEvidence(frame) {
  const evidence = frame.evidence ?? [];
  const image = byId("step-screenshot");
  const hasScreenshot = Boolean(frame.screenshot);
  const panel = byId("clip-panel");
  panel.hidden = !playback && !hasScreenshot && !evidence.length;
  byId("clip").hidden = byId("replay-clip").hidden = true;
  byId("clip-title").textContent = frame.name;
  byId("clip-caption").textContent = frame.detail;
  byId("clip-origin").textContent = hasScreenshot
    ? "Screenshot attached to the reviewed revision."
    : "No screenshot is attached to this step.";
  image.hidden = !hasScreenshot;
  if (hasScreenshot) {
    image.src = reviewURL("/api/screenshot?" + new URLSearchParams({ file: frame.screenshot }));
    image.alt = frame.name;
  } else {
    image.removeAttribute("src");
  }
  showCaseEvidence("case-evidence", "case-tests", evidence);
}

function showClip(frame) {
  const id = frame.clip ?? frame.event ?? "submit";
  byId("clip-title").textContent = frame.name;
  byId("clip-caption").textContent = frame.recording ? frame.detail : clipCaptions[id];
  byId("clip-origin").textContent = frame.recording ?? "Recorded from the reviewed PR with a temporary test database.";
  byId("clip-error").hidden = true;
  byId("case-observation").textContent = frame.observation ?? "";
  byId("case-observation").hidden = !frame.observation;
  byId("replay-clip").hidden = clip.hidden = Boolean(frame.observation);
  showCaseEvidence("case-coverage", "case-coverage-list", frame.newCoverage ?? []);
  showCaseEvidence("case-evidence", "case-tests", frame.evidence ?? []);
  showCaseGaps(frame.gaps ?? []);
  if (clip.hidden) {
    clip.pause();
    return;
  }
  const url = "/clips/" + id + ".webm";
  if (clip.getAttribute("src") !== url) clip.src = url;
  replayClip();
}

function showCaseEvidence(panel, list, tests) {
  byId(panel).hidden = !tests.length;
  byId(list).replaceChildren(...tests.map((test) => {
    const row = element("li");
    row.append(element("p", test.assertion, "hint"), evidenceControl(test));
    return row;
  }));
}

function showCaseGaps(gaps) {
  byId("case-gaps").hidden = !gaps.length;
  byId("case-gap-list").replaceChildren(...gaps.map((gap) => {
    const row = element("li");
    row.append(element("strong", gap.title), element("p", gap.missing, "hint"),
      element("p", gap.observed, "hint"), evidenceControl(gap));
    return row;
  }));
}

function reviewedGitHubLine(path, line) {
  const { pr, pilot } = state.review;
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return "https://github.com/" + pilot.repository + "/blob/" + pr.head + "/" + encodedPath + "#L" + line;
}

function evidenceControl(evidence) {
  const label = "Open " + evidence.label;
  if (codeWorkspace) return button(label, "", () => {
    for (const control of byId("functions").children) control.setAttribute("aria-pressed", "false");
    void codeWorkspace.reveal(evidence);
  });
  const control = element("a", label);
  control.href = reviewedGitHubLine(evidence.path, evidence.line);
  control.target = "_blank";
  control.rel = "noopener";
  return control;
}

if (playback) {
  document.body.dataset.playback = "";
  byId("clip-panel").hidden = false;
  byId("live-app-panel").hidden = true;
  byId("live-controls").hidden = true;
  byId("full-file").hidden = false;
  byId("source-picker").hidden = false;
}
byId("replay-clip").addEventListener("click", replayClip);
clip.addEventListener("error", () => {
  const error = byId("clip-error");
  error.textContent = "This clip could not be played.";
  error.hidden = false;
});

function sourceRow(text, line, activeLine) {
  const row = element("div", "", "source-row");
  row.dataset.line = String(line);
  if (line === activeLine) row.dataset.active = "";
  row.append(element("span", String(line), "line"), element("code", text));
  return row;
}

const codeView = byId("code");
const vim = { row: null, line: 0, column: 0, pending: "", back: [], forward: [] };

function sameFunction(first, second) {
  return first.path === second.path && first.name === second.name;
}

function moveCursor(line, column) {
  const row = codeView.querySelector('[data-line="' + line + '"]');
  if (!row) return;
  if (vim.row) vim.row.textContent = vim.row.textContent;
  const code = row.querySelector("code");
  const text = code.textContent;
  const nextColumn = Math.max(0, Math.min(text.length - 1, column ?? text.search(/\S/)));
  const caret = element("span", text.charAt(nextColumn), "vim-caret");
  code.replaceChildren(text.slice(0, nextColumn), caret, text.slice(nextColumn + 1));
  Object.assign(vim, { row: code, line, column: nextColumn });
  byId("vim-position").textContent = "Ln " + line + ", Col " + (nextColumn + 1);
  updateEditorLink(line);

  const viewBounds = codeView.getBoundingClientRect();
  const caretBounds = caret.getBoundingClientRect();
  if (caretBounds.top < viewBounds.top || caretBounds.bottom > viewBounds.bottom) {
    codeView.scrollTop += caretBounds.top - viewBounds.top - codeView.clientHeight / 3;
  }
}

function updateEditorLink(line) {
  const link = byId("frame-open");
  link.hidden = !state.live || !state.source || state.editing;
  if (link.hidden) return;
  const workspace = state.live.workspace.replaceAll("\\", "/");
  const file = (workspace + "/" + state.file.path).split("/").map(encodeURIComponent).join("/");
  link.href = "vscode://file" + (file.startsWith("/") ? file : "/" + file) + ":" + line + ":1";
}

function vimLocation() {
  return { fn: state.file, frame: state.frame, line: vim.line, column: vim.column };
}

async function visit(location) {
  const { fn, frame, line, column } = location;
  const loaded = frame === state.frame
    ? await selectFunction(fn)
    : await selectSourceFrame(frame, fn);
  if (!loaded) return;
  if (line !== undefined) {
    moveCursor(line, column);
    return;
  }

  const definition = state.source.reviewed.split("\n").slice(fn.start - 1, fn.end)
    .findIndex((text) => text.includes(fn.name));
  if (definition !== -1) {
    const definitionLine = fn.start + definition;
    const text = codeView.querySelector('[data-line="' + definitionLine + '"] code').textContent;
    moveCursor(definitionLine, text.indexOf(fn.name));
  }
}

function jumpTo(location, unavailable) {
  if (!location) {
    byId("vim-message").textContent = unavailable;
    return;
  }
  vim.back.push(vimLocation());
  vim.forward.length = 0;
  void visit(location);
}

function jumpByFunction(direction) {
  const functions = [];
  for (const frame of storyFrames) {
    for (const fn of frame.functions) {
      if (!functions.some((item) => sameFunction(item.fn, fn))) functions.push({ fn, frame });
    }
  }
  const index = functions.findIndex(({ fn }) => sameFunction(fn, state.file));
  jumpTo(functions[index + direction], direction > 0 ? "No next function in this workflow." : "No previous function in this workflow.");
}

function jumpToDefinition() {
  const text = vim.row?.textContent ?? "";
  const word = [...text.matchAll(/[\w$]+/g)]
    .find((token) => token.index <= vim.column && vim.column < token.index + token[0].length)?.[0];
  const local = storyFrames.flatMap((frame) => frame.functions.map((fn) => ({ fn, frame })));
  const target = local.find(({ fn }) => fn.name === word);
  const fn = definitions.get(word);
  jumpTo(target ?? (fn && { fn, frame: state.frame }), word
    ? "No walkthrough definition for " + word + "."
    : "Place the cursor on a function name.");
}

const definitions = new Map();
byId("vim-focus").addEventListener("click", () => codeView.focus());
codeView.addEventListener("blur", () => { vim.pending = ""; });
codeView.addEventListener("click", (event) => {
  if (event.target.closest("button") || !state.source) return;
  const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY)
    ?? document.caretRangeFromPoint?.(event.clientX, event.clientY);
  const node = caret?.offsetNode ?? caret?.startContainer;
  const code = event.target.closest("code");
  const row = code?.closest("[data-line]");
  if (!row || !code.contains(node) || !document.getSelection()?.isCollapsed) return;
  const offset = document.createRange();
  offset.selectNodeContents(code);
  offset.setEnd(node, caret.offset ?? caret.startOffset);
  codeView.focus({ preventScroll: true });
  moveCursor(Number(row.dataset.line), offset.toString().length);
});

codeView.addEventListener("keydown", (event) => {
  if (event.target !== codeView || !state.source || event.metaKey || event.altKey) return;
  const { key } = event;
  const { line, column } = vim;
  const commands = {
    h: () => moveCursor(line, column - 1),
    j: () => moveCursor(line + 1, column),
    k: () => moveCursor(line - 1, column),
    l: () => moveCursor(line, column + 1),
    w: () => moveWord(1),
    b: () => moveWord(-1),
    gg: () => moveCursor(Number(codeView.firstElementChild.dataset.line)),
    G: () => moveCursor(Number(codeView.lastElementChild.dataset.line)),
    gd: jumpToDefinition,
    "[m": () => jumpByFunction(-1),
    "]m": () => jumpByFunction(1),
  };
  if (event.ctrlKey) {
    if (key.toLowerCase() !== "o" && key.toLowerCase() !== "i") return;
    event.preventDefault();
    vim.pending = "";
    const back = key.toLowerCase() === "o";
    const location = (back ? vim.back : vim.forward).pop();
    if (!location) return;
    (back ? vim.forward : vim.back).push(vimLocation());
    byId("vim-message").textContent = "";
    void visit(location);
    return;
  }

  const command = vim.pending + key;
  if (key === "Shift") return;
  vim.pending = "";
  byId("vim-message").textContent = "";
  if (Object.hasOwn(commands, command)) {
    event.preventDefault();
    commands[command]();
  } else if (key === "g" || key === "[" || key === "]") {
    event.preventDefault();
    vim.pending = key;
  }
});

function moveWord(direction) {
  const start = Number(codeView.firstElementChild.dataset.line);
  const end = Number(codeView.lastElementChild.dataset.line);
  for (let line = vim.line; line >= start && line <= end; line += direction) {
    const text = codeView.querySelector('[data-line="' + line + '"] code').textContent;
    const columns = [...text.matchAll(/[\w$]+|[^\w$\s]+/g)].map((token) => token.index);
    if (direction < 0) columns.reverse();
    const column = columns.find((index) => line !== vim.line || (index - vim.column) * direction > 0);
    if (column !== undefined) {
      moveCursor(line, column);
      return;
    }
  }
}

function renderEditor() {
  const source = state.source;
  byId("editor").hidden = !state.editing;
  byId("code").hidden = state.editing;
  byId("save").hidden = !state.editing;
  byId("original").hidden = !state.editing;
  byId("edit").hidden = state.editing || playback;
  byId("edit").disabled = !state.live || !source?.editable;
  const { path, start, end, line, detail } = state.file;
  byId("file").textContent = path + ":" + line;
  byId("explanation").textContent = detail;
  byId("source-version").textContent = state.editing ? "Live worktree file" : "Reviewed PR code";
  byId("vim-tools").hidden = state.editing;
  byId("vim-status").hidden = state.editing;
  updateEditorLink(line);
  if (!source) {
    byId("code").textContent = "Loading reviewed source…";
    byId("vim-position").textContent = "";
    return;
  }
  if (state.editing) {
    byId("editor").value = state.editDrafts.get(source.path)?.content ?? source.working;
    return;
  }
  const allowed = new Set(source.lines.filter(({ side }) => side === "RIGHT").map(({ line }) => line));
  const lines = source.reviewed.split("\n");
  const firstLine = state.fullFile ? 1 : start;
  const rows = lines.slice(firstLine - 1, state.fullFile ? lines.length : end).map((text, index) => {
    const number = firstLine + index;
    const row = sourceRow(text, number, line);
    if (allowed.has(number)) {
      const comment = button("+", "note", () => openComment({ kind: "line", path, line: number, side: "RIGHT" }));
      comment.setAttribute("aria-label", "Comment on line " + number);
      row.append(comment);
    }
    return row;
  });
  codeView.replaceChildren(...rows);
  codeView.scrollTop = 0;
  moveCursor(line);
}

byId("full-file").addEventListener("click", () => {
  const { line, column } = vim;
  state.fullFile = !state.fullFile;
  byId("full-file").setAttribute("aria-pressed", String(state.fullFile));
  renderEditor();
  moveCursor(line, column);
  codeView.focus({ preventScroll: true });
});

async function openFile(fn) {
  if (codeWorkspace) return codeWorkspace.reveal(fn);
  const selection = ++state.sourceRequest;
  state.file = fn;
  if (playback) byId("source-file").value = fn.path;
  vim.pending = "";
  byId("vim-message").textContent = "";
  state.source = null;
  state.editing = false;
  renderEditor();
  try {
    const result = await request("/api/source?" + new URLSearchParams({ path: fn.path }));
    if (selection !== state.sourceRequest) return;
    state.source = result;
    renderEditor();
    return true;
  } catch (error) {
    if (selection !== state.sourceRequest) return;
    byId("code").textContent = error.message;
  }
}

byId("source-file").addEventListener("change", (event) => {
  const fn = [...definitions.values()].find(({ path }) => path === event.target.value);
  if (!fn) return;
  state.fullFile = true;
  byId("full-file").setAttribute("aria-pressed", "true");
  jumpTo({ fn, frame: state.frame });
});

function buildNavigation() {
  for (const layer of state.review.pilot.layers) {
    const node = button("", "layer", () => renderWorkflow(layer, true));
    node.setAttribute("aria-controls", "workflow");
    node.setAttribute("aria-label", "Open " + layer.name + " workflow");
    const count = layer.files.filter(({ path }) => changed(path)).length;
    if (count) node.dataset.changed = "";
    node.append(
      element("span", layer.name, "layer-title"),
      element("span", layer.detail, "layer-detail"),
      element("span", count ? count + (count === 1 ? " changed file" : " changed files") : "Open workflow", "layer-state"),
    );
    layerButtons.set(layer.id, node);
    const li = element("li");
    li.append(node);
    byId("architecture").append(li);
  }
}

const canvas = byId("architecture-canvas");
let zoom = 100;
let drag;
function updateZoom(value) {
  zoom = Math.min(175, Math.max(75, value));
  const map = byId("architecture");
  map.style.width = zoom === 100 ? "" : canvas.clientWidth + "px";
  map.style.zoom = String(zoom / 100);
  byId("reset-zoom").textContent = zoom + "%";
  byId("zoom-out").disabled = zoom === 75;
  byId("zoom-in").disabled = zoom === 175;
}
byId("zoom-out").addEventListener("click", () => updateZoom(zoom - 25));
byId("zoom-in").addEventListener("click", () => updateZoom(zoom + 25));
byId("reset-zoom").addEventListener("click", () => {
  updateZoom(100);
  canvas.scrollTo({ left: 0, top: 0 });
});
new ResizeObserver(() => { if (zoom !== 100) updateZoom(zoom); }).observe(canvas);
canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || event.pointerType === "touch" || event.target.closest("button")) return;
  drag = { x: event.clientX + canvas.scrollLeft, y: event.clientY + canvas.scrollTop };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (drag) canvas.scrollTo({ left: drag.x - event.clientX, top: drag.y - event.clientY });
});
canvas.addEventListener("lostpointercapture", () => { drag = undefined; });

function connectLive(live) {
  state.live = live;
  const frame = byId("preview");
  frame.src = live.origin;
  frame.hidden = false;
  byId("launch-prompt").hidden = true;
  byId("start").disabled = true;
  byId("start").textContent = "Live app running";
  byId("stop").hidden = false;
}

byId("start").addEventListener("click", async () => {
  byId("start").disabled = true;
  byId("launch-live").disabled = true;
  status("Starting the app and its temporary database…");
  try {
    connectLive(await request("/api/live", {}));
    status("Live edits are saved in " + state.live.workspace);
    if (state.file) await openFile(state.file);
  } catch (error) {
    status(error.message);
    byId("start").disabled = false;
    byId("launch-live").disabled = false;
  }
});

byId("stop").addEventListener("click", async () => {
  byId("stop").disabled = true;
  byId("save").disabled = true;
  try {
    const { workspace } = await request("/api/live/stop", {});
    state.live = null;
    byId("preview").removeAttribute("src");
    byId("preview").hidden = true;
    byId("launch-prompt").hidden = false;
    byId("start").textContent = "Start live app";
    byId("start").disabled = false;
    byId("launch-live").disabled = false;
    byId("stop").hidden = true;
    byId("observed").textContent = "Waiting for an app action.";
    status(workspace ? "Saved edits kept in " + workspace : "Live app stopped.");
    if (state.file) await openFile(state.file);
  } catch (error) {
    status(error.message);
  } finally {
    byId("stop").disabled = false;
    byId("save").disabled = false;
  }
});

byId("launch-live").addEventListener("click", () => byId("start").click());

window.addEventListener("message", (message) => {
  if (!state.live || message.origin !== state.live.origin ||
      message.source !== byId("preview").contentWindow ||
      message.data?.reviewSession !== state.live.id) return;
  const { kind, value, path, method, status, result, error } = message.data;
  const step = state.review.pilot.steps.find(({ id }) => id === kind);
  if (!step && kind !== "request") return;
  const observed = path
    ? JSON.stringify({ method, path, status, result, error }, null, 2)
    : JSON.stringify({ action: step.label, value }, null, 2);
  byId("observed").textContent = observed;
  const index = storyFrames.findIndex((frame) => frame.event === kind);
  if (index !== -1 && storyFrames[index] !== state.frame && byId("follow").checked && !state.editing) {
    void selectFrame(index);
  }
});

byId("edit").addEventListener("click", () => {
  if (!state.source?.editable) return;
  state.editing = true;
  byId("follow").checked = false;
  renderEditor();
  byId("editor").focus();
});
byId("original").addEventListener("click", () => {
  state.editing = false;
  renderEditor();
});
byId("editor").addEventListener("input", () => {
  const { path, version } = state.source;
  const draft = state.editDrafts.get(path);
  state.editDrafts.set(path, { path, version: draft?.version ?? version, content: byId("editor").value });
});
byId("save").addEventListener("click", async () => {
  const source = state.source;
  const draft = state.editDrafts.get(source.path);
  if (!draft) return;
  byId("save").disabled = true;
  try {
    const { version } = await request("/api/save", draft);
    if (state.source === source) {
      source.working = draft.content;
      source.version = version;
      byId("explanation").textContent = "Saved to the live worktree.";
    }
    if (state.editDrafts.get(draft.path) === draft) state.editDrafts.delete(draft.path);
    else state.editDrafts.get(draft.path).version = version;
    status("Source saved. Run the action again after the app reloads.");
  } catch (error) {
    status(error.message);
  } finally {
    byId("save").disabled = false;
  }
});

const drafts = new Map();
byId("review-mode").addEventListener("click", (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const unsaved = state.editDrafts.size > 0 || [...drafts.values()].some(text => text.trim());
  if (unsaved && !window.confirm("Switch views and discard unsaved edits and comment drafts?")) {
    event.preventDefault();
  }
});
function openComment(target) {
  const dialog = byId("comment");
  const key = JSON.stringify(target);
  state.comment = { ...target, key };
  byId("comment-title").textContent = target.kind === "line" ? "Inline comment" : "PR conversation comment";
  const subject = state.review.hasPilot ? "Partial search" : "PR #" + state.review.pilot.number;
  const destination = target.kind === "line"
    ? target.path + " · Line " + target.line
    : target.frame ? subject + " · " + target.frame : state.review.pr.title;
  byId("destination").textContent = destination + " · Posting as @" + state.review.viewer;
  byId("comment-text").value = drafts.get(key) ?? (target.frame ? "**" + subject + " · " + target.frame + "**\n\n" : "");
  previewComment(false);
  dialog.showModal();
  byId("comment-text").focus();
}

function previewComment(show) {
  byId("comment-preview").hidden = !show;
  byId("comment-text").hidden = show;
  byId("preview-comment").hidden = show;
  byId("send-comment").hidden = !show;
  byId("back-to-draft").hidden = !show;
  byId("comment-error").textContent = "";
  if (show) byId("comment-preview").textContent = byId("comment-text").value;
}

byId("overall-comment").addEventListener("click", () => openComment({ kind: "overall" }));
byId("close-comment").addEventListener("click", () => byId("comment").close());
byId("comment-text").addEventListener("input", () => drafts.set(state.comment.key, byId("comment-text").value));
byId("comment-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!byId("comment-text").value.trim()) return;
  previewComment(true);
  byId("send-comment").focus();
});
byId("back-to-draft").addEventListener("click", () => {
  previewComment(false);
  byId("comment-text").focus();
});
byId("send-comment").addEventListener("click", async () => {
  const { key, ...target } = state.comment;
  byId("send-comment").disabled = true;
  byId("close-comment").disabled = true;
  byId("back-to-draft").disabled = true;
  try {
    const result = await request("/api/comment", { ...target, body: byId("comment-text").value });
    drafts.delete(key);
    byId("comment").close();
    status("Comment sent.", result.url);
  } catch (error) {
    byId("comment-error").textContent = error.message;
  } finally {
    byId("send-comment").disabled = false;
    byId("close-comment").disabled = false;
    byId("back-to-draft").disabled = false;
  }
});
byId("comment").addEventListener("cancel", (event) => {
  if (byId("send-comment").disabled) event.preventDefault();
});

try {
  state.review = await request("/api/review?refresh=1");
  const { pr, pilot, live, canLaunch, hasPilot, unlisted } = state.review;
  const prLink = byId("pr-link");
  prLink.textContent = pr.title;
  prLink.href = pr.url;
  prLink.hidden = false;
  byId("behavior").textContent = [pilot.behavior, pilot.evidenceStatus].filter(Boolean).join(" ");
  if (pilot.test) {
    byId("test-link").href = reviewedGitHubLine(pilot.test.path, pilot.test.line);
    byId("test-link").hidden = false;
  }
  byId("other-changes").hidden = !unlisted.length;
  byId("other-files").replaceChildren(...unlisted.map((path) => element("li", path)));
  byId("files-link").href = pr.url + "/files";
  byId("overall-comment").disabled = byId("frame-comment").disabled = pr.state !== "open";
  byId("follow").closest("label").hidden = !hasPilot;
  byId("pilot-prompt").hidden = !hasPilot;
  if (!hasPilot) {
    byId("architecture").dataset.fileReview = "";
    byId("architecture").setAttribute("aria-label", "Changed system areas");
  }
  byId("live-controls").hidden = playback || !canLaunch;
  if (!playback) byId("live-app-panel").hidden = !canLaunch;
  byId("start").disabled = byId("launch-live").disabled = !canLaunch;
  if (live && !playback) connectLive(live);
  if (!pilot.layers.length) {
    byId("architecture-title").closest("section").hidden = true;
    status("Open the GitHub diff to inspect the changes in this PR.");
  }
  buildNavigation();
  for (const layer of pilot.layers) {
    for (const { functions } of workflowFor(layer)) {
      for (const fn of functions) if (!definitions.has(fn.name)) definitions.set(fn.name, fn);
    }
  }
  if (playback && state.review.workspaceFiles) {
    try {
      const stylesheet = element("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = "/ide/editor.css";
      document.head.append(stylesheet);
      const { createWorkspace } = await import("/ide/editor.js");
      codeWorkspace = createWorkspace({
        paths: state.review.workspaceFiles,
        read: (path) => request("/api/source?" + new URLSearchParams({ path })),
        comment: ({ path, line }) => openComment({ kind: "line", path, line, side: "RIGHT" }),
        functions: () => storyFrames.flatMap(({ functions }) => functions)
          .filter((fn, index, all) => all.findIndex((candidate) => sameFunction(candidate, fn)) === index),
      });
      byId("code-workspace").hidden = false;
      byId("legacy-code-panel").hidden = true;
      byId("code-title").textContent = "Code workspace";
    } catch (error) {
      status("Code workspace unavailable. " + error.message);
    }
  }
  if (playback && !codeWorkspace) {
    for (const path of new Set([...definitions.values()].map(({ path }) => path))) {
      const option = element("option", path);
      option.value = path;
      byId("source-file").append(option);
    }
  }
  if (pilot.layers.length) await renderWorkflow(pilot.layers[0]);
  const feature = await mountArchitecture(byId("architecture-view"), {
    review: state.review,
    readSource: path => request("/api/source?" + new URLSearchParams({ path })),
    onOpenSource: async step => {
      byId("source-workspace").open = true;
      const layer = pilot.layers.find(layer => layer.files.some(file => file.path === step.file)) || pilot.layers[0];
      if (layer) await renderWorkflow(layer);
      const fn = { path: step.file, start: step.start, end: step.end, line: step.start,
        name: step.name, detail: step.text || "Inspect the assertions for " + step.behavior + "." };
      await selectSourceFrame({ name: step.behavior, detail: fn.detail, functions: [fn], architecture: true }, fn);
      byId("workflow").scrollIntoView({ block: "start" });
    },
  });
  const nav = byId("review-views");
  const debt = byId("debt-view");
  mountDebt(debt, state.review);
  function selectView(showDebt) {
    if (showDebt) {
      feature?.pause();
      clip.pause();
    }
    byId("architecture-view").hidden = showDebt;
    debt.hidden = !showDebt;
    for (const button of nav.querySelectorAll("button")) {
      const view = byId(button.getAttribute("aria-controls"));
      button.setAttribute("aria-pressed", String(!view.hidden));
    }
    const url = new URL(location.href);
    for (const target of [url.searchParams, modeParams]) {
      if (showDebt) target.set("review", "debt");
      else target.delete("review");
    }
    history.replaceState(null, "", url);
    byId("review-mode").href = "/" + (modeParams.size ? "?" + modeParams : "");
  }
  nav.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button) selectView(button.getAttribute("aria-controls") === debt.id);
  });
  selectView(params.get("review") === "debt");
  nav.hidden = false;
} catch (error) {
  status(error.message);
}
