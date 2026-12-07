const byId = (id) => document.getElementById(id);
const state = {
  review: null,
  stage: null,
  layer: null,
  file: null,
  source: null,
  live: null,
  editing: false,
  editDrafts: new Map(),
  observations: new Map(),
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

async function request(path, data) {
  const response = await fetch(path, data === undefined ? undefined : {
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

function changed(path) {
  return state.review.changedFiles.includes(path);
}

function renderNavigation() {
  for (const [id, node] of layerButtons) {
    if (id === state.layer.id) node.setAttribute("aria-current", "location");
    else node.removeAttribute("aria-current");
  }
}

const screenshots = {
  type: "The search field contains ‘base’.",
  submit: "The app shows Searching while it waits for a response.",
  match: "Graph database appears in the search results.",
  open: "The selected term opens with its definition.",
};

function workflowFor(layer) {
  const { layers, steps } = state.review.pilot;
  const [input, submit, query, select] = steps;
  const step = (source, image, name = source.label, detail = source.note) => ({
    ...source, image, name, detail,
  });
  if (layer.id === "frontend") {
    return [
      step(input, "type"),
      step(submit, "submit"),
      step({ ...select, line: 485 }, "match", "Show matching terms", "Render a card for each matching term."),
      step(select, "open"),
    ];
  }
  if (layer.id === "api") {
    const route = layer.files[0];
    const [adapter] = layers.find(({ id }) => id === "data").files;
    return [
      step(route, "submit", "Receive the search request", "Read q=base from the GET request."),
      step(query, "submit", "Build the term query", "Use a parameter to match part of a term name, ignoring case."),
      step({ ...adapter, line: 15 }, "submit", "Run the graph query", "Pass the Cypher query and its parameters to the Neo4j driver."),
      step({ ...route, line: 77 }, "match", "Return the results", "Send the matching terms to the browser."),
    ];
  }
  const adapter = layer.files[0];
  return [
    step({ ...adapter, line: 15 }, "submit", "Read graph records", "Ask Neo4j to run the query with the supplied search text."),
    step({ ...adapter, line: 16 }, "match", "Return rows to the API", "Convert the matching graph records to dictionaries."),
  ];
}

const storyList = byId("storyboard");
const storyStage = byId("story-stage");
const stackedStory = matchMedia("(max-width: 999px)");
const shortStory = matchMedia("(max-height: 520px)");
let storyFrames = [];
let storySources = new Map();
let activeFrame = -1;

function showFrame(index) {
  if (index === activeFrame || !storyFrames[index]) return;
  activeFrame = index;
  const frame = storyFrames[index];

  for (const [step, item] of Array.from(storyList.children).entries()) {
    const control = item.querySelector("button");
    if (step === index) control.setAttribute("aria-current", "step");
    else control.removeAttribute("aria-current");
  }
  byId("frame-count").textContent = "Step " + (index + 1) + " of " + storyFrames.length;
  byId("frame-title").textContent = frame.name;
  byId("previous-frame").disabled = index === 0;
  byId("next-frame").disabled = index === storyFrames.length - 1;
  byId("frame-open").setAttribute("aria-label", "Open in editor for " + frame.name);

  byId("frame-image").src = "/frames/" + frame.image + ".png";
  byId("frame-caption").textContent = screenshots[frame.image];
  byId("frame-file").textContent = frame.path + ":" + frame.line;
  byId("frame-code").toggleAttribute("data-changed", changed(frame.path));
  const excerpt = byId("frame-excerpt");
  excerpt.setAttribute("aria-label", "Reviewed code for " + frame.name);
  excerpt.textContent = "Loading reviewed code…";
  const sources = storySources;
  if (!sources.has(frame.path)) {
    sources.set(frame.path, request("/api/source?" + new URLSearchParams({ path: frame.path })));
  }
  sources.get(frame.path).then(({ reviewed }) => {
    if (storyFrames[activeFrame] !== frame) return;
    const start = Math.max(0, frame.line - 4);
    excerpt.replaceChildren(...reviewed.split("\n").slice(start, frame.line + 4).map((line, offset) =>
      sourceRow(line, start + offset + 1, frame.line)));
    const line = excerpt.querySelector("[data-active]");
    excerpt.scrollTop = line ? line.offsetTop - excerpt.clientHeight / 2 + line.offsetHeight / 2 : 0;
  }).catch((error) => {
    if (storyFrames[activeFrame] === frame) excerpt.textContent = error.message;
    sources.delete(frame.path);
  });
}

function storyReadingLine() {
  // When the stage is above the steps, the next step must clear the pinned stage.
  if (stackedStory.matches) {
    return Math.min(storyStage.offsetHeight + 48, window.innerHeight - 32);
  }
  return window.innerHeight * .3;
}

function selectFrame(index) {
  const item = storyList.children[index];
  if (!item) return;
  showFrame(index);
  if (shortStory.matches) {
    storyStage.scrollIntoView({ block: "nearest" });
    return;
  }
  window.scrollBy({ top: item.getBoundingClientRect().top - storyReadingLine() + 12 });
}

let pendingStoryRead = false;
function scheduleStoryRead() {
  if (pendingStoryRead || !storyFrames.length || shortStory.matches) return;
  pendingStoryRead = true;
  requestAnimationFrame(() => {
    pendingStoryRead = false;
    const readingLine = storyReadingLine();
    let index = 0;
    for (const [step, item] of Array.from(storyList.children).entries()) {
      if (item.getBoundingClientRect().top > readingLine) break;
      index = step;
    }
    showFrame(index);
  });
}

window.addEventListener("scroll", scheduleStoryRead, { passive: true });
window.addEventListener("resize", scheduleStoryRead);
byId("previous-frame").addEventListener("click", () => selectFrame(activeFrame - 1));
byId("next-frame").addEventListener("click", () => selectFrame(activeFrame + 1));
byId("frame-open").addEventListener("click", async () => {
  const { path, line, detail } = storyFrames[activeFrame];
  await openFile(path, line, detail);
  byId("code-title").focus();
});
byId("frame-comment").addEventListener("click", () => {
  openComment({ kind: "overall", frame: storyFrames[activeFrame].name });
});

function renderWorkflow(layer, moveFocus = false) {
  state.layer = layer;
  renderNavigation();
  const heading = byId("workflow-title");
  heading.textContent = layer.name + " workflow";
  byId("workflow").hidden = false;
  storyFrames = workflowFor(layer);
  storySources = new Map();
  activeFrame = -1;
  storyList.replaceChildren(...storyFrames.map((frame, index) => {
    const item = element("li", "", "story-beat");
    const title = element("h3");
    const control = button("", "story-step", () => selectFrame(index));
    const number = element("span", String(index + 1), "step-number");
    number.setAttribute("aria-hidden", "true");
    control.append(number, element("span", frame.name));
    control.setAttribute("aria-controls", "story-stage");
    title.append(control);
    item.append(title, element("p", frame.detail, "hint frame-description"));
    return item;
  }));
  showFrame(0);
  if (moveFocus) {
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }
}

function sourceRow(text, line, activeLine) {
  const row = element("div", "", "source-row");
  row.dataset.line = String(line);
  if (line === activeLine) row.dataset.active = "";
  row.append(element("span", String(line), "line"), element("code", text));
  return row;
}

function renderEditor() {
  const source = state.source;
  byId("editor").hidden = !state.editing;
  byId("code").hidden = state.editing;
  byId("save").hidden = !state.editing;
  byId("original").hidden = !state.editing;
  byId("edit").hidden = state.editing;
  byId("edit").disabled = !state.live || !source;
  byId("file").textContent = state.file?.path ?? "";
  byId("explanation").textContent = source?.working !== source?.reviewed
    ? "Edited in the live worktree. The reviewed code is still available for comments."
    : state.file?.note ?? state.stage.note;
  if (!source) {
    byId("code").textContent = "Loading reviewed source…";
    return;
  }
  if (state.editing) {
    byId("editor").value = state.editDrafts.get(source.path)?.content ?? source.working;
    return;
  }
  const allowed = new Set(source.lines.filter(({ side }) => side === "RIGHT").map(({ line }) => line));
  const rows = source.reviewed.split("\n").map((text, index) => {
    const line = index + 1;
    const row = sourceRow(text, line, state.file.line);
    if (allowed.has(line)) {
      const comment = button("+", "note", () => openComment({ kind: "line", path: source.path, line, side: "RIGHT" }));
      comment.setAttribute("aria-label", "Comment on line " + line);
      row.append(comment);
    }
    return row;
  });
  const view = byId("code");
  view.replaceChildren(...rows);
  const row = rows[state.file.line - 1];
  if (row) view.scrollTop = row.offsetTop - view.offsetTop - view.clientHeight / 3;
}

async function openFile(path, line, note) {
  const selection = ++state.sourceRequest;
  state.file = { path, line, note };
  state.source = null;
  state.editing = false;
  renderEditor();
  try {
    const result = await request("/api/source?" + new URLSearchParams({ path }));
    if (selection !== state.sourceRequest) return;
    state.source = result;
    renderEditor();
  } catch (error) {
    if (selection !== state.sourceRequest) return;
    byId("code").textContent = error.message;
  }
}

function showStep(step) {
  state.stage = step;
  byId("observed").textContent = state.observations.get(step.id) ?? "Waiting for this action in the live app.";
  return openFile(step.path, step.line);
}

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
  status("Starting the app and its temporary database…");
  try {
    connectLive(await request("/api/live", {}));
    status("Live edits are saved in " + state.live.workspace);
    await openFile(state.file.path, state.file.line, state.file.note);
  } catch (error) {
    status(error.message);
    byId("start").disabled = false;
  }
});

byId("stop").addEventListener("click", async () => {
  byId("stop").disabled = true;
  byId("save").disabled = true;
  try {
    const { workspace } = await request("/api/live/stop", {});
    state.live = null;
    state.observations.clear();
    byId("preview").removeAttribute("src");
    byId("preview").hidden = true;
    byId("launch-prompt").hidden = false;
    byId("start").textContent = "Start live app";
    byId("start").disabled = false;
    byId("stop").hidden = true;
    byId("observed").textContent = "Waiting for an app action.";
    status(workspace ? "Saved edits kept in " + workspace : "Live app stopped.");
    await openFile(state.file.path, state.file.line, state.file.note);
  } catch (error) {
    status(error.message);
  } finally {
    byId("stop").disabled = false;
    byId("save").disabled = false;
  }
});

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
  state.observations.set(step?.id ?? state.stage.id, observed);
  byId("observed").textContent = observed;
  if (step && step.id !== state.stage.id && byId("follow").checked && !state.editing) {
    void showStep(step);
  }
});

