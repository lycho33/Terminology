import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { createGitHub } from "./github.mjs";
import { createReviewer } from "./server.mjs";
import { pilot } from "./pilot.mjs";

const tooling = resolve(process.env.REVIEWER_TOOLING ?? ".");
const require = createRequire(join(tooling, "frontend/package.json"));
const { chromium } = require("playwright");
const github = createGitHub(pilot.repository);
const sent = [];
let moved = false;
const reviewer = await createReviewer({
  tooling,
  github: {
    ...github,
    async read(number) {
      const pr = await github.read(number);
      return moved ? { ...pr, head: "changed" } : pr;
    },
    async postLine(number, note) {
      sent.push({ number, kind: "line", ...note });
      return { url: "https://github.com/lycho33/Terminology/pull/12#simulated-inline" };
    },
    async postOverall(number, note) {
      sent.push({ number, kind: "overall", ...note });
      return { url: "https://github.com/lycho33/Terminology/pull/12#simulated-conversation" };
    },
  },
});
reviewer.server.listen(0, "127.0.0.1");
await once(reviewer.server, "listening");
const url = "http://127.0.0.1:" + reviewer.server.address().port;
let browser, preserved;
const originals = new Map();

try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  await page.goto(url);
  const started = page.waitForResponse((response) => response.url().endsWith("/api/live"), { timeout: 120_000 });
  await page.getByRole("button", { name: "Start live app" }).click();
  const liveResponse = await started;
  assert.ok(liveResponse.ok(), await liveResponse.text());
  await page.getByRole("button", { name: "Live app running" }).waitFor({ timeout: 120_000 });
  const config = await (await page.request.get(url + "/api/review")).json();
  const changedFile = join(config.live.workspace, "api/main.py");
  const original = await readFile(changedFile, "utf8");
  originals.set(changedFile, original);

  const app = page.frameLocator("#preview");
  const input = app.getByRole("textbox", { name: "Search Term" });
  await input.fill("base");
  await app.getByRole("button", { name: "Search", exact: true }).click();
  await app.getByRole("button", { name: "Graph database", exact: true }).waitFor();
  await page.locator("#observed").filter({ hasText: "Graph database" }).waitFor();
  await app.getByRole("button", { name: "Graph database", exact: true }).click();
  await app.getByText("Stores data as nodes and relationships.", { exact: true }).waitFor();

  await page.getByRole("button", { name: "Read matches", exact: true }).click();
  await page.getByRole("button", { name: "Edit live file" }).click();
  const editor = page.getByRole("textbox", { name: "Live source file" });
  const contents = await editor.inputValue();
  assert.equal(contents, original);
  assert.ok(contents.includes(" CONTAINS "));
  await editor.fill(contents.replace(" CONTAINS ", " STARTS WITH "));
  const save = page.waitForResponse((response) => response.url().endsWith("/api/save"));
  await page.getByRole("button", { name: "Save live file" }).click();
  assert.equal((await save).status(), 200);
  assert.match(await readFile(changedFile, "utf8"), /STARTS WITH/);

  // The API restarts after a Python edit. Wait for the new code on the real API.
  let changedBehavior = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await page.request.get(config.live.origin + "/__review_api/terms/?q=base");
    if (response.status() === 404) {
      changedBehavior = true;
      break;
    }
    await delay(250);
  }
  assert.ok(changedBehavior, "the live API uses the saved matching rule");
  await page.reload();
  await app.getByRole("textbox", { name: "Search Term" }).fill("base");
  await app.getByRole("button", { name: "Search", exact: true }).click();
  await app.getByRole("status").filter({ hasText: "No terms match" }).waitFor();
  await input.fill("graph");
  await app.getByRole("button", { name: "Search", exact: true }).click();
  await app.getByRole("button", { name: "Graph database", exact: true }).waitFor();
  if (process.env.REVIEWER_SCREENSHOT) await page.screenshot({ path: process.env.REVIEWER_SCREENSHOT, fullPage: true });

  const frontend = join(config.live.workspace, "frontend/src/terms/Term.tsx");
  await page.getByRole("button", { name: "Type a fragment", exact: true }).click();
  await page.getByRole("button", { name: "Edit live file" }).click();
  const frontSource = await editor.inputValue();
  originals.set(frontend, frontSource);
  assert.ok(frontSource.includes("No terms match"));
  await editor.fill(frontSource.replace("No terms match", "No matching terms for"));
  const frontSave = page.waitForResponse((response) => response.url().endsWith("/api/save"));
  await page.getByRole("button", { name: "Save live file" }).click();
  assert.equal((await frontSave).status(), 200);
  await input.fill("base");
  await app.getByRole("button", { name: "Search", exact: true }).click();
  await app.getByRole("status").filter({ hasText: "No matching terms for" }).waitFor();

  await page.getByRole("button", { name: "Read matches", exact: true }).click();
  await page.getByRole("button", { name: "Comment on line 70", exact: true }).click();
  await page.getByRole("textbox", { name: "Comment", exact: true }).fill("Check the substring rule.");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  assert.equal(sent.length, 0);
  await page.getByRole("button", { name: "Send to GitHub" }).click();
  await page.getByRole("link", { name: "Open on GitHub", exact: true }).waitFor();
  assert.deepEqual(sent[0], {
    number: 12, kind: "line", body: "Check the substring rule.", head: pilot.head,
    path: "api/main.py", line: 70, side: "RIGHT",
  });

  await page.getByRole("button", { name: "Comment on behavior" }).click();
  await page.getByRole("textbox", { name: "Comment", exact: true }).fill("The search shows a matching card.");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByRole("button", { name: "Send to GitHub" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(sent[1], { number: 12, kind: "overall", body: "The search shows a matching card." });

  moved = true;
  await page.getByRole("button", { name: "Comment on PR", exact: true }).click();
  await page.getByRole("textbox", { name: "Comment", exact: true }).fill("Keep this draft.");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByRole("button", { name: "Send to GitHub" }).click();
  await page.getByRole("alert").filter({ hasText: "changed or closed" }).waitFor();
  assert.equal(sent.length, 2);
  assert.deepEqual(browserErrors, []);
  await page.getByRole("button", { name: "Close comment" }).click();
  const stopped = page.waitForResponse((response) => response.url().endsWith("/api/live/stop"));
  await page.getByRole("button", { name: "Stop live app" }).click();
  const result = await stopped;
  assert.equal(result.status(), 200);
  preserved = (await result.json()).workspace;
  assert.equal(preserved, config.live.workspace);
  assert.match(await readFile(changedFile, "utf8"), /STARTS WITH/);
  await assert.rejects(page.request.get(config.live.origin + "/"));
  console.log("Live search, frontend and API edits, both comment paths, stale-PR rejection, and worktree retention passed. GitHub writes were simulated.");
} finally {
  if (!preserved) {
    for (const [file, source] of originals) await writeFile(file, source);
  }
  await browser?.close();
  await reviewer.close();
  if (preserved) {
    await promisify(execFile)("git", ["worktree", "remove", "--force", preserved]);
    await rm(dirname(preserved), { recursive: true, force: true });
  }
}
