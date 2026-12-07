import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const tooling = resolve(process.env.REVIEWER_TOOLING ?? ".");
const { _electron: electron } = createRequire(join(tooling, "frontend/package.json"))("playwright");
const profile = await mkdtemp(join(tmpdir(), "terminology-desktop-test-"));
const env = { ...process.env, REVIEWER_DESKTOP_PROFILE: profile };
delete env.ELECTRON_RUN_AS_NODE;
let app;

try {
  app = await electron.launch({
    executablePath: require("electron"),
    args: [fileURLToPath(new URL("./main.mjs", import.meta.url))],
    env,
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const pane = page.getByRole("region", { name: "Functions for this step" });
  const clip = page.locator("#clip");
  const code = page.locator("#code");
  await pane.waitFor();
  assert.equal(await clip.count(), 1);
  assert.equal(await page.getByRole("button", { name: "Start live app" }).count(), 0);
  assert.equal(await page.locator("#preview").getAttribute("src"), null);
  assert.equal(await page.locator("#architecture .layer[data-changed]").count(), 2);
  assert.ok((await clip.boundingBox()).x < (await pane.boundingBox()).x);

  for (const [name, id] of [
    ["Type a fragment", "type"], ["Submit search", "submit"],
    ["Show matching terms", "match"], ["Open a term", "open"],
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForFunction((path) => {
      const media = document.querySelector("#clip");
      return media.getAttribute("src") === path && media.currentTime >= 0.4 && media.videoWidth > 0;
    }, "/clips/" + id + ".webm");
  }
  await page.getByRole("button", { name: "Replay step" }).click();
  assert.ok(await clip.evaluate((media) => media.currentTime < 0.4));
  const origin = new URL(page.url()).origin;
  const range = await page.request.get(origin + "/clips/type.webm", { headers: { range: "bytes=0-7" } });
  assert.equal(range.status(), 206);
  assert.equal((await range.body()).length, 8);
  assert.equal((await page.request.get(origin + "/clips/type.webm", { headers: { range: "bytes=4000000-" } })).status(), 416);
  const { token, live } = await (await page.request.get(origin + "/api/review")).json();
  assert.equal(live, undefined);
  const liveRequest = await page.request.post(origin + "/api/live", { headers: { "x-review-token": token }, data: {} });
  assert.equal(liveRequest.status(), 409);

  await page.getByRole("button", { name: "Open API workflow" }).click();
  await page.getByRole("button", { name: "Build the term query", exact: true }).click();
  await code.locator('[data-active][data-line="70"]').filter({ hasText: "CONTAINS" }).waitFor();
  assert.equal(await clip.getAttribute("src"), "/clips/submit.webm");
  await pane.getByRole("button", { name: "Focus code" }).click();
  await code.press("BracketRight");
  await code.press("m");
  await code.locator('[data-line="12"] .vim-caret').filter({ hasText: "q" }).waitFor();
  await code.press("Control+o");
  await code.locator('[data-line="70"] .vim-caret').waitFor();
  await pane.getByLabel("Source file", { exact: true }).selectOption("frontend/src/actions.tsx");
  await code.locator('[data-line="1"]').waitFor();
  assert.equal(await pane.getByRole("button", { name: "Full file" }).getAttribute("aria-pressed"), "true");
  assert.equal(await clip.getAttribute("src"), "/clips/submit.webm");
  assert.deepEqual(errors, []);
  if (process.env.REVIEWER_DESKTOP_SCREENSHOT) {
    await page.getByRole("button", { name: "Open Frontend workflow" }).click();
    await page.getByRole("button", { name: "Open a term", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#clip").currentTime >= 2);
    await page.locator(".page-header").scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.REVIEWER_DESKTOP_SCREENSHOT });
  }
  console.log("Electron opened the architecture, played all four clips, and navigated code without starting the live app.");
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true });
}
