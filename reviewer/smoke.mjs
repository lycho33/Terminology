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

  const boardNode = (layer) => page.getByRole("button", { name: "Open " + layer + " workflow" });
  const workflow = (layer) => page.getByRole("region", { name: layer + " workflow" });
  const storyStage = page.locator("#story-stage");
  const storyTitle = storyStage.getByRole("heading");
  const chooseFrame = (layer, frame) => workflow(layer).getByRole("button", { name: frame, exact: true }).click();
  const openSource = async (layer, frame) => {
    await boardNode(layer).click();
    await chooseFrame(layer, frame);
    await storyStage.getByRole("button", { name: "Open in editor for " + frame }).click();
  };

  await boardNode("Frontend").click();
  const frontendWorkflow = workflow("Frontend");
  await storyTitle.filter({ hasText: "Type a fragment" }).waitFor();
  await storyStage.locator(".frame-excerpt [data-active] code").filter({ hasText: "handleChange" }).waitFor();
  const image = storyStage.locator("img");
  assert.equal(await image.evaluate((node) => node.decode().then(() => node.naturalWidth)), 680);
  assert.ok((await image.boundingBox()).x < (await storyStage.locator(".frame-code").boundingBox()).x);
  await page.mouse.move(15, 550);
  await page.mouse.wheel(0, 420);
  await storyTitle.filter({ hasText: "Submit search" }).waitFor();
  assert.equal(await image.getAttribute("src"), "/frames/submit.png");
  assert.match(await storyStage.locator("#frame-file").textContent(), /actions.tsx:17/);
  const pinnedTop = (await storyStage.boundingBox()).y;
  await page.mouse.wheel(0, 420);
  await storyTitle.filter({ hasText: "Show matching terms" }).waitFor();
  assert.equal(await image.getAttribute("src"), "/frames/match.png");
  assert.ok(Math.abs((await storyStage.boundingBox()).y - pinnedTop) < 2);
  await page.mouse.wheel(0, 420);
  await storyTitle.filter({ hasText: "Open a term" }).waitFor();
  assert.equal(await image.getAttribute("src"), "/frames/open.png");
  await page.mouse.wheel(0, -840);
  await storyTitle.filter({ hasText: "Submit search" }).waitFor();
  await storyStage.getByRole("button", { name: "Next step", exact: true }).click();
  await storyTitle.filter({ hasText: "Show matching terms" }).waitFor();
  assert.equal(await frontendWorkflow.getByRole("button", { name: "Show matching terms", exact: true }).getAttribute("aria-current"), "step");
  const workflowFollowsWorkbench = await frontendWorkflow.evaluate((node) =>
    Boolean(document.querySelector(".workbench").compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING));
  assert.ok(workflowFollowsWorkbench);

  await boardNode("API").click();
  const apiWorkflow = workflow("API");
  await apiWorkflow.getByRole("heading", { name: "Build the term query" }).waitFor();
  await frontendWorkflow.waitFor({ state: "hidden" });
  assert.equal(await boardNode("API").getAttribute("aria-current"), "location");
  assert.equal(await apiWorkflow.getByRole("heading", { name: "API workflow" }).evaluate(
    (node) => node === document.activeElement), true);
  await chooseFrame("API", "Build the term query");
  const apiExcerpt = storyStage.locator('.frame-excerpt [data-active][data-line="70"] code');
  await apiExcerpt.filter({ hasText: "CONTAINS" }).waitFor();
  if (process.env.REVIEWER_ARCHITECTURE_SCREENSHOT) {
    await page.screenshot({ path: process.env.REVIEWER_ARCHITECTURE_SCREENSHOT });
  }
  await apiWorkflow.getByRole("button", { name: "Open in editor for Build the term query" }).click();
  await page.locator('#code .source-row[data-active][data-line="70"]').waitFor();
  assert.equal(await page.locator("#file").textContent(), "api/main.py");

  const canvas = page.locator("#architecture-canvas");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Reset board zoom" }).textContent(), "125%");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 12);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 - 125, bounds.y + 12);
  await page.mouse.up();
  assert.ok(await canvas.evaluate((node) => node.scrollLeft) > 0);
  await page.getByRole("button", { name: "Reset board zoom" }).click();
  assert.equal(await canvas.evaluate((node) => node.scrollLeft), 0);

  await page.setViewportSize({ width: 390, height: 844 });
  await boardNode("Neo4j").click();
  const databaseWorkflow = workflow("Neo4j");
  await storyStage.locator(".frame-excerpt code").filter({ hasText: "driver.execute_query" }).waitFor();
  const graphImage = await image.boundingBox();
  assert.ok(graphImage.y + graphImage.height < (await storyStage.locator(".frame-code").boundingBox()).y);
  await storyStage.getByRole("button", { name: "Next step", exact: true }).click();
  await storyTitle.filter({ hasText: "Return rows to the API" }).waitFor();
  assert.equal(await image.getAttribute("src"), "/frames/match.png");
  assert.ok(await databaseWorkflow.evaluate((node) => node.scrollWidth <= node.clientWidth));
  await databaseWorkflow.getByRole("link", { name: "Back to architecture" }).click();
  assert.equal(await page.evaluate(() => location.hash), "#architecture-title");
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.getByRole("heading", { name: "Architecture", exact: true }).scrollIntoViewIfNeeded();
  if (process.env.REVIEWER_BOARD_SCREENSHOT) {
    await page.screenshot({ path: process.env.REVIEWER_BOARD_SCREENSHOT });
  }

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
  assert.equal(await boardNode("Neo4j").getAttribute("aria-current"), "location");

  await openSource("API", "Build the term query");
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
  await openSource("Frontend", "Type a fragment");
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

  await openSource("API", "Build the term query");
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

  await chooseFrame("API", "Build the term query");
  await storyStage.getByRole("button", { name: "Comment on behavior" }).click();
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
  console.log("Scroll-driven storyboards, board zoom and pan, live edits, both comment paths, and worktree retention passed. GitHub writes were simulated.");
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
