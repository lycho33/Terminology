import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstat, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createGitHub, diffLines } from "./github.mjs";
import { architectureForReview } from "./architecture.mjs";
import { debtForReview } from "./debt.mjs";
import { renameManifest } from "./examples/rename.mjs";
import { startLive } from "./live.mjs";
import { pilot } from "./pilot.mjs";
import { canReadSource, loadWalkthrough, makeWalkthrough } from "./walkthrough.mjs";

const exec = promisify(execFile);
const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/app.mjs", ["app.mjs", "text/javascript; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ...["architecture.mjs", "architecture-icons.mjs", "debt.mjs"].map(file => ["/" + file, [file, "text/javascript; charset=utf-8"]]),
  ["/debt.css", ["debt.css", "text/css; charset=utf-8"]],
  ["/architecture.css", ["architecture.css", "text/css; charset=utf-8"]],
  ["/architecture.html", ["architecture.html", "text/html; charset=utf-8"]],
  ...["type", "submit", "match", "open"].map((id) => [`/frames/${id}.png`, [`frames/${id}.png`, "image/png"]]),
  ...[...pilot.steps.map(({ id }) => id), ...pilot.edgeCases.map(({ clip }) => clip).filter(Boolean)]
    .map((id) => [`/clips/${id}.webm`, [`clips/${id}.webm`, "video/webm"]]),
]);
const editorTypes = new Map([
  ["/ide/editor.js", "text/javascript"],
  ["/ide/editor.css", "text/css"],
  ["/ide/editor.worker.js", "text/javascript"],
  ["/ide/ts.worker.js", "text/javascript"],
  ["/ide/codicon.ttf", "font/ttf"],
]);

function serveVideo(request, response, data, type) {
  const headers = { "content-type": type, "accept-ranges": "bytes" };
  if (!request.headers.range) {
    response.writeHead(200, { ...headers, "content-length": data.length });
    response.end(data);
    return;
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
  const start = range?.[1] ? Number(range[1]) : Math.max(0, data.length - Number(range?.[2]));
  const end = range?.[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
  if (!range || start > end) {
    response.writeHead(416, { ...headers, "content-range": "bytes */" + data.length });
    response.end();
    return;
  }
  response.writeHead(206, {
    ...headers, "content-range": "bytes " + start + "-" + end + "/" + data.length,
    "content-length": end - start + 1,
  });
  response.end(data.subarray(start, end + 1));
}

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

function json(response, body, status = 200) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(body));
}

async function body(request) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 512_000) throw problem(413, "The request is too large.");
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    // Return the same error for malformed JSON and an unsupported body shape.
  }
  throw problem(400, "The request must contain a JSON object.");
}

const version = (source) => createHash("sha256").update(source).digest("hex");

async function sourceFile(workspace, path) {
  const expected = join(await realpath(workspace), path);
  if (!(await lstat(expected)).isFile() || await realpath(expected) !== expected) {
    throw problem(403, "The selected source file is outside the regular worktree files.");
  }
  return expected;
}

