import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pilot } from "./pilot.mjs";
import { createReviewer } from "./server.mjs";
import { buildEditor } from "./build-editor.mjs";

const tooling = resolve(process.env.REVIEWER_TOOLING ?? ".");
const { chromium } = createRequire(join(tooling, "frontend/package.json"))("playwright");
const reviewer = await createReviewer({
  playbackOnly: true,
  editorAssets: await buildEditor(),
  github: {
    read: async number => ({number, head:pilot.head, base:"base", title:"Partial term search", state:"open", sameRepository:true}),
    files: async () => [
      {filename:"frontend/src/terms/Term.tsx"},
      {filename:"api/main.py", patch:"@@ -70 +70 @@\n-old\n+new"},
    ],
    list: async () => [], viewer: async () => "fixture",
  },
});
reviewer.server.listen(0, "127.0.0.1");
await once(reviewer.server, "listening");
const url = "http://127.0.0.1:" + reviewer.server.address().port;
let browser;
try {
  browser = await chromium.launch({channel:process.env.REVIEWER_BROWSER_CHANNEL || undefined});
  const page = await browser.newPage({viewport:{width:1420,height:1000}});
  await page.goto(url + "/?pr=12");
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  const architecture = page.locator("#term-flow");
  await architecture.locator(".code-row").first().waitFor();
  assert.equal(await architecture.locator("#term-behavior option").count(), 17);
  await architecture.getByRole("button", { name: "Play step", exact: true }).click();
  await architecture.getByRole("button", { name: "Pause", exact: true }).click();
  assert.ok(await architecture.getByRole("button", { name: "Resume", exact: true }).isVisible());
  await architecture.getByRole("button", { name: "Test assertions", exact: true }).click();
  await architecture.locator("[data-open-source]:not(:disabled)").click();
  await page.locator("#ide-path").filter({ hasText: "frontend/e2e/search.spec.mjs" }).waitFor();
  await page.locator("#ide-position").filter({ hasText: "Ln 18," }).waitFor();
  assert.ok(await page.locator("#source-workspace").evaluate(node => node.open));
  assert.equal(await page.locator("#clip").isVisible(), false);
  await page.getByRole("button", { name: "Open Frontend workflow" }).click();
  const pane = page.getByRole("region", { name: "Code workspace" });
  const clip = page.locator("#clip");
  const code = page.locator("#ide-editor");
  const pathLabel = page.locator("#ide-path");
  const cursor = page.locator("#ide-position");
  await pane.waitFor().catch(async (error) => {
    throw new Error(await page.locator("#status").textContent() || error.message);
  });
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
  const { pr, token, live } = await (await page.request.get(origin + "/api/review")).json();
  assert.equal(pr.head, pilot.head);
  assert.equal(live, undefined);
  const liveRequest = await page.request.post(origin + "/api/live", { headers: { "x-review-token": token }, data: {} });
  assert.equal(liveRequest.status(), 409);

  await page.getByRole("button", { name: "Open API workflow" }).click();
  await page.getByRole("button", { name: "Build the term query", exact: true }).click();
  await cursor.filter({ hasText: "Ln 70" }).waitFor();
  assert.equal(await clip.getAttribute("src"), "/clips/submit.webm");
  await pane.getByRole("button", { name: "Comment on line" }).click();
  await page.getByRole("heading", { name: "Inline comment" }).waitFor();
  assert.match(await page.locator("#destination").textContent(), /api\/main.py · Line 70/);
  await page.getByRole("button", { name: "Close comment" }).click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+p" : "Control+p");
  const filter = page.getByRole("searchbox", { name: "Filter reviewed files" });
  await filter.fill("api errors");
  await filter.press("Enter");
  await pathLabel.filter({ hasText: "api/errors.py" }).waitFor();
  assert.ok(await pane.getByRole("group", { name: "Open files" }).getByRole("button", { name: "main.py", exact: true }).isVisible());
  await pane.getByRole("button", { name: "main.py", exact: true }).click();
  await cursor.filter({ hasText: "Ln 70" }).waitFor();
  assert.equal(await clip.getAttribute("src"), "/clips/submit.webm");
  await pane.getByRole("button", { name: "Find", exact: true }).click();
  const find = code.locator(".find-widget textarea, .find-widget input").first();
  await find.fill("CONTAINS");
  await code.locator(".matchesCount").filter({ hasText: "1 of 1" }).waitFor();
  await page.keyboard.press("Escape");

  await pane.getByRole("button", { name: "Symbols", exact: true }).click();
  const symbol = page.locator(".quick-input-widget input");
  await symbol.fill("@search_terms");
  await page.keyboard.press("Enter");
  await cursor.filter({ hasText: "Ln 65" }).waitFor();
  assert.equal(await page.request.get(origin + "/api/source?path=.env").then((res) => res.status()), 404);
  assert.equal(await pane.getByRole("button", { name: "Vim", exact: true }).getAttribute("aria-pressed"), "true");
  await page.keyboard.press("BracketRight");
  await page.keyboard.press("m");
  await pathLabel.filter({ hasText: "api/database.py" }).waitFor();
  await page.keyboard.press("Control+o");
  await pathLabel.filter({ hasText: "api/main.py" }).waitFor();

  const referenceList = page.getByRole("list", { name: "Reference results" });
  await page.getByRole("button", { name: "Run the graph query", exact: true }).click();
  await pathLabel.filter({ hasText: "api/database.py" }).waitFor();
  await pane.getByRole("button", { name: "References", exact: true }).click();
  await referenceList.getByRole("button", { name: /main\.py:66.*rows = query_rows/ }).waitFor();
  await referenceList.getByRole("button", { name: /database\.py:12.*Declaration/ }).waitFor();
  assert.match(await page.locator("#ide-reference-status").textContent(), /Python call matches/);
  await page.keyboard.press("j");
  await referenceList.locator('[aria-current="true"]').filter({ hasText: "main.py:82" }).waitFor();
  await page.keyboard.press("k");
  await page.keyboard.press("Enter");
  await cursor.filter({ hasText: "Ln 66," }).waitFor();
  assert.equal(await pathLabel.textContent(), "api/main.py");
  await page.keyboard.press("BracketRight");
  await page.keyboard.press("r");
  await cursor.filter({ hasText: "Ln 82," }).waitFor();
  await page.keyboard.press("BracketLeft");
  await page.keyboard.press("r");
  await cursor.filter({ hasText: "Ln 66," }).waitFor();
  await page.keyboard.press("Control+o");
  await cursor.filter({ hasText: "Ln 82," }).waitFor();
  await pane.getByRole("button", { name: "Close references" }).click();

  await page.getByRole("button", { name: "Open Frontend workflow" }).click();
  await page.getByRole("button", { name: "Submit search", exact: true }).click();
  await pane.getByRole("button", { name: "useSearchTerm", exact: true }).click();
  await cursor.filter({ hasText: "Ln 34" }).waitFor();
  const call = code.locator(".view-line").filter({ hasText: /queryFn.*searchTerms/ });
  await call.waitFor({ state: "visible" });
  const callPoint = await call.evaluate((node) => {
    const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (text.nextNode()) {
      const word = text.currentNode.textContent.indexOf("searchTerms");
      if (word === -1) continue;
      const range = document.createRange();
      range.setStart(text.currentNode, word + 2);
      range.setEnd(text.currentNode, word + 3);
      const rect = range.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    throw new Error("The searchTerms call is outside the code viewport.");
  });
  await page.mouse.click(callPoint.x, callPoint.y);
  await page.keyboard.press("F12");
  await pathLabel.filter({ hasText: "frontend/src/actions.tsx" }).waitFor();
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  const searchCall = referenceList.getByRole("button", { name: /hooks\.tsx:34.*searchTerms/ });
  await searchCall.waitFor();
  await referenceList.getByRole("button", { name: /actions\.tsx:11.*Declaration/ }).waitFor();
  await searchCall.click();
  await cursor.filter({ hasText: "Ln 34," }).waitFor();
  assert.equal(await pathLabel.textContent(), "frontend/src/hooks.tsx");
  await page.keyboard.press("Shift+F12");
  await searchCall.waitFor();
  const selectedClip = await clip.getAttribute("src");
  for (const [width, height, stackedWorkspace, stackedReferences] of [
    [1300, 860, false, false], [1010, 740, false, true], [460, 520, true, true], [1300, 860, false, false],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction((expected) => innerWidth === expected, width);
    await page.waitForFunction(() => {
      const host = document.querySelector("#ide-editor");
      return Math.abs(host.clientWidth - host.querySelector(".monaco-editor").offsetWidth) <= 2;
    });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
    const [video, workspace, refs, editor] = await Promise.all([
      page.locator("#clip-panel").boundingBox(), pane.boundingBox(),
      page.locator("#ide-reference-panel").boundingBox(), code.boundingBox(),
    ]);
    assert.equal(Math.abs(video.x - workspace.x) < 2, stackedWorkspace);
    assert.equal(Math.abs(refs.x - editor.x) < 2, stackedReferences);
    assert.equal(await clip.getAttribute("src"), selectedClip);
    assert.equal(await pathLabel.textContent(), "frontend/src/hooks.tsx");
    assert.match(await cursor.textContent(), /Ln 34,/);
    assert.ok(await searchCall.isVisible());
    if (stackedWorkspace) {
      const [front, api] = await Promise.all([
        page.getByRole("button", { name: "Open Frontend workflow" }).boundingBox(),
        page.getByRole("button", { name: "Open API workflow" }).boundingBox(),
      ]);
      assert.ok(api.y > front.y + front.height);
      await pane.getByRole("button", { name: "Open file", exact: true }).click();
      const picker = await page.getByRole("dialog", { name: "Open a reviewed file" }).boundingBox();
      assert.ok(picker.x >= 0 && picker.x + picker.width <= width + 1);
      assert.ok(picker.y >= 0 && picker.y + picker.height <= height + 1);
      await page.getByRole("dialog", { name: "Open a reviewed file" }).getByRole("button", { name: "Close", exact: true }).click();
    }
  }
  if (process.env.REVIEWER_BROWSER_SCREENSHOT) {
    await page.locator("#workflow").screenshot({ path: process.env.REVIEWER_BROWSER_SCREENSHOT });
  }
  await searchCall.focus();
  await page.keyboard.press("Escape");
  await referenceList.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "Open Frontend workflow" }).click();
  const edgeCases = page.getByRole("region", { name: "Edge cases and errors" });
  const evidence = page.getByRole("region", { name: "What the tests check" });
  const coverageGaps = page.getByRole("region", { name: "Test coverage gaps" });
  const newCoverage = page.getByRole("region", { name: "New test coverage" });
  const summary = edgeCases.locator("#coverage-summary");
  assert.equal(await edgeCases.locator(".test-gap-marker").count(), 2);
  assert.equal(await edgeCases.locator(".new-test-marker").count(), 7);
  assert.equal(await summary.textContent(),
    "7 cases with new test coverage · 2 cases with a test gap · PR #12 at " + pilot.head.slice(0, 7));
  const selectCase = (name) => edgeCases.getByRole("button", { name, exact: true }).click();
  const waitForClip = (id) => page.waitForFunction((path) => {
    const media = document.querySelector("#clip");
    return media.getAttribute("src") === path && media.currentTime >= 0.4 && media.videoWidth > 0;
  }, "/clips/" + id + ".webm");
  for (const [name, id, panel] of [
    ["Spaces, case, and punctuation", "normalized-search", newCoverage],
    ["Blank search", "blank-search", newCoverage],
    ["Duplicate submit", "pending-search", newCoverage],
    ["No matches", "no-matches", evidence],
    ["Service error and retry", "service-failure", newCoverage],
    ["Invalid response", "invalid-response", newCoverage],
    ["Network failure", "network-failure", newCoverage],
    ["Search again after a rename", "repeat-after-rename", newCoverage],
    ["Search again after creating a match", "repeat-after-create", coverageGaps],
    ["Search again after deleting a match", "repeat-after-delete", coverageGaps],
  ]) {
    await selectCase(name);
    await panel.waitFor();
    await waitForClip(id);
    assert.equal(await coverageGaps.isVisible(), panel === coverageGaps);
    assert.equal(await newCoverage.isVisible(), panel === newCoverage);
  }
  await selectCase("Blank search");
  await cursor.filter({ hasText: "Ln 26," }).waitFor();
  await newCoverage.getByRole("button", { name: "Open blank input with visible results", exact: true }).click();
  await pathLabel.filter({ hasText: "frontend/e2e/search.spec.mjs" }).waitFor();
  await cursor.filter({ hasText: "Ln 52," }).waitFor();
  assert.equal(await clip.getAttribute("src"), "/clips/blank-search.webm");

  await selectCase("Service error and retry");
  assert.match(await page.locator("#clip-origin").textContent(), /two simulated 503 responses/);
  await evidence.getByRole("button", { name: "Open database outage browser test", exact: true }).click();
  await cursor.filter({ hasText: "Ln 141," }).waitFor();

  await selectCase("Search again after a rename");
  await newCoverage.getByRole("button", { name: "Open repeated search after rename", exact: true }).click();
  await pathLabel.filter({ hasText: "frontend/e2e/crud.spec.mjs" }).waitFor();
  await cursor.filter({ hasText: "Ln 128," }).waitFor();
  assert.equal(await clip.getAttribute("src"), "/clips/repeat-after-rename.webm");

  await selectCase("Search again after creating a match");
  await coverageGaps.getByText("Repeated search after create", { exact: true }).waitFor();
  await coverageGaps.getByRole("button", { name: "Open create and reload test", exact: true }).click();
  await cursor.filter({ hasText: "Ln 34," }).waitFor();

  await selectCase("Search again after deleting a match");
  await coverageGaps.getByText("Repeated search after delete", { exact: true }).waitFor();
  await coverageGaps.getByRole("button", { name: "Open delete and reload test", exact: true }).click();
  await cursor.filter({ hasText: "Ln 224," }).waitFor();
  assert.equal(await clip.getAttribute("src"), "/clips/repeat-after-delete.webm");
  if (process.env.REVIEWER_BROWSER_SCREENSHOT) {
    await page.waitForFunction(() => document.querySelector("#clip").currentTime > 1);
    await page.locator("#workflow").screenshot({ path: process.env.REVIEWER_BROWSER_SCREENSHOT });
  }

  await page.getByRole("button", { name: "Open API workflow" }).click();
  assert.equal(await edgeCases.locator(".test-gap-marker").count(), 0);
  assert.equal(await edgeCases.locator(".new-test-marker").count(), 3);
  await selectCase("No matches");
  await pathLabel.filter({ hasText: "api/main.py" }).waitFor();
  await cursor.filter({ hasText: "Ln 76," }).waitFor();
  await selectCase("Missing query parameter");
  await page.locator("#case-observation").filter({ hasText: "HTTP 422" }).waitFor();
  assert.equal(await clip.isVisible(), false);
  await evidence.getByRole("button", { name: "Open API contract test", exact: true }).click();
  await pathLabel.filter({ hasText: "tests/test_api.py" }).waitFor();
  await cursor.filter({ hasText: "Ln 79," }).waitFor();

  await selectCase("Blank query parameter");
  await page.locator("#case-observation").filter({ hasText: "HTTP 200 for each request" }).waitFor();
  await newCoverage.getByRole("button", { name: "Open blank API query test", exact: true }).click();
  await pathLabel.filter({ hasText: "frontend/e2e/search.spec.mjs" }).waitFor();
  await cursor.filter({ hasText: "Ln 87," }).waitFor();
  assert.equal(await coverageGaps.isVisible(), false);
  // A view change must not silently discard a comment draft.
  await page.getByRole("button", { name: "Comment on PR", exact: true }).click();
  const comment = page.getByRole("textbox", { name: "Comment", exact: true });
  await comment.fill("Keep this review draft.");
  await page.getByRole("button", { name: "Close comment", exact: true }).click();
  let warned = false;
  page.once("dialog", async dialog => {
    warned = true;
    assert.equal(dialog.type(), "confirm");
    assert.match(dialog.message(), /discard unsaved edits and comment drafts/);
    await dialog.dismiss();
  });
  await page.getByRole("link", { name: "Live app review", exact: true }).click();
  assert.equal(warned, true);
  assert.equal(new URL(page.url()).searchParams.get("view"), null);
  await page.getByRole("button", { name: "Comment on PR", exact: true }).click();
  assert.equal(await comment.inputValue(), "Keep this review draft.");
  await comment.fill("");
  await page.getByRole("button", { name: "Close comment", exact: true }).click();
  await page.getByRole("link", { name: "Live app review", exact: true }).click();
  await page.waitForURL(/view=live/);
  assert.equal(new URL(page.url()).searchParams.get("pr"), "12");
  await page.getByRole("link", { name: "Architecture and recordings", exact: true }).click();
  await page.locator("#term-flow .code-row").first().waitFor();
  assert.equal(new URL(page.url()).searchParams.get("view"), null);
  assert.equal(new URL(page.url()).searchParams.get("pr"), "12");
  assert.deepEqual(errors, []);
  console.log("Browser passed the edge case clips, API evidence, linked assertions, window resizing, Vim navigation, and inline comment targeting.");
} finally {
  await browser?.close();
  await reviewer.close();
}
