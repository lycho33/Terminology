import * as monaco from "monaco-editor/esm/vs/editor/editor.main.js";
import { initVimMode, VimMode } from "monaco-vim";

globalThis.MonacoEnvironment = {
  getWorker(_id, label) {
    const file = label === "typescript" || label === "javascript" ? "ts.worker.js" : "editor.worker.js";
    return new Worker(new URL(file, import.meta.url), { type: "module" });
  },
};

const { typescriptDefaults, javascriptDefaults, ModuleResolutionKind, ScriptTarget, JsxEmit } = monaco.typescript;
for (const defaults of [typescriptDefaults, javascriptDefaults]) {
  defaults.setCompilerOptions({
    allowJs: true, allowNonTsExtensions: true, moduleResolution: ModuleResolutionKind.NodeJs,
    jsx: JsxEmit.ReactJSX, target: ScriptTarget.ES2022,
  });
  defaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: true });
  defaults.setEagerModelSync(true);
}

const byId = (id) => document.getElementById(id);
const shortName = (path) => path.split("/").at(-1);
const uriFor = (path) => monaco.Uri.file("/" + path);
const languageFor = (path) => {
  if (/\.tsx?$/.test(path)) return "typescript";
  if (/\.[cm]?jsx?$/.test(path)) return "javascript";
  if (path.endsWith(".py")) return "python";
  return "plaintext";
};

function pythonDeclarations(model) {
  const symbols = [];
  model.getLinesContent().forEach((text, index) => {
    const declaration = /^\s*(?:(?:async\s+)?(def)|class)\s+(\w+)/.exec(text);
    if (!declaration) return;
    const name = declaration[2];
    const column = declaration[0].length - name.length + 1;
    const range = new monaco.Range(index + 1, column, index + 1, column + name.length);
    symbols.push({
      name, range, selectionRange: range,
      kind: declaration[1] ? monaco.languages.SymbolKind.Function : monaco.languages.SymbolKind.Class,
    });
  });
  return symbols;
}

