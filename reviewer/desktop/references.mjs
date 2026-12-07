import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js";
import { getJavaScriptWorker, getTypeScriptWorker } from "monaco-editor/esm/vs/language/typescript/monaco.contribution.js";
import { parser } from "@lezer/python";

const pythonIndex = new WeakMap();

function pythonSymbols(model) {
  if (pythonIndex.has(model)) return pythonIndex.get(model);
  const text = model.getValue();
  const declarations = [];
  const calls = [];
  parser.parse(text).iterate({
    enter({ name, node }) {
      if (name === "FunctionDefinition" || name === "ClassDefinition") {
        const symbol = node.getChild("VariableName");
        if (!symbol) return;
        declarations.push({
          name: text.slice(symbol.from, symbol.to),
          range: monaco.Range.fromPositions(model.getPositionAt(symbol.from), model.getPositionAt(node.to)),
          selectionRange: monaco.Range.fromPositions(model.getPositionAt(symbol.from), model.getPositionAt(symbol.to)),
          kind: name === "FunctionDefinition" ? monaco.languages.SymbolKind.Function : monaco.languages.SymbolKind.Class,
        });
      } else if (name === "CallExpression") {
        const callee = node.firstChild;
        const symbol = callee?.name === "VariableName" ? callee : callee?.getChild("PropertyName");
        if (symbol) calls.push({ name: text.slice(symbol.from, symbol.to), offset: symbol.from });
      }
    },
  });
  const symbols = { declarations, calls };
  pythonIndex.set(model, symbols);
  return symbols;
}

export function pythonDeclarations(model) {
  return pythonSymbols(model).declarations;
}

function sourceLocation(model, position, declaration) {
  return {
    path: model.uri.path.slice(1),
    position,
    text: model.getLineContent(position.lineNumber).trim(),
    declaration,
  };
}

async function typescriptReferences(model, position, models) {
  const javascript = model.getLanguageId() === "javascript";
  const sources = new Map(models.filter((model) =>
    ["typescript", "javascript"].includes(model.getLanguageId())).map((model) => [model.uri.toString(), model]));
  const getWorker = javascript ? getJavaScriptWorker : getTypeScriptWorker;
  const worker = await (await getWorker())(...[...sources.values()].map((model) => model.uri));
  const resource = model.uri.toString();
  const offset = model.getOffsetAt(position);
  const [entries, definitions] = await Promise.all([
    worker.getReferencesAtPosition(resource, offset),
    worker.getDefinitionAtPosition(resource, offset),
  ]);
  const declared = new Set((definitions ?? []).map(({ fileName, textSpan }) => fileName + ":" + textSpan.start));
  return (entries ?? []).flatMap((entry) => {
    const target = sources.get(entry.fileName);
    if (!target || entry.isInString) return [];
    const { start } = entry.textSpan;
    return [sourceLocation(target, target.getPositionAt(start), declared.has(entry.fileName + ":" + start))];
  });
}

function pythonReferences(word, models) {
  return models.filter((model) => model.getLanguageId() === "python").flatMap((model) => {
    const { declarations, calls } = pythonSymbols(model);
    return [
      ...calls.filter(({ name }) => name === word).map(({ offset }) => sourceLocation(model, model.getPositionAt(offset), false)),
      ...declarations.filter(({ name }) => name === word)
        .map(({ selectionRange }) => sourceLocation(model, selectionRange.getStartPosition(), true)),
    ];
  });
}

export async function findReferences({ model, position, word }, models) {
  const language = model.getLanguageId();
  const items = language === "python" ? pythonReferences(word, models)
    : await typescriptReferences(model, position, models);
  return items.sort((a, b) => Number(a.declaration) - Number(b.declaration)
    || a.path.localeCompare(b.path) || a.position.lineNumber - b.position.lineNumber
    || a.position.column - b.position.column);
}

export function createReferenceView({ target, find, open, focusEditor }) {
  const panel = document.getElementById("ide-reference-panel");
  const list = document.getElementById("ide-reference-list");
  const title = document.getElementById("ide-reference-title");
  const status = document.getElementById("ide-reference-status");
  let items = [], selected = 0, revision = 0;

  function select(index, focusRow = false) {
    selected = index;
    for (const [index, row] of [...list.children].entries()) {
      const button = row.firstElementChild;
      button.tabIndex = index === selected ? 0 : -1;
      if (index === selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    const button = list.children[selected]?.firstElementChild;
    if (focusRow) button?.focus();
    else button?.scrollIntoView({ block: "nearest" });
  }

  function visit(index) {
    if (!items[index]) return;
    select(index);
    void open(items[index].path, { position: items[index].position, focus: true });
  }

  function move(direction, focusRow) {
    if (panel.hidden || !items.length) return;
    const index = Math.max(0, Math.min(items.length - 1, selected + direction));
    if (focusRow) select(index, true);
    else visit(index);
  }

  function close() {
    ++revision;
    panel.hidden = true;
    focusEditor();
  }
  document.getElementById("ide-reference-close").addEventListener("click", close);
  panel.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (["j", "k", "ArrowDown", "ArrowUp", "Escape"].includes(event.key)) {
      event.preventDefault();
      if (event.key === "Escape") close();
      else move(event.key === "j" || event.key === "ArrowDown" ? 1 : -1, true);
    }
  });

  async function show() {
    const request = ++revision;
    const search = target();
    panel.hidden = false;
    title.textContent = search ? "References to " + search.word : "References";
    status.textContent = search ? "Finding references…" : "Place the cursor on a function name.";
    items = [];
    list.replaceChildren();
    if (!search) return;
    try {
      const results = await find(search);
      if (request !== revision) return;
      items = results;
      const uses = results.filter(({ declaration }) => !declaration).length;
      const declarations = items.length - uses;
      const python = search.model.getLanguageId() === "python";
      status.textContent = (python ? uses + " Python call matches" : uses + (uses === 1 ? " reference" : " references"))
        + (declarations ? " · " + declarations + (declarations === 1 ? " declaration" : " declarations") : "");
      list.replaceChildren(...items.map(({ path, position, text, declaration }, index) => {
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.title = path;
        const place = document.createElement("span");
        place.textContent = path.split("/").at(-1) + ":" + position.lineNumber + (declaration ? " · Declaration" : "");
        const code = document.createElement("code");
        code.textContent = text;
        button.append(place, code);
        button.addEventListener("click", () => visit(index));
        row.append(button);
        return row;
      }));
      select(0, true);
    } catch (error) {
      if (request === revision) status.textContent = error.message;
    }
  }

  return { show, jump: (direction) => move(direction, false) };
}
