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
const frameButtons = new Map();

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
  for (const [id, node] of layerButtons) node.setAttribute("aria-pressed", String(id === state.layer.id));
  for (const [id, node] of frameButtons) {
    if (id === state.stage.id) node.setAttribute("aria-current", "step");
    else node.removeAttribute("aria-current");
  }
  byId("components").replaceChildren(...state.layer.files.flatMap((file, index) => {
    const node = button(file.name, "component", () => openFile(file.path, file.line));
    if (changed(file.path)) node.dataset.changed = "";
    if (file.path === state.file?.path) node.setAttribute("aria-current", "true");
    if (index === 0) return [node];
    const arrow = element("span", "→", "component-arrow");
    arrow.setAttribute("aria-hidden", "true");
    return [arrow, node];
  }));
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
    : state.stage.note;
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
    const row = element("div", "", "source-row");
    row.dataset.line = String(line);
    if (line === state.file.line) row.dataset.active = "";
    row.append(element("span", String(line), "line"), element("code", text));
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

async function openFile(path, line) {
  const selection = ++state.sourceRequest;
  state.file = { path, line };
  state.source = null;
  state.editing = false;
  renderNavigation();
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
  state.layer = state.review.pilot.layers.find((layer) => layer.id === step.layer);
  byId("observed").textContent = state.observations.get(step.id) ?? "Waiting for this action in the live app.";
  return openFile(step.path, step.line);
}

function buildNavigation() {
  const { pilot } = state.review;
  for (const layer of pilot.layers) {
    const node = button(layer.name, "layer", () => {
      state.layer = layer;
      const file = layer.files[0];
      void openFile(file.path, file.line);
    });
    if (layer.files.some(({ path }) => changed(path))) node.dataset.changed = "";
    node.append(element("small", layer.detail));
    layerButtons.set(layer.id, node);
    const li = element("li");
    li.append(node);
    byId("architecture").append(li);
  }
  for (const step of pilot.steps) {
    const node = button(step.label, "frame", () => void showStep(step));
    frameButtons.set(step.id, node);
    const li = element("li");
    li.append(node);
    byId("storyboard").append(li);
  }
}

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
    await openFile(state.file.path, state.file.line);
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
    await openFile(state.file.path, state.file.line);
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
byId("behavior-comment").addEventListener("click", () => openComment({ kind: "overall", frame: state.stage.label }));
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
  byId("behavior-comment").disabled = false;
  byId("start").disabled = false;
  if (live) connectLive(live);
  buildNavigation();
  await showStep(pilot.steps[0]);
} catch (error) {
  status(error.message);
}