export function createWorkspace({ paths, read, comment, functions }) {
  const files = new Set(paths);
  const models = new Map();
  const tabs = new Map();
  const older = [];
  const newer = [];
  const host = byId("ide-editor");
  const theme = matchMedia("(prefers-color-scheme: dark)");
  const editor = monaco.editor.create(host, {
    ariaLabel: "Reviewed source editor",
    automaticLayout: true,
    theme: theme.matches ? "vs-dark" : "vs",
    model: null,
    readOnly: true,
    glyphMargin: true,
    minimap: { enabled: false },
    occurrencesHighlight: "off",
    scrollBeyondLastLine: false,
    wordWrap: "on",
    fontSize: 13,
  });
  theme.addEventListener("change", () => monaco.editor.setTheme(theme.matches ? "vs-dark" : "vs"));
  const decorations = editor.createDecorationsCollection();
  let active, vim, indexPromise;
  let revision = 0;

  function modelFor(path) {
    if (!models.has(path)) {
      const pending = read(path).then(({ reviewed, lines }) => ({
        model: monaco.editor.createModel(reviewed, languageFor(path), uriFor(path)),
        changed: new Set(lines.filter(({ side }) => side === "RIGHT").map(({ line }) => line)),
      })).catch((error) => {
        models.delete(path);
        throw error;
      });
      models.set(path, pending);
    }
    return models.get(path);
  }

  function indexFiles() {
    indexPromise ??= Promise.all(paths.filter((path) => languageFor(path) !== "plaintext").map(modelFor));
    return indexPromise;
  }

  function say(message = "") {
    const slot = byId("ide-message");
    slot.textContent = message;
    slot.hidden = !message;
  }

  function location() {
    return active && { path: active.path, position: editor.getPosition() };
  }

  function updateCursor() {
    const position = editor.getPosition();
    byId("ide-position").textContent = position ? "Ln " + position.lineNumber + ", Col " + position.column : "";
    byId("ide-comment").disabled = !active?.changed.has(position?.lineNumber);
  }

  function showTabs() {
    byId("ide-tabs").replaceChildren(...[...tabs.keys()].map((path) => {
      const tab = document.createElement("span");
      tab.className = "ide-tab";
      const label = document.createElement("button");
      label.type = "button";
      label.textContent = shortName(path);
      label.title = path;
      if (active?.path === path) label.setAttribute("aria-current", "page");
      label.addEventListener("click", () => { void open(path, { focus: true }); });
      const close = document.createElement("button");
      close.type = "button";
      close.className = "ide-close-tab";
      close.textContent = "×";
      close.setAttribute("aria-label", "Close " + path);
      close.addEventListener("click", () => {
        tabs.delete(path);
        if (active?.path === path) {
          active = undefined;
          const next = [...tabs.keys()].at(-1);
          if (next) {
            void open(next, { focus: true });
            return;
          }
          ++revision;
          editor.setModel(null);
          byId("ide-path").textContent = "";
          updateCursor();
        }
        showTabs();
      });
      tab.append(label, close);
      return tab;
    }));
  }

  async function open(path, { position, focus = false, remember = true } = {}) {
    if (!files.has(path)) return false;
    const request = ++revision;
    say();
    let entry;
    try { entry = await modelFor(path); } catch (error) {
      if (request === revision) say(error.message);
      return false;
    }
    if (request !== revision) return false;
    const previous = location();
    const switching = path !== active?.path;
    if (remember && previous && (switching || (position && !position.equals(previous.position)))) {
      older.push(previous);
      newer.length = 0;
    }
    if (switching && active) tabs.set(active.path, editor.saveViewState());
    if (switching) {
      active = { ...entry, path };
      editor.setModel(entry.model);
      const saved = tabs.get(path);
      if (saved) editor.restoreViewState(saved);
      tabs.set(path, saved ?? null);
      showTabs();
      byId("ide-path").textContent = path;
    }
    if (position) {
      editor.setPosition(entry.model.validatePosition(position));
      editor.revealPositionInCenterIfOutsideViewport(editor.getPosition());
    }
    decorations.set([
      ...[...entry.changed].map((line) => ({
        range: new monaco.Range(line, 1, line, 1),
        options: { glyphMarginClassName: "ide-comment-glyph", glyphMarginHoverMessage: { value: "Comment on this PR line" } },
      })),
      ...(position ? [{
        range: new monaco.Range(position.lineNumber, 1, position.lineNumber, 1),
        options: { isWholeLine: true, className: "ide-reviewed-line" },
      }] : []),
    ]);
    updateCursor();
    if (focus) editor.focus();
    return true;
  }

  function jumpHistory(back) {
    const target = (back ? older : newer).pop();
    if (!target) return;
    const previous = location();
    if (previous) (back ? newer : older).push(previous);
    void open(target.path, { position: target.position, focus: true, remember: false });
  }

  function jumpFunction(direction) {
    const items = functions();
    const current = editor.getPosition();
    if (!current || !active) return;
    const inFile = items.filter(({ path }) => path === active.path);
    const at = inFile.findLast((fn) => fn.start <= current.lineNumber);
    const index = at ? items.indexOf(at) : -1;
    const next = items[index + direction];
    if (next) void open(next.path, { position: new monaco.Position(next.start, 1), focus: true });
  }

  const picker = byId("ide-picker");
  const query = byId("ide-query");
  const results = byId("ide-results");
  let selected = 0, matches = [];
  function chooseFile(path) {
    if (!path) return;
    picker.close();
    void open(path, { focus: true });
  }
  function filterFiles() {
    const terms = query.value.trim().toLowerCase().split(/\s+/);
    matches = paths.filter((path) => terms.every((term) => path.toLowerCase().includes(term)));
    selected = 0;
    results.replaceChildren(...matches.map((path) => {
      const item = document.createElement("li");
      const option = document.createElement("button");
      option.type = "button";
      option.textContent = path;
      option.addEventListener("click", () => chooseFile(path));
      item.append(option);
      return item;
    }));
    markResult();
  }
  function markResult() {
    for (const [index, item] of [...results.children].entries()) {
      const option = item.firstElementChild;
      if (index === selected) option.setAttribute("aria-current", "true");
      else option.removeAttribute("aria-current");
    }
  }
  function pickFile() {
    if (document.querySelector("dialog[open]")) return;
    query.value = "";
    filterFiles();
    picker.showModal();
    query.focus();
  }
  byId("ide-files").addEventListener("click", pickFile);
  byId("ide-picker-close").addEventListener("click", () => picker.close());
  query.addEventListener("input", filterFiles);
  query.addEventListener("keydown", (event) => {
    if (!matches.length) return;
    if (event.key === "Enter") {
      event.preventDefault();
      chooseFile(matches[selected]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selected = Math.min(matches.length - 1, Math.max(0, selected + (event.key === "ArrowDown" ? 1 : -1)));
      markResult();
      results.children[selected].scrollIntoView({ block: "nearest" });
    }
  });
  window.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "p") {
      event.preventDefault();
      pickFile();
    }
  }, { capture: true });

  function editorAction(id) {
    editor.focus();
    const action = editor.getAction(id);
    if (action) void action.run();
  }
  byId("ide-find").addEventListener("click", () => editorAction("actions.find"));
  byId("ide-symbols").addEventListener("click", () => editorAction("editor.action.quickOutline"));
  editor.onKeyDown((event) => {
    if ((event.ctrlKey || event.metaKey) && event.keyCode === monaco.KeyCode.KeyF) {
      event.preventDefault();
      editorAction("actions.find");
    }
  });
  monaco.editor.registerEditorOpener({
    openCodeEditor(_editor, resource, position) {
      const line = position?.startLineNumber ?? position?.lineNumber;
      const column = position?.startColumn ?? position?.column;
      return open(resource.path.slice(1), { position: line ? new monaco.Position(line, column ?? 1) : undefined, focus: true });
    },
  });
  monaco.languages.registerDocumentSymbolProvider("python", {
    provideDocumentSymbols: pythonDeclarations,
  });
  monaco.languages.registerDefinitionProvider("python", {
    async provideDefinition(model, position) {
      const word = model.getWordAtPosition(position)?.word;
      if (!word) return [];
      const candidates = (await indexFiles()).filter(({ model }) => model.getLanguageId() === "python");
      return candidates.flatMap(({ model }) => pythonDeclarations(model).filter(({ name }) => name === word)
        .map(({ range }) => ({ uri: model.uri, range })));
    },
  });

  const vimApi = VimMode.Vim;
  for (const [keys, name, run] of [
    ["gd", "reviewDefinition", () => editorAction("editor.action.revealDefinition")],
    ["]m", "reviewNextFunction", () => jumpFunction(1)],
    ["[m", "reviewPreviousFunction", () => jumpFunction(-1)],
    ["<C-o>", "reviewOlderLocation", () => jumpHistory(true)],
    ["<C-i>", "reviewNewerLocation", () => jumpHistory(false)],
  ]) {
    vimApi.defineAction(name, run);
    vimApi.mapCommand(keys, "action", name, {}, { context: "normal" });
  }
  function enableVim(enabled) {
    vim?.dispose();
    byId("ide-vim").setAttribute("aria-pressed", String(enabled));
    const bar = byId("ide-mode");
    bar.textContent = enabled ? "" : "Read-only";
    vim = enabled ? initVimMode(editor, bar) : undefined;
  }
  byId("ide-vim").addEventListener("click", () => {
    enableVim(!vim);
    editor.focus();
  });
  enableVim(true);

  function commentAt(line) {
    if (active?.changed.has(line)) comment({ path: active.path, line });
  }
  byId("ide-comment").addEventListener("click", () => commentAt(editor.getPosition()?.lineNumber));
  editor.onMouseDown(({ target }) => {
    if (target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) commentAt(target.position?.lineNumber);
  });
  editor.onDidChangeCursorPosition(updateCursor);
  void indexFiles().catch(() => { indexPromise = undefined; });

  return { reveal: (path, line) => open(path, { position: new monaco.Position(line, 1) }) };
}
