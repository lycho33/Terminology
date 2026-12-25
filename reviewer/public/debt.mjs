function el(tag, cls, txt) {
  const n = document.createElement(tag);
  n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
}
function drawCode(target, source, firstLine) {
  const pre = el("pre", "");
  const pattern =
    /(\/\/.*|"""[^"]*"""|"[^"]*"|\b(?:export|function|const|import|from|type|boolean|string|if|else|return|def|None|not|is|false|true|as|except|raise|try|CASE|END|THEN|MATCH|WHEN|RETURN|SET|IS|NOT|NULL)\b|\b\w+(?=\())/g;
  for (const [i, line] of source.split("\n").entries()) {
    const row = el("span", "ln"),
      code = el("span", "txt");
    row.dataset.no = firstLine + i;
    const indent = line.length - line.trimStart().length;
    code.style.setProperty("--wrap", indent + 2 + "ch");
    let pos = 0;
    for (const part of line.matchAll(pattern)) {
      code.append(document.createTextNode(line.slice(pos, part.index)));
      pos = part.index + part[0].length;
      const cl = part[0].startsWith("//")
        ? "comment"
        : part[0].startsWith('"')
          ? "str"
          : line[pos] === "("
            ? "fn"
            : "key";
      code.append(el("span", cl, part[0]));
    }
    code.append(document.createTextNode(line.slice(pos)));
    row.append(code);
    pre.append(row);
  }
  target.append(pre);
}

function sourceBlock(range, repository, changed = false) {
  const { ref, file, start, end, source, label } = range;
  const src = el("div", changed ? "excerpt new" : "excerpt");
  src.dataset.revision = ref.slice(0, 7);
  const bar = el("div", "file"),
    link = el("a", "");
  link.href = `https://github.com/${repository}/blob/${ref}/${file}#L${start}-L${end}`;
  link.target = "_blank";
  link.rel = "noopener";
  link.append(
    el("code", "", file + " · " + start + (end === start ? "" : "–" + end)),
  );
  bar.append(el("b", "", label), link);
  src.append(bar);
  drawCode(src, source, start);
  return src;
}

function renderEvidence(target, review, id, node) {
  const { debt, pilot } = review;
  const item = debt.findings[id];
  const ranges = debt.samples[id === "type" ? node : id];
  let previous;
  for (const range of ranges) {
    const changed = range.side === "after" && item.status === "resolved";
    if (previous !== range.side) {
      const heading = el("div", "heading");
      heading.append(
        el(
          "span",
          changed ? "positive" : "",
          range.side === "before" ? "Before" : "After",
        ),
        el("code", "", range.ref.slice(0, 7)),
      );
      target.append(heading);
      previous = range.side;
    }
    target.append(sourceBlock(range, pilot.repository, changed));
  }
  const test = debt.tests[id];
  const details = el("details", "evidence");
  details.append(
    el("summary", "", test ? "Test evidence · Inspected only" : "Source check"),
    el("p", "", item.evidence),
  );
  if (test) details.append(sourceBlock(test, pilot.repository));
  target.append(details);
}

