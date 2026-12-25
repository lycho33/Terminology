import { renderArchitectureIcons } from "./architecture-icons.mjs";

export async function mountArchitecture(
  container,
  { review, readSource, onOpenSource },
) {
  const response = await fetch("/architecture.html");
  if (!response.ok) throw new Error("Architecture template unavailable.");
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  container.replaceChildren(template.content.cloneNode(true));
  const root = container.querySelector("#term-flow"),
    $ = (s) => root.querySelector(s),
    $$ = (s) => [...root.querySelectorAll(s)];
  renderArchitectureIcons(root);
  $("[data-review-title]").textContent =
    "PR #" + review.pilot.number + " · " + review.pr.title;
  $("[data-revision-link]").textContent =
    "Reviewed commit " + review.pr.head.slice(0, 7);
  $("[data-revision-link]").href =
    "https://github.com/" +
    review.pilot.repository +
    "/commit/" +
    review.pr.head;
  const behaviors = review.architecture?.behaviors || [];
  if (!behaviors.length) {
    $(".empty-state").hidden = false;
    $(".empty-state").textContent =
      review.architectureStatus ||
      "No behavior walkthrough is attached to this revision. Open the source workspace to inspect its changed files and tests.";
    [
      ".intro",
      ".flow-message",
      ".stage",
      ".transport",
      ".playback-track",
      ".timeline",
      ".inspect",
    ].forEach((s) => ($(s).hidden = true));
    return;
  }
  const componentLabels = new Map(
    $$(".node").map((node) => [
      node.dataset.node,
      {
        label: node.querySelector(".node-label").textContent,
        code: node.querySelector("code").textContent,
      },
    ]),
  );
  function visualFor(s) {
    return (
      s.visual || {
        tone: "normal",
        message: s.title,
        nodes: { [s.node]: "Active" },
        motions: s.edges.map(([from, to]) => ({
          from,
          to,
          label: "Data",
          kind: "normal",
        })),
      }
    );
  }
  function applyVisual(s) {
    const visual = visualFor(s);
    root.dataset.flowTone = visual.tone;
    $(".flow-message").textContent = visual.message;
    $(".flow-message").dataset.tone = visual.tone;
    $$(".node").forEach((n) => {
      const id = n.dataset.node;
      n.classList.toggle("is-failed", (visual.failed || []).includes(id));
      n.classList.toggle("is-muted", (visual.muted || []).includes(id));
      n.classList.toggle("is-restored", (visual.restored || []).includes(id));
      n.querySelector(".node-status").textContent = visual.nodes?.[id] || "";
    });
    $(".api").classList.toggle(
      "is-unreached",
      (visual.muted || []).includes("api"),
    );
    $(".db").classList.toggle("is-offline", !!visual.dbOffline);
    $(".db").classList.toggle(
      "is-restored",
      (visual.restored || []).includes("db"),
    );
    $(".db .system-foot").textContent = visual.dbOffline
      ? "RECORDS STORED · NO ACCESS"
      : "EXAMPLE RECORDS";
    return visual;
  }
  function draw(motionEnabled, seek = 0) {
    animations.forEach((a) => a.cancel());
    animations = [];
    const visual = visualFor(list()[index]);
    const svg = $(".wires");
    svg.replaceChildren();
    const box = $(".stage").getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    const ns = "http://www.w3.org/2000/svg";
    const elem = (tag, attrs = {}) => {
      const e = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      return e;
    };
    const defs = elem("defs"),
      marker = elem("marker", {
        id: "term-arrow",
        viewBox: "0 0 10 10",
        refX: 9,
        refY: 5,
        markerWidth: 5,
        markerHeight: 5,
        orient: "auto-start-reverse",
      }),
      arrow = elem("path", { d: "M 1 1 L 9 5 L 1 9" });
    arrow.style.stroke = "context-stroke";
    marker.append(arrow);
    defs.append(marker);
    svg.append(defs);
    const all = [
      ["form", "context"],
      ["context", "query"],
      ["query", "action"],
      ["action", "api"],
      ["api", "driver"],
      ["driver", "db"],
    ];
    function path(a, b, kind = "base") {
      const ra = $(`[data-node="${a}"]`).getBoundingClientRect(),
        rb = $(`[data-node="${b}"]`).getBoundingClientRect();
      let x1 = ra.x - box.x + ra.width / 2,
        y1 = ra.y - box.y + ra.height / 2,
        x2 = rb.x - box.x + rb.width / 2,
        y2 = rb.y - box.y + rb.height / 2;
      const horizontal = Math.abs(x2 - x1) > Math.abs(y2 - y1);
      if (horizontal) {
        const direction = Math.sign(x2 - x1);
        x1 += (direction * ra.width) / 2;
        x2 -= (direction * rb.width) / 2;
      } else {
        const direction = Math.sign(y2 - y1);
        y1 += (direction * ra.height) / 2;
        y2 -= (direction * rb.height) / 2;
      }
      const d = horizontal
        ? `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`
        : `M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}`;
      const p = elem("path", {
        d,
        class: "route " + kind,
        "data-from": a,
        "data-to": b,
      });
      if (kind !== "blocked") p.setAttribute("marker-end", "url(#term-arrow)");
      svg.append(p);
      return p;
    }
    const isBroken = (a, b) =>
      visual.breakLink && [a, b].every((n) => visual.breakLink.includes(n));
    all.forEach(([a, b]) => {
      if (!isBroken(a, b)) path(a, b);
    });
    let brokenPath = null;
    if (visual.breakLink) {
      const [a, b] = visual.breakLink;
      brokenPath = path(a, b, "blocked");
      const len = brokenPath.getTotalLength();
      brokenPath.setAttribute(
        "stroke-dasharray",
        `${len * 0.43} ${len * 0.14} ${len * 0.43}`,
      );
      const mid = brokenPath.getPointAtLength(len * 0.5);
      const mark = elem("g", {
        class: "break-mark",
        transform: `translate(${mid.x},${mid.y})`,
      });
      mark.append(
        elem("circle", { r: 10 }),
        elem("path", { d: "M -4 -4 L 4 4 M 4 -4 L -4 4" }),
      );
      svg.append(mark);
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    (visual.motions || []).forEach((m, i) => {
      const p = m.kind === "blocked" ? brokenPath : path(m.from, m.to, m.kind);
      if (!p) return;
      const len = p.getTotalLength(),
        packet = elem("g", {
          class: "packet " + m.kind,
          "data-packet": m.label,
          "data-kind": m.kind,
        });
      const width = Math.max(32, m.label.length * 6 + 12);
      packet.append(
        elem("rect", { x: -width / 2, y: -10, width, height: 20, rx: 4 }),
      );
      const label = elem("text", {
        "text-anchor": "middle",
        "dominant-baseline": "central",
      });
      label.textContent = m.label;
      packet.append(label);
      svg.append(packet);
      const end = p.getPointAtLength(len * (m.kind === "blocked" ? 0.37 : 0.8));
      packet.style.transform = `translate(${end.x}px,${end.y}px)`;
      if (motionEnabled && !reduced) {
        const frames = Array.from({ length: 41 }, (_, n) => {
          let t = n / 40;
          if (m.kind === "blocked")
            t = t < 0.65 ? (t / 0.65) * 0.4 : 0.4 - ((t - 0.65) / 0.35) * 0.03;
          const q = p.getPointAtLength(len * t);
          return {
            transform: `translate(${q.x}px,${q.y}px)`,
            opacity: n === 40 && m.kind !== "blocked" ? 0 : 1,
          };
        });
        animations.push(
          packet.animate(frames, {
            duration: 1100,
            delay: i * 700,
            fill: "both",
            easing: "ease-in-out",
          }),
        );
      }
    });
    if (motionEnabled && !reduced) {
      const targets = visual.dbOffline
        ? [$(".db")]
        : visual.tone === "error"
          ? $$(".node.is-failed")
          : visual.tone === "success"
            ? $$(".node.is-restored")
            : $$(".node.active");
      targets.forEach((n) =>
        animations.push(
          n.animate(
            [
              { transform: "translateY(0)" },
              { transform: "translateY(-3px)" },
              { transform: "translateY(0)" },
            ],
            { duration: 500, iterations: 1 },
          ),
        ),
      );
    }
    if (motionEnabled) {
      animations.forEach((a) => {
        if (seek > 0) a.currentTime = seek;
        if (paused) a.pause();
      });
    }
  }

  let playing = false,
    paused = false,
    progressAnimation = null,
    playbackRun = 0;
  let playbackMode = null,
    stepDuration = 0,
    remainingMs = 0,
    startedAt = 0;
  function updateControls() {
    $('[data-command="pause"]').disabled = !playing && !paused;
    $('[data-command="pause"]').textContent = paused ? "Resume" : "Pause";
    $('[data-command="play"]').setAttribute(
      "aria-pressed",
      String(playbackMode === "flow" && (playing || paused)),
    );
    $('[data-command="step"]').setAttribute(
      "aria-pressed",
      String(playbackMode === "step" && (playing || paused)),
    );
    if (paused)
      $(".playback-status").textContent =
        `Paused · ${playbackMode === "flow" ? "flow" : "step"} ${index + 1} · Resume continues here`;
    else if (playing)
      $(".playback-status").textContent =
        playbackMode === "flow"
          ? `Playing flow · ${index + 1} of ${list().length} · advances automatically`
          : `Playing step ${index + 1} only · stops here`;
  }
  function stop(completed = false) {
    clearTimeout(timer);
    timer = null;
    playbackRun++;
    playing = false;
    paused = false;
    playbackMode = null;
    progressAnimation?.cancel();
    progressAnimation = null;
    root.getAnimations({ subtree: true }).forEach((a) => {
      try {
        a.finish();
      } catch {
        a.cancel();
      }
    });
    animations = [];
    $(".playback-fill").style.transform = completed ? "scaleX(1)" : "scaleX(0)";
    $(".playback-status").textContent = completed
      ? "Flow complete · stopped at the last step"
      : "Play the whole flow or only the selected step.";
    updateControls();
  }
  function elapsedMs() {
    return Math.min(
      stepDuration,
      Math.max(
        0,
        stepDuration -
          remainingMs +
          (playing ? performance.now() - startedAt : 0),
      ),
    );
  }
  function armTimer() {
    const run = playbackRun;
    startedAt = performance.now();
    timer = setTimeout(() => {
      if (!playing || run !== playbackRun) return;
      if (playbackMode === "step") {
        stop();
        $(".playback-fill").style.transform = "scaleX(1)";
        $(".playback-status").textContent =
          `Step ${index + 1} complete · stopped here`;
        return;
      }
      if (index === list().length - 1) {
        stop(true);
        return;
      }
      setStep(index + 1, true);
      scheduleStep();
    }, remainingMs);
  }
  function scheduleStep() {
    const visual = visualFor(list()[index]);
    stepDuration = Math.max(3000, (visual.motions?.length || 0) * 700 + 1300);
    remainingMs = stepDuration;
    progressAnimation?.cancel();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      $(".playback-fill").style.transform = "scaleX(1)";
    } else {
      progressAnimation = $(".playback-fill").animate(
        [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
        { duration: stepDuration, fill: "forwards" },
      );
    }
    updateControls();
    armTimer();
  }
  function startPlayback(mode) {
    stop();
    playbackMode = mode;
    playing = true;
    paused = false;
    if (mode === "flow") index = 0;
    render(true);
    scheduleStep();
  }
  function togglePause() {
    if (playing) {
      remainingMs = Math.max(0, remainingMs - (performance.now() - startedAt));
      clearTimeout(timer);
      timer = null;
      playing = false;
      paused = true;
      root.getAnimations({ subtree: true }).forEach((a) => {
        if (a.playState === "running" || a.pending) a.pause();
      });
    } else if (paused) {
      paused = false;
      playing = true;
      root.getAnimations({ subtree: true }).forEach((a) => {
        if (a.playState === "paused") a.play();
      });
      armTimer();
    }
    updateControls();
  }
  function selectStep(i) {
    stop();
    setStep(i, false);
  }
  let scenario = behaviors[0].id,
    index = 0,
    timer = null,
    animations = [],
    codeMode = "source";
  const current = () =>
    behaviors.find((b) => b.id === scenario) || behaviors[0];
  const list = () => current().flow;
  const url = (file, line) =>
    `https://github.com/${review.pilot.repository}/blob/${review.pr.head}/${file.split("/").map(encodeURIComponent).join("/")}#L${line}`;
  $$(".node").forEach((n) => {
    const badge = document.createElement("span");
    badge.className = "node-status";
    n.append(badge);
  });
  for (const group of ["Main behavior", "Edge cases"]) {
    const g = document.createElement("optgroup");
    const items = behaviors.filter((b) => b.group === group);
    g.label = `${group} (${items.length})`;
    for (const b of items) {
      const o = document.createElement("option");
      o.value = b.id;
      o.textContent = b.name;
      g.append(o);
    }
    $("#term-behavior").append(g);
  }
  function setStep(i, motion = false) {
    index = Math.max(0, Math.min(i, list().length - 1));
    render(motion);
  }
  function setText(s, t) {
    $(s).textContent = t;
  }
  let sourceRequest = 0;
  const sourceCache = new Map();
  async function showCode(s) {
    const requestId = ++sourceRequest;
    $(".file").textContent = s.file + ":" + s.start;
    $(".file").href = url(s.file, s.start);
    $(".code").classList.remove("source-error");
    $(".code").textContent = "Loading reviewed source…";
    $("[data-open-source]").disabled = true;
    try {
      if (!sourceCache.has(s.file))
        sourceCache.set(
          s.file,
          readSource(s.file).catch((error) => {
            sourceCache.delete(s.file);
            throw error;
          }),
        );
      const result = await sourceCache.get(s.file);
      if (requestId !== sourceRequest) return;
      $(".code").replaceChildren();
      result.reviewed
        .split("\n")
        .slice(s.start - 1, s.end)
        .forEach((line, n) => {
          const row = document.createElement("span");
          row.className = "code-row";
          const number = document.createElement("span");
          number.className = "line-no";
          number.textContent = s.start + n;
          const code = document.createElement("span");
          code.className = "src";
          code.textContent = line || " ";
          row.append(number, code);
          $(".code").append(row);
        });
      $("[data-open-source]").disabled = false;
    } catch (error) {
      if (requestId !== sourceRequest) return;
      $(".code").classList.add("source-error");
      $(".code").textContent = "Source unavailable: " + error.message;
    }
  }
  function updateCode() {
    showCode(codeMode === "test" ? current().test : list()[index]);
    $$("[data-code-mode]").forEach((b) =>
      b.setAttribute("aria-pressed", b.dataset.codeMode === codeMode),
    );
  }
  function render(motion = false) {
    const s = list()[index],
      b = current();
    $("#term-behavior").value = scenario;
    $("h2").textContent = b.name;
    $$(".node").forEach((node) => {
      const label =
        b.components?.[node.dataset.node] ||
        componentLabels.get(node.dataset.node);
      node.querySelector(".node-label").textContent = label.label;
      node.querySelector("code").textContent = label.code;
    });
    $(".intro .status").textContent =
      b.group + " · " + b.kind + " · source-based simulation";
    $(".db-data").textContent = b.records || "";
    $(".db-data").style.whiteSpace = "pre-line";
    $(".timeline").replaceChildren();
    list().forEach((st, i) => {
      const button = document.createElement("button");
      button.className =
        "step" + (i === index ? " active" : i < index ? " done" : "");
      button.setAttribute("aria-current", i === index ? "step" : "false");
      const n = document.createElement("span");
      n.textContent = String(i + 1).padStart(2, "0");
      button.append(n, document.createTextNode(st.label));
      button.onclick = () => selectStep(i);
      $(".timeline").append(button);
    });
    $$(".node").forEach((n) => {
      n.classList.toggle("active", n.dataset.node === s.node);
      n.classList.toggle(
        "done",
        list()
          .slice(0, index)
          .some((st) => st.node === n.dataset.node),
      );
      n.setAttribute("aria-pressed", n.dataset.node === s.node);
    });
    $(".db").classList.toggle("active", s.node === "db");
    Object.entries(s.values).forEach(([k, val]) =>
      setText(`[data-value="${k}"]`, val),
    );
    ["where", "title", "text", "before", "after", "change"].forEach((k) =>
      setText(`[data-detail="${k}"]`, s[k]),
    );
    updateCode();
    $(".counter").textContent =
      `${String(index + 1).padStart(2, "0")} / ${String(list().length).padStart(2, "0")} · ${s.label}`;
    back.disabled = index === 0;
    next.disabled = index === list().length - 1;
    $(".evidence").replaceChildren();
    const a = document.createElement("a");
    a.href = url(b.test.file, b.test.start);
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Test assertions";
    $(".evidence").append(
      a,
      document.createTextNode(
        " · " +
          b.assertion +
          " Tests inspected, not run here. Internal handoffs are traced from source.",
      ),
    );
    applyVisual(s);
    requestAnimationFrame(() => draw(motion));
  }
  $("#term-behavior").onchange = (e) => {
    stop();
    scenario = e.target.value;
    codeMode = "source";
    setStep(0, false);
  };
  const back = $('[data-command="prev"]');
  const next = $('[data-command="next"]');
  back.onclick = () => selectStep(index - 1);
  next.onclick = () => selectStep(index + 1);
  document.addEventListener("keydown", (event) => {
    if (container.hidden) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const { target } = event;
    if (
      event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      (target !== document.body && !root.contains(target)) ||
      target.isContentEditable || target.closest("input, textarea, select") ||
      document.querySelector("dialog[open]")
    ) return;

    const button = event.key === "ArrowLeft" ? back : next;
    if (button.disabled) return;
    event.preventDefault();
    button.click();
  });
  $('[data-command="play"]').onclick = () => startPlayback("flow");
  $('[data-command="step"]').onclick = () => startPlayback("step");
  $('[data-command="pause"]').onclick = togglePause;
  $$("[data-code-mode]").forEach(
    (b) =>
      (b.onclick = () => {
        codeMode = b.dataset.codeMode;
        updateCode();
      }),
  );
  $$(".node").forEach(
    (b) =>
      (b.onclick = () => {
        stop();
        const node = b.dataset.node;
        const matches = list()
          .map((s, i) => ({ s, i }))
          .filter((x) => x.s.node === node);
        if (matches.length) {
          codeMode = "source";
          const target = matches.find((x) => x.i >= index) || matches[0];
          setStep(target.i);
        } else {
          $(".playback-status").textContent =
            "This component has no source step in the selected behavior.";
        }
      }),
  );
  let stageSize = "";
  new ResizeObserver(() => {
    if (container.hidden) return;
    const r = $(".stage").getBoundingClientRect();
    const size = r.width + ":" + r.height;
    if (size === stageSize) return;
    stageSize = size;
    draw(playing || paused, playing || paused ? elapsedMs() : 0);
  }).observe($(".stage"));

  $("[data-open-source]").onclick = () => {
    stop();
    const s = codeMode === "test" ? current().test : list()[index];
    onOpenSource({
      ...s,
      name: codeMode === "test" ? "Test assertions" : s.title,
      behavior: current().name,
    });
  };
  window.addEventListener("pagehide", () => stop(), { once: true });
  render(false);
  return { pause() { if (playing) togglePause(); } };
}