byId("edit").addEventListener("click", () => {
  if (!state.source) return;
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
function openComment(target) {
  const dialog = byId("comment");
  const key = JSON.stringify(target);
  state.comment = { ...target, key };
  byId("comment-title").textContent = target.kind === "line" ? "Inline comment" : "PR conversation comment";
  const destination = target.kind === "line"
    ? target.path + " · Line " + target.line
    : target.frame ? "Partial search · " + target.frame : state.review.pr.title;
  byId("destination").textContent = destination + " · Posting as @" + state.review.viewer;
  byId("comment-text").value = drafts.get(key) ?? (target.frame ? "**Partial search · " + target.frame + "**\n\n" : "");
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
  state.review = await request("/api/review");
  const { pr, pilot, live } = state.review;
  const prLink = byId("pr-link");
  prLink.textContent = pr.title;
  prLink.href = pr.url;
  prLink.hidden = false;
  byId("behavior").textContent = pilot.behavior;
  byId("test-link").href = "https://github.com/" + pilot.repository + "/blob/" + pr.head + "/" + pilot.test.path + "#L" + pilot.test.line;
  byId("test-link").hidden = false;
  byId("overall-comment").disabled = false;
  byId("start").disabled = false;
  if (live) connectLive(live);
  buildNavigation();
  renderWorkflow(pilot.layers[0]);
  await showStep(pilot.steps[0]);
} catch (error) {
  status(error.message);
}
