import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, realpath, rm, symlink, writeFile, access } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const dbImage = "neo4j@sha256:2aefe0454ba8f38cd08081a2ab1908a2aca6e9d9024bd97c6e4eef6c79855c57";

async function freePort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await promisify(socket.close).call(socket);
  return port;
}

function launch(program, args, cwd, env) {
  const child = spawn(program, args, { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  let error;
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => { output = (output + chunk).slice(-5000); });
  }
  child.on("error", (failure) => { error = failure; });
  return {
    child,
    check() {
      if (error) throw error;
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(output);
    },
    logs: () => output,
  };
}

async function stop(processHandle) {
  const child = processHandle?.child;
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit").then(() => true);
  try { process.kill(-child.pid, "SIGTERM"); } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
  if (await Promise.race([exited, delay(3000, false)])) return;
  try { process.kill(-child.pid, "SIGKILL"); } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
  await exited;
}

async function ready(url, label, processHandle) {
  for (let attempt = 0; attempt < 120; attempt++) {
    processHandle.check();
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(800) });
      if (response.ok) return;
    } catch {
      // The process may still be starting or reloading.
    }
    await delay(500);
  }
  throw new Error(label + " did not become ready.\n" + processHandle.logs());
}

function viteConfig({ appRoot, tooling, apiOrigin, viewerOrigin, webOrigin, id }) {
  const bridge = fileURLToPath(new URL("./bridge.js", import.meta.url));
  return `
import { readFile } from "node:fs/promises";
import appConfig from ${JSON.stringify(join(appRoot, "vite.config.ts"))};

export default {
  ...appConfig,
  root: ${JSON.stringify(appRoot)},
  envDir: false,
  plugins: [...(appConfig.plugins ?? []), {
    name: "terminology-live-review",
    enforce: "pre",
    configureServer(server) {
      server.middlewares.use("/__review_events.js", async (request, response) => {
        response.setHeader("Content-Type", "text/javascript");
        response.end(${JSON.stringify("window.__terminologyReview = " + JSON.stringify({ viewerOrigin, id }) + ";\n")} + await readFile(${JSON.stringify(bridge)}, "utf8"));
      });
    },
    transformIndexHtml() {
      return [{ tag: "script", attrs: { src: "/__review_events.js" }, injectTo: "head-prepend" }];
    },
    transform(source, filename) {
      if (filename.split("?")[0] === ${JSON.stringify(join(appRoot, "src/actions.tsx"))}) {
        return source.replaceAll("http://localhost:8000", "/__review_api");
      }
    },
  }],
  server: {
    ...appConfig.server,
    headers: {
      "Content-Security-Policy": ${JSON.stringify("connect-src 'self' " + webOrigin.replace("http:", "ws:") + "; frame-ancestors " + viewerOrigin)},
    },
    fs: { allow: [${JSON.stringify(appRoot)}, ${JSON.stringify(join(tooling, "frontend/node_modules"))}] },
    proxy: {
      "/__review_api": {
        target: ${JSON.stringify(apiOrigin)},
        rewrite: path => path.slice("/__review_api".length),
      },
    },
  },
};
`;
}