async function saveFile(file, content, expectedVersion) {
  if (version(await readFile(file)) !== expectedVersion) {
    throw problem(409, "This file changed after you opened it. Reload the source before saving.");
  }
  const temporary = file + ".review-" + randomUUID();
  try {
    await writeFile(temporary, content, { flag: "wx", mode: (await lstat(file)).mode & 0o777 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function createReviewer({
  repository = root,
  tooling = repository,
  github = createGitHub(pilot.repository),
  launch = startLive,
  playbackOnly = false,
  editorAssets,
  manifestPath = process.env.REVIEWER_WALKTHROUGH,
} = {}) {
  const customManifest = await loadWalkthrough(manifestPath);
  const git = (args) => exec("git", ["-C", repository, ...args], { timeout: 60_000, maxBuffer: 1_000_000 });
  const reviews = new Map();
  let closing = false;

  async function loadReview(number) {
    const [pr, files, viewer] = await Promise.all([github.read(number), github.files(number), github.viewer()]);
    const latest = await github.read(number);
    if (latest.head !== pr.head || latest.base !== pr.base) {
      throw problem(409, "The pull request moved while it opened. Reopen the review.");
    }
    const manifest = customManifest?.data.number === number ? customManifest :
      number === renameManifest.data.number ? renameManifest : null;
    const hasPilot = number === pilot.number && pr.head === pilot.head && manifest?.data.number !== number;
    const diff = new Map(files.map((file) => [file.filename, diffLines(file.patch)]));
    try { await git(["cat-file", "-e", pr.head + "^{commit}"]); } catch {
      await git(["fetch", "--no-tags", "origin", "refs/pull/" + number + "/head"]);
      await git(["cat-file", "-e", pr.head + "^{commit}"]);
    }
    const { stdout } = await git(["ls-tree", "-r", "-z", pr.head]);
    const tracked = stdout.split("\0").filter((row) => /^100(?:644|755) blob /.test(row))
      .map((row) => row.slice(row.indexOf("\t") + 1));
    const reviewedSources = new Set(tracked.filter((path) => canReadSource(path) &&
      (diff.has(path) || /^(?:frontend\/(?:src|e2e)\/|api\/|tests\/)/.test(path))));
    const readSource = async (file) => (await git(["show", pr.head + ":" + file])).stdout;
    const architectureResult = await architectureForReview({
      number, head: pr.head, pilot, hasPilot, manifest, sources: reviewedSources,
      lineCount: async path => (await readSource(path)).split("\n").length,
    });
    // Architecture-only manifests also supply source-workspace navigation.
    const navigationManifest = architectureResult.architecture && manifest?.data.number === number && !manifest.data.steps
      ? { ...manifest, data: { ...manifest.data,
          behavior: manifest.data.behavior || "Trace the behaviors covered by the reviewed tests.",
          steps: architectureResult.architecture.behaviors.flatMap(behavior => behavior.flow.map(step => ({
            title: step.title, detail: step.text, path: step.file, line: step.start,
            test: { path: behavior.test.file, line: behavior.test.start, assertion: behavior.assertion },
          }))),
        } }
      : manifest;
    const { walkthrough, recordings } = hasPilot
      ? { walkthrough: pilot, recordings: new Map() }
      : await makeWalkthrough({
        number, pr, files, sources: reviewedSources, manifest: navigationManifest, repository: pilot.repository,
        lineCount: async (path) => (await readSource(path)).split("\n").length,
      });
    const editable = new Set(hasPilot
      ? pilot.layers.flatMap(({ files }) => files.map(({ path }) => path))
      : [...reviewedSources].filter((path) => path.startsWith("frontend/src/") || path.startsWith("api/")));
    return {
      pr, viewer, diff, reviewedSources, readSource, walkthrough, recordings, editable, hasPilot, ...architectureResult,
      debt: await debtForReview(number, pr, git),
      unlisted: files.filter(({ filename }) => !reviewedSources.has(filename)).map(({ filename }) => filename),
      canLaunch: !playbackOnly && (hasPilot || pr.sameRepository === true),
      token: randomUUID(), saving: new Set(),
    };
  }

  async function reviewFor(number, refresh) {
    const pending = reviews.get(number);
    if (refresh && pending) {
      const review = await pending;
      if (!review.starting) {
        const latest = await github.read(number);
        if ((latest.head !== review.pr.head || latest.base !== review.pr.base || latest.state !== review.pr.state) &&
          reviews.get(number) === pending && !review.starting) reviews.delete(number);
      }
    }
    if (!reviews.has(number)) {
      reviews.set(number, loadReview(number).catch((error) => {
        reviews.delete(number);
        throw error;
      }));
    }
    return reviews.get(number);
  }

  const server = createServer(async (request, response) => {
    const origin = "http://127.0.0.1:" + server.address()?.port;
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    const editorStyle = editorAssets ? "; style-src 'self' 'unsafe-inline'" : "";
    response.setHeader("Content-Security-Policy", "default-src 'self'; frame-src http://127.0.0.1:*; img-src 'self' data:; object-src 'none'; base-uri 'none'" + editorStyle);
    try {
      if (request.headers.host !== new URL(origin).host) throw problem(403, "Use the reviewer's loopback address.");
      const url = new URL(request.url, origin);
      const path = url.pathname;
      const write = request.method === "POST";
      if (request.method === "GET" && assets.has(path)) {
        const [file, type] = assets.get(path);
        const data = await readFile(join(here, "public", file));
        if (type === "video/webm") serveVideo(request, response, data, type);
        else {
          response.writeHead(200, { "content-type": type });
          response.end(data);
        }
        return;
      }
      if (request.method === "GET" && editorAssets && editorTypes.has(path)) {
        const data = await readFile(join(editorAssets, path.slice("/ide/".length)));
        response.writeHead(200, { "content-type": editorTypes.get(path) });
        response.end(data);
        return;
      }
      if (request.method === "GET" && path === "/api/pull-requests") {
        json(response, await github.list());
        return;
      }
      if (!path.startsWith("/api/")) throw problem(404, "Page not found.");
      const selected = url.searchParams.get("pr") ?? String(pilot.number);
      const number = Number(selected);
      if (!/^[1-9]\d*$/.test(selected) || !Number.isSafeInteger(number)) {
        throw problem(400, "Enter a valid pull request number.");
      }
      if (write && request.headers.origin && request.headers.origin !== origin) {
        throw problem(403, "Open the reviewer to make a change.");
      }
      const review = write ? await reviews.get(number) : await reviewFor(number, path === "/api/review" && url.searchParams.get("refresh") === "1");
      if (write && (!review || request.headers["x-review-token"] !== review.token)) {
        throw problem(403, "Open the reviewer to make a change.");
      }
      const { pr, viewer, token, diff, reviewedSources, readSource, editable, saving, live } = review;
      if (request.method === "GET" && path === "/api/screenshot") {
        const path = review.recordings.get(url.searchParams.get("file"));
        if (!path) throw problem(404, "No screenshot is attached to this step.");
        const data = await readFile(path);
        response.writeHead(200, { "content-type": "image/png" });
        response.end(data);
        return;
      }
      if (request.method === "GET" && path === "/api/review") {
        json(response, { architecture: review.architecture, architectureStatus: review.architectureStatus, pilot: review.walkthrough, hasPilot: review.hasPilot, canLaunch: review.canLaunch,
          pr, viewer, token, debt: review.debt, changedFiles: [...diff.keys()], unlisted: review.unlisted,
          live: review.live, workspaceFiles: editorAssets ? [...reviewedSources].sort() : undefined });
        return;
      }
      if (write && path === "/api/live") {
        if (!review.canLaunch) throw problem(409, "This review opens in playback or source-only mode.");
        if (closing || review.stopping) throw problem(409, "Wait for the current app to stop.");
        review.starting ??= launch({ repository, tooling, head: pr.head, viewerOrigin: origin });
        let instance;
        try { instance = await review.starting; } catch (error) {
          review.starting = undefined;
          throw problem(503, "Live app could not start. " + error.message);
        }
        review.live = instance;
        json(response, { id: instance.id, origin: instance.origin, workspace: instance.workspace });
        return;
      }
      if (write && path === "/api/live/stop") {
        if (!live) throw problem(409, "There is no live app to stop.");
        if (saving.size) throw problem(409, "Wait for the source save to finish.");
        const instance = live;
        review.stopping ??= instance.close();
        const result = await review.stopping;
        if (review.live === instance) {
          review.live = review.starting = review.stopping = undefined;
        }
        json(response, result);
        return;
      }
      if (request.method === "GET" && path === "/api/source") {
        const file = url.searchParams.get("path");
        if (!reviewedSources.has(file)) throw problem(404, "Select a source file in the reviewed workspace.");
        const reviewed = await readSource(file);
        const working = live && editable.has(file) ? await readFile(await sourceFile(live.workspace, file), "utf8") : reviewed;
        json(response, { path: file, reviewed, working, version: version(working), lines: diff.get(file) ?? [], editable: editable.has(file) });
        return;
      }
      if (write && path === "/api/save") {
        const draft = await body(request);
        if (!live || review.stopping) throw problem(409, "Start the live app before saving source.");
        if (!editable.has(draft.path) || typeof draft.content !== "string" || typeof draft.version !== "string") {
          throw problem(400, "Choose a walkthrough source file and provide its editor contents.");
        }
        if (saving.has(draft.path)) throw problem(409, "A save is already running for this file.");
        saving.add(draft.path);
        try {
          await saveFile(await sourceFile(live.workspace, draft.path), draft.content, draft.version);
        } finally {
          saving.delete(draft.path);
        }
        json(response, { version: version(draft.content) });
        return;
      }
      if (write && path === "/api/comment") {
        const draft = await body(request);
        const text = typeof draft.body === "string" ? draft.body.trim() : "";
        if (!text || text.length > 10_000) throw problem(400, "Enter a comment of 1 to 10,000 characters.");
        if (!["line", "overall"].includes(draft.kind)) throw problem(400, "Choose an inline or overall comment.");
        if (draft.kind === "line" && (!reviewedSources.has(draft.path) ||
            !diff.get(draft.path)?.some(({ line, side }) => line === draft.line && side === draft.side))) {
          throw problem(400, "Choose a line from the reviewed GitHub diff.");
        }
        const current = await github.read(number);
        if (current.state !== "open" || current.head !== pr.head || current.base !== pr.base) {
          throw problem(409, "The pull request changed or closed. Keep the draft. Stop the live app if it is running, then reopen the review.");
        }
        try {
          const result = draft.kind === "line"
            ? await github.postLine(number, {
              body: text, head: pr.head, path: draft.path, line: draft.line, side: draft.side,
            })
            : await github.postOverall(number, { body: text });
          json(response, result, 201);
        } catch {
          throw problem(502, "GitHub did not confirm the comment. Check the PR before retrying.");
        }
        return;
      }
      throw problem(404, "Page not found.");
    } catch (error) {
      if (!error.status) console.error(error.message);
      if (!response.headersSent) json(response, { error: error.status ? error.message : "The reviewer could not complete the request." }, error.status ?? 500);
      else response.end();
    }
  });

  return {
    server,
    async close() {
      closing = true;
      server.close();
      const results = await Promise.all([...reviews.values()].map(async (loading) => {
        const review = await loading.catch(() => undefined);
        if (!review) return;
        const started = await review.starting?.catch(() => undefined);
        return review.stopping ?? (review.live ?? started)?.close();
      }));
      return results.find((result) => result?.workspace);
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { buildEditor } = await import("./build-editor.mjs");
  const reviewer = await createReviewer({
    editorAssets: await buildEditor(),
    tooling: process.env.REVIEWER_TOOLING ? resolve(process.env.REVIEWER_TOOLING) : root,
  });
  reviewer.server.listen(0, "127.0.0.1", () => {
    console.log("Terminology review: http://127.0.0.1:" + reviewer.server.address().port);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, async () => {
      try {
        const result = await reviewer.close();
        if (result?.workspace) console.log("Kept edited worktree: " + result.workspace);
      } catch (error) {
        console.error("Unable to finish review cleanup:", error.message);
        process.exitCode = 1;
      }
    });
  }
}
