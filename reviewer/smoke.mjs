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
    async list() {
      return [{ number: 42, title: "A second review" }];
    },
    async files(number) {
      return github.files(number === 42 ? pilot.number : number);
    },
    async read(number) {
      const pr = await github.read(number === 42 ? pilot.number : number);
      if (number === 42) return { ...pr, number, url: pr.url.replace(/12$/, "42"), title: "A second review" };
      // The historical example can be closed. Comment writes use this open-PR fixture.
      return { ...pr, state: "open", head: moved ? "changed" : pr.head };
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
  await page.goto(url + "/?view=live");
  await page.locator("#source-workspace > summary").click();

  const boardNode = (layer) => page.getByRole("button", { name: "Open " + layer + " workflow" });
  const workflow = (layer) => page.getByRole("region", { name: layer + " workflow" });
  const functionPanel = page.getByRole("region", { name: "Functions for this step" });
  const appPanel = page.getByRole("region", { name: "Live Terminology" });
  const chooseFrame = (layer, frame) => workflow(layer).getByRole("button", { name: frame, exact: true }).click();
  const editorLink = functionPanel.getByRole("link", { name: "Open in editor" });
  const functionButton = (name) => functionPanel.getByRole("button", { name, exact: true });

  await boardNode("Frontend").click();
  const frontendWorkflow = workflow("Frontend");
  await page.locator('#code [data-active][data-line="17"]').filter({ hasText: "setLookupTerm" }).waitFor();
  assert.ok((await appPanel.boundingBox()).x < (await functionPanel.boundingBox()).x);
  assert.equal(await editorLink.count(), 0);

  await chooseFrame("Frontend", "Submit search");
  assert.equal(await functionButton("handleSearchSubmit").getAttribute("aria-pressed"), "true");
  const code = page.locator("#code");
  const vimPosition = page.locator("#vim-position");
  await code.locator('[data-active][data-line="25"]').waitFor();
  await functionPanel.getByRole("button", { name: "Focus code" }).click();
  await code.press("BracketRight");
  await code.press("m");
  await code.locator('[data-line="12"] .vim-caret').filter({ hasText: "T" }).waitFor();
  assert.equal(await functionButton("TermProvider").getAttribute("aria-pressed"), "true");
  await code.press("BracketRight");
  await code.press("m");
  await code.locator('[data-line="29"] .vim-caret').filter({ hasText: "u" }).waitFor();
  assert.equal(await functionButton("useSearchTerm").getAttribute("aria-pressed"), "true");
  await code.press("BracketLeft");
  await code.press("m");
  await code.locator('[data-line="12"] .vim-caret').waitFor();
  assert.equal(await functionButton("TermProvider").getAttribute("aria-pressed"), "true");

  await functionButton("useSearchTerm").click();
  await code.locator('[data-active][data-line="34"]').filter({ hasText: "searchTerms" }).waitFor();
  await functionPanel.getByRole("button", { name: "Focus code" }).click();
  for (let index = 0; index < 4; index++) await code.press("w");
  const callSite = await vimPosition.textContent();
  await code.press("g");
  await code.press("d");
  await code.locator('[data-line="11"] .vim-caret').filter({ hasText: "s" }).waitFor();
  assert.equal(await functionButton("searchTerms").getAttribute("aria-pressed"), "true");
  await code.press("Control+o");
  await code.locator('[data-line="34"] .vim-caret').filter({ hasText: "s" }).waitFor();
  assert.equal(await vimPosition.textContent(), callSite);
  await code.press("Control+i");
  await code.locator('[data-line="11"] .vim-caret').filter({ hasText: "s" }).waitFor();
  await code.press("G");
  await code.locator('[data-line="46"] .vim-caret').waitFor();
  await code.press("g");
  await code.press("g");
  await code.locator('[data-line="11"] .vim-caret').waitFor();
  await code.press("BracketRight");
  await code.press("m");
  await code.locator('[data-line="437"] .vim-caret').filter({ hasText: "T" }).waitFor();
  assert.equal(await frontendWorkflow.getByRole("button", { name: "Show matching terms", exact: true })
    .getAttribute("aria-current"), "step");
  await code.press("Control+o");
  await code.locator('[data-line="11"] .vim-caret').waitFor();

  await boardNode("API").click();
  const apiWorkflow = workflow("API");
  await apiWorkflow.getByRole("button", { name: "Build the term query", exact: true }).waitFor();
  await frontendWorkflow.waitFor({ state: "hidden" });
  assert.equal(await boardNode("API").getAttribute("aria-current"), "location");
  assert.equal(await apiWorkflow.getByRole("heading", { name: "API workflow" }).evaluate(
    (node) => node === document.activeElement), true);
  await chooseFrame("API", "Build the term query");
  const apiExcerpt = page.locator('#code [data-active][data-line="70"] code');
  await apiExcerpt.filter({ hasText: "CONTAINS" }).waitFor();
  assert.equal(await page.locator("#file").textContent(), "api/main.py:70");

  const canvas = page.locator("#architecture-canvas");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Reset board zoom" }).textContent(), "125%");
  await canvas.scrollIntoViewIfNeeded();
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
  await page.locator('#code [data-active][data-line="15"]').filter({ hasText: "driver.execute_query" }).waitFor();
  assert.ok((await appPanel.boundingBox()).y < (await functionPanel.boundingBox()).y);
  await chooseFrame("Neo4j", "Return rows to the API");
  await page.locator('#code [data-active][data-line="16"]').filter({ hasText: "record.data()" }).waitFor();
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
  await boardNode("Frontend").click();
  await input.pressSequentially("base");
  await chooseFrame("Frontend", "Submit search");
  assert.equal(await input.inputValue(), "base");
  await app.getByRole("button", { name: "Search", exact: true }).click();
  await app.getByRole("button", { name: "Graph database", exact: true }).waitFor();
  await page.locator("#observed").filter({ hasText: "Graph database" }).waitFor();
  await page.locator('#storyboard [aria-current="step"]').filter({ hasText: "Show matching terms" }).waitFor();
  await page.locator('#code [data-active][data-line="485"]').filter({ hasText: "BasicTermCard" }).waitFor();
  if (process.env.REVIEWER_ARCHITECTURE_SCREENSHOT) {
    await page.locator("#workflow").screenshot({ path: process.env.REVIEWER_ARCHITECTURE_SCREENSHOT });
  }
  await app.getByRole("button", { name: "Graph database", exact: true }).click();
  await app.getByText("Stores data as nodes and relationships.", { exact: true }).waitFor();
  await page.locator('#storyboard [aria-current="step"]').filter({ hasText: "Open a term" }).waitFor();
  await functionButton("getTerm").click();
  await page.locator('#code [data-active][data-line="51"]').filter({ hasText: "encodeURIComponent" }).waitFor();
  assert.equal(await boardNode("Frontend").getAttribute("aria-current"), "location");

  await boardNode("API").click();
  await chooseFrame("API", "Build the term query");
  await apiExcerpt.filter({ hasText: "CONTAINS" }).waitFor();
  const linkPath = changedFile.split("/").map(encodeURIComponent).join("/");
  assert.equal(await editorLink.getAttribute("href"), "vscode://file" + linkPath + ":70:1");
  await page.getByRole("button", { name: "Edit in browser" }).click();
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
  await boardNode("Frontend").click();
  await chooseFrame("Frontend", "Type a fragment");
  await page.getByRole("button", { name: "Edit in browser" }).click();
  const frontSource = await editor.inputValue();
  originals.set(frontend, frontSource);
  assert.ok(frontSource.includes("No terms match"));
  await editor.fill(frontSource.replace("No terms match", "No matching terms for"));
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("link", { name: "Architecture and recordings", exact: true }).click();
  assert.equal(new URL(page.url()).searchParams.get("view"), "live");
  assert.equal(await editor.inputValue(), frontSource.replace("No terms match", "No matching terms for"));
  const frontSave = page.waitForResponse((response) => response.url().endsWith("/api/save"));
  await page.getByRole("button", { name: "Save live file" }).click();
  assert.equal((await frontSave).status(), 200);
  await input.fill("base");
  await app.getByRole("button", { name: "Search", exact: true }).click();
  await app.getByRole("status").filter({ hasText: "No matching terms for" }).waitFor();

  await boardNode("API").click();
  await chooseFrame("API", "Build the term query");
  await page.getByRole("button", { name: "Comment on line 70", exact: true }).click();
  await page.getByRole("textbox", { name: "Comment", exact: true }).fill("Check the substring rule.");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  assert.equal(sent.length, 0);
  const posted = page.waitForResponse((response) => response.url().endsWith("/api/comment"));
  await page.getByRole("button", { name: "Send to GitHub" }).click();
  const commentResponse = await posted;
  assert.equal(commentResponse.status(), 201, await commentResponse.text());
  await page.getByRole("link", { name: "Open on GitHub", exact: true }).waitFor();
  assert.deepEqual(sent[0], {
    number: 12, kind: "line", body: "Check the substring rule.", head: pilot.head,
    path: "api/main.py", line: 70, side: "RIGHT",
  });

  await chooseFrame("API", "Build the term query");
  await functionPanel.getByRole("button", { name: "Comment on behavior" }).click();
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
  moved = false;
  await page.getByRole("button", { name: "Choose PR" }).click();
  await page.getByRole("link", { name: /^#42 / }).click();
  await page.waitForURL(/pr=42/);
  await page.locator("#source-workspace > summary").click();
  await page.locator("#pr-link[href$='/pull/42']").waitFor();
  await boardNode("API").click();
  await page.locator("#behavior").filter({ hasText: "No storyboard evidence" }).waitFor();
  const sourceLink = page.getByRole("button", { name: "api/main.py", exact: true });
  await sourceLink.click();
  await page.locator("#code code").first().waitFor();
  assert.equal(await page.locator("#step-screenshot").isVisible(), false);
  assert.deepEqual(browserErrors, []);
  console.log("PR selection, Vim function jumps and history, live walkthrough, VS Code link target, board zoom and pan, live edits, both comment paths, and worktree retention passed. GitHub writes were simulated.");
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