async function seed(apiOrigin) {
  for (const [name, definition] of [
    ["Graph database", "Stores data as nodes and relationships."],
    ["Knowledge graph", "Connects concepts and the relationships between them."],
  ]) {
    const response = await fetch(apiOrigin + "/terms/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, definition }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.status !== 201) throw new Error("Unable to seed the review database (" + response.status + ").");
  }
}

export async function startLive({ repository, tooling, head, viewerOrigin }) {
  const id = randomUUID();
  const directory = await realpath(await mkdtemp(join(tmpdir(), "terminology-review-")));
  const workspace = join(directory, "source");
  const container = "terminology-review-" + id;
  let api, web, database = false, worktree = false;
  let closing;
  const git = (args) => exec("git", ["-C", repository, ...args], { timeout: 120_000 });
  const docker = (args) => exec("docker", args, { timeout: 120_000 });

  function close() {
    return closing ??= (async () => {
      const actions = [stop(web), stop(api)];
      if (database) actions.push(docker(["rm", "-f", "-v", container]));
      const results = await Promise.allSettled(actions);
      const failed = results.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
      if (worktree) {
        const { stdout } = await exec("git", ["-C", workspace, "status", "--porcelain"]);
        if (stdout.trim()) return { workspace };
        await git(["worktree", "remove", "--force", workspace]);
      }
      await rm(directory, { recursive: true, force: true });
      return {};
    })();
  }

  try {
    try { await git(["cat-file", "-e", head + "^{commit}"]); } catch {
      await git(["fetch", "--no-tags", "origin", head]);
    }
    await git(["worktree", "add", "--detach", workspace, head]);
    worktree = true;

    const appRoot = join(workspace, "frontend");
    const python = join(tooling, "frontend/.e2e/venv/bin/python");
    const vite = join(tooling, "frontend/node_modules/vite/bin/vite.js");
    try { await Promise.all([access(python), access(vite)]); } catch {
      throw new Error("Install frontend dependencies and run the Terminology E2E setup in the tooling checkout first.");
    }
    for (const path of ["frontend/package-lock.json", "requirements.txt"]) {
      const [a, b] = await Promise.all([readFile(join(tooling, path)), readFile(join(workspace, path))]);
      if (!a.equals(b)) throw new Error("The tooling checkout and the reviewed commit use different " + path + ".");
    }
    await symlink(join(tooling, "frontend/node_modules"), join(appRoot, "node_modules"), "dir");

    const [apiPort, webPort] = [await freePort(), await freePort()];
    const apiOrigin = "http://127.0.0.1:" + apiPort;
    const webOrigin = "http://127.0.0.1:" + webPort;
    await docker(["run", "-d", "--name", container, "-p", "127.0.0.1::7687",
      "-e", "NEO4J_AUTH=none", "-e", "NEO4J_server_memory_heap_initial__size=256m",
      "-e", "NEO4J_server_memory_heap_max__size=256m", dbImage]);
    database = true;
    const { stdout } = await docker(["port", container, "7687/tcp"]);
    const bolt = stdout.trim();
    if (!/^127\.0\.0\.1:\d+$/.test(bolt)) throw new Error("The review database did not get a loopback port.");

    const env = {
      PATH: process.env.PATH, HOME: directory, TMPDIR: directory, LANG: "en_US.UTF-8",
      NEO4J_URI: "bolt://" + bolt, NEO4J_USERNAME: "", NEO4J_PASSWORD: "",
    };
    // Neo4j's port can open before it can run a query.
    await exec(python, ["-c", `
import os
import time
from neo4j import GraphDatabase

with GraphDatabase.driver(os.environ["NEO4J_URI"], auth=None) as driver:
    for attempt in range(60):
        try:
            driver.verify_connectivity()
            break
        except Exception:
            if attempt == 59:
                raise
            time.sleep(1)
`], { cwd: directory, env, timeout: 75_000 });

    api = launch(python, ["-m", "uvicorn", "api.main:app", "--app-dir", workspace,
      "--host", "127.0.0.1", "--port", String(apiPort), "--reload", "--reload-dir", join(workspace, "api")], directory, env);
    await ready(apiOrigin + "/", "FastAPI", api);
    await seed(apiOrigin);

    const config = join(directory, "vite.review.mjs");
    await writeFile(config, viteConfig({ appRoot, tooling, apiOrigin, viewerOrigin, webOrigin, id }));
    web = launch(process.execPath, [vite, appRoot, "--config", config,
      "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], appRoot, env);
    await ready(webOrigin + "/", "Terminology frontend", web);
    const requests = await fetch(webOrigin + "/src/actions.tsx", { signal: AbortSignal.timeout(10_000) });
    if (!requests.ok || !(await requests.text()).includes("/__review_api/terms/")) {
      throw new Error("Vite did not attach the isolated API route to the app's request module.");
    }

    return { id, workspace: resolve(workspace), origin: webOrigin, close };
  } catch (error) {
    await close().catch((cleanupError) => {
      error.message += "\nCleanup: " + cleanupError.message;
    });
    throw error;
  }
}