export function mountDebt(root, review) {
  const { debt } = review;
  if (debt.status !== "ready") {
    const empty = el("div", "empty");
    empty.append(
      el("h2", "", "Technical debt · PR #" + review.pilot.number),
      el("p", "", debt.message),
      el(
        "p",
        "",
        "Open the source workspace below to inspect the changed files.",
      ),
    );
    root.replaceChildren(empty);
    return;
  }
  const { findings, skills, revision } = debt;
  const q = (s) => root.querySelector(s),
    all = (s) => [...root.querySelectorAll(s)];
  const groups = {
    api: ["name", "query"],
    form: ["consent", "save", "rename"],
    context: ["type"],
    action: ["type"],
    hook: ["type"],
  };
  let node = "api",
    task = "name",
    category = "resolved";

  function tagLabel(key) {
    const tag = el("span", "skill-tag", skills[key].name);
    tag.dataset.skill = key;
    return tag;
  }
  const items = Object.entries(findings);
  for (const btn of all("[data-group]")) {
    const total = items.filter(
      ([, item]) => item.status === btn.dataset.group,
    ).length;
    btn.textContent += " · " + total;
  }
  for (const { name, description, coverage } of Object.values(skills)) {
    const item = el("div", "");
    item.append(
      el("b", "", name),
      document.createTextNode(description),
      el("small", "", coverage),
    );
    q("#td-guide-items").append(item);
  }
  function showList(selected) {
    const list = q("#td-list");
    if (list.dataset.view !== category) {
      list.dataset.view = category;
      list.replaceChildren();
      if (category === "introduced") return;
      const header = el("div", "columns tiny");
      for (const label of [
        category === "resolved" ? "Cleanup" : "Remaining issue",
        "Playbook skills",
        "Component",
      ])
        header.append(el("span", "", label));
      list.append(header);
      for (const [k, item] of items) {
        if (item.status !== category) continue;
        const pick = el("button", "pick"),
          tags = el("span", "skills");
        pick.dataset.cleanup = k;
        for (const id of Object.keys(item.tags)) tags.append(tagLabel(id));
        pick.append(el("b", "", item.title), tags, el("span", "", item.area));
        list.append(pick);
      }
    }
    all("[data-cleanup]").forEach((x) =>
      x.setAttribute("aria-pressed", x.dataset.cleanup === selected),
    );
  }

  function diagram(component, id) {
    const api = component === "api",
      host = q(api ? "#td-api" : "#td-browser"),
      expanded = q("#td-expanded");
    if (expanded.parentNode !== host) host.append(expanded);
    all(".zone").forEach((zone) =>
      zone.classList.toggle("open", zone === host),
    );
    for (const button of all("[data-node]")) {
      button.setAttribute("aria-pressed", button.dataset.node === component);
      button.setAttribute("aria-expanded", button.dataset.node === component);
      button.setAttribute("aria-controls", "td-expanded");
    }
    const item = findings[id],
      options = q("#td-options");
    if (options.dataset.component !== component) {
      options.replaceChildren();
      options.dataset.component = component;
      if (groups[component].length > 1)
        for (const key of groups[component]) {
          const button = el("button", "", findings[key].label);
          button.dataset.task = key;
          options.append(button);
        }
    }
    all("[data-task]").forEach((button) =>
      button.setAttribute("aria-pressed", button.dataset.task === id),
    );
    const [http, database] = all(".wire");
    const local = id === "rename" || id === "type";
    const path = local
      ? (id === "rename" ? "Button click" : "Type imports") +
        " · no HTTP request"
      : ["name", "conflict", "consent"].includes(id)
        ? "POST /terms/ · PATCH /terms/{name}"
        : "PATCH /terms/{name}";
    http.replaceChildren(
      el("b", "", local ? "·" : "↓"),
      document.createTextNode(path),
    );
    database.replaceChildren(
      el("b", "", local ? "·" : "↓"),
      document.createTextNode(local ? "No database call" : "Database query"),
    );
    const box = q("#td-task");
    box.replaceChildren();
    for (const [side, ref] of [
      ["before", revision.base],
      ["after", revision.head],
    ]) {
      const panel = el(
        "div",
        "side " + side + (item.status === "remaining" ? " steady" : ""),
      );
      panel.append(
        el(
          "div",
          "tiny",
          (side === "before" ? "Before" : "After") + " · " + ref.slice(0, 7),
        ),
      );
      for (const [fn, what] of item[side]) {
        const row = el("div", "owner");
        row.append(el("code", "", fn), el("span", "", what));
        panel.append(row);
      }
      box.append(panel);
    }
  }
  function show() {
    const remaining = category === "remaining";
    const component = remaining ? "api" : node;
    const id = remaining ? "conflict" : task;
    diagram(component, id);
    all("[data-group]").forEach((button) =>
      button.setAttribute("aria-pressed", button.dataset.group === category),
    );
    showList(id);
    const result = q("#td-result");
    result.replaceChildren();
    if (category === "introduced") {
      result.append(
        el("h3", "", "No verified finding"),
        el(
          "p",
          "",
          "No new debt was verified in these selected examples. The review did not cover every change or skill.",
        ),
      );
      return;
    }
    const item = findings[id];
    result.append(
      el("b", "tiny", remaining ? "Remaining issue" : "Purpose"),
      el("h3", "headline", item.purpose),
    );
    const reasons = el("div", "tag-reasons");
    for (const [key, why] of Object.entries(item.tags)) {
      const row = el("div", "reason");
      row.append(tagLabel(key), el("span", "", why));
      reasons.append(row);
    }
    result.append(reasons, el("p", "subtle", item.note));
    renderEvidence(result, review, id, component);
  }
  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const data = button.dataset;
    if (data.group) category = data.group;
    else if (data.cleanup) {
      const item = findings[data.cleanup];
      category = item.status;
      if (category === "resolved") {
        task = data.cleanup;
        if (!groups[node].includes(task)) node = item.node;
      }
    } else if (data.node || data.task) {
      node = data.node || q("#td-options").dataset.component;
      task = data.task || groups[node][0];
      category = "resolved";
    }
    show();
  });
  show();
}
