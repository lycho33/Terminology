import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { startLive } from "./live.mjs";
import { pilot } from "./pilot.mjs";

const repository = new URL("../", import.meta.url);
const tooling = resolve(process.env.REVIEWER_TOOLING ?? ".");
const require = createRequire(join(tooling, "frontend/package.json"));
const { chromium } = require("playwright");
const output = new URL("./public/clips/", import.meta.url);
const viewport = { width: 820, height: 690 };
const edgesOnly = process.argv.includes("--edges");
const requestedCase = process.argv.find((argument) => argument.startsWith("--case="))?.slice("--case=".length);
const steps = requestedCase
  ? pilot.edgeCases.filter(({ id, clip }) => id === requestedCase && clip)
  : [...(edgesOnly ? [] : pilot.steps), ...pilot.edgeCases.filter(({ clip }) => clip)];
if (!steps.length) throw new Error("Choose an edge case that has a recording.");
const isSearch = (url) => new URL(url).pathname === "/__review_api/terms/" && new URL(url).searchParams.has("q");
await mkdir(output, { recursive: true });

const live = await startLive({
  repository: fileURLToPath(repository), tooling, head: pilot.head,
  viewerOrigin: "http://127.0.0.1:4000",
});
let browser, recordings;
try {
  const response = await fetch(live.origin + "/__review_api/terms/");
  assert.equal(response.status, 422);
  const [issue] = (await response.json()).errors;
  assert.equal(issue.code, "FIELD_REQUIRED");
  assert.equal(issue.field, "q");
  console.log("Observed the 422 response for the missing q parameter.");

  for (const q of ["", "   "]) {
    const query = new URLSearchParams({ q });
    const blank = await fetch(live.origin + "/__review_api/terms/?" + query);
    assert.equal(blank.status, 200);
    const names = (await blank.json()).map(({ name }) => name);
    assert.ok(names.includes("Knowledge graph"));
    assert.ok(names.includes("Graph database"));
  }
  console.log("Observed HTTP 200 and both stored terms for each blank q value.");

  recordings = await mkdtemp(join(tmpdir(), "terminology-clips-"));
  browser = await chromium.launch();
  for (const step of steps) {
    const context = await browser.newContext({
      colorScheme: "light", reducedMotion: "reduce", viewport,
      recordVideo: { dir: recordings, size: viewport },
    });
    const page = await context.newPage();
    const video = page.video();
    try {
      await page.goto(live.origin);
      const input = page.getByRole("textbox", { name: "Search Term" });
      const submit = page.getByRole("button", { name: "Search", exact: true });
      const match = page.getByRole("button", { name: "Graph database", exact: true });
      await input.waitFor();
      if (step.clip) {
        await recordEdge(step.id, page, input, submit, match);
      } else if (step.id === "type") {
        await delay(450);
        await input.pressSequentially("base", { delay: 170 });
      } else {
        await input.fill("base");
        if (step.id === "submit") {
          // Hold the real response briefly so the loading state can be read in the clip.
          await page.route("**/__review_api/terms/?q=base", async (route) => {
            await delay(1350);
            await route.continue();
          });
        }
        await delay(550);
        await submit.click();
        await match.waitFor();
        if (step.id === "open") {
          await delay(550);
          await match.click();
          await page.getByText("Stores data as nodes and relationships.", { exact: true }).waitFor();
        }
      }
      await delay(950);
    } finally {
      await context.close();
    }
    await video.saveAs(fileURLToPath(new URL(step.id + ".webm", output)));
    await video.delete();
    console.log("Recorded " + (step.label ?? step.name) + ".");
  }
} finally {
  await browser?.close();
  await live.close();
  if (recordings) await rm(recordings, { recursive: true, force: true });
}

async function recordEdge(id, page, input, submit, match) {
  const alert = page.getByRole("alert");
  let requests = 0;
  page.on("request", (request) => { if (isSearch(request.url())) requests++; });
  const search = async (text) => {
    await input.fill(text);
    await delay(400);
    await submit.click();
  };

  const waitForSearch = (q) => page.waitForResponse((response) =>
    isSearch(response.url()) && new URL(response.url()).searchParams.get("q") === q);
  const termCard = (name) => page.getByRole("button", { name, exact: true });
  const seedTerm = async (name) => {
    const response = await page.request.post(live.origin + "/__review_api/terms/", { data: { name } });
    assert.ok(response.ok(), await response.text());
  };

  if (id === "normalized-search") {
    const fragment = "Café & ?# / graph";
    const prefix = fragment + " prefix";
    const interior = "Interior " + fragment.toLowerCase() + " sample";
    await seedTerm(prefix);
    await seedTerm(interior);
    const text = "  " + fragment.toUpperCase() + "  ";
    const response = waitForSearch(text.trim());
    await search(text);
    const result = await response;
    assert.equal(result.status(), 200);
    assert.deepEqual((await result.json()).map(({ name }) => name).sort(), [prefix, interior].sort());
    await termCard(prefix).waitFor();
    await termCard(interior).waitFor();
    assert.equal(await input.inputValue(), text);
    return;
  }
  if (id === "blank-search") {
    await search("   ");
    await alert.filter({ hasText: "Enter a term to search." }).waitFor();
    assert.equal(await input.getAttribute("aria-invalid"), "true");
    assert.equal(await input.getAttribute("aria-describedby"), "search-term-error");
    assert.equal(requests, 0);
    await delay(950);
    await search("base");
    await match.waitFor();
    assert.equal(await input.getAttribute("aria-invalid"), "false");
    assert.equal(requests, 1);
    await delay(650);
    await search("   ");
    await alert.filter({ hasText: "Enter a term to search." }).waitFor();
    await match.waitFor();
    assert.equal(requests, 1);
    return;
  }
  if (id === "pending-search") {
    const hold = Promise.withResolvers();
    await page.route("**/__review_api/terms/?q=base", async (route) => {
      await hold.promise;
      await route.continue();
    });
    try {
      await search("base");
      await page.getByRole("status").filter({ hasText: "Searching" }).waitFor();
      assert.ok(await page.getByRole("button", { name: "Searching...", exact: true }).isDisabled());
      await input.press("Enter");
      assert.equal(requests, 1);
      await input.fill("knowledge");
      await input.press("Enter");
      await delay(650);
      assert.equal(requests, 1);
    } finally {
      hold.resolve();
    }
    await match.waitFor();
    assert.equal(await input.inputValue(), "knowledge");
    assert.equal(requests, 1);
    await delay(650);
    await submit.click();
    await termCard("Knowledge graph").waitFor();
    assert.equal(await match.count(), 0);
    assert.equal(requests, 2);
    return;
  }
  if (id === "no-matches") {
    const response = page.waitForResponse((entry) => isSearch(entry.url()));
    await search("no matching reviewer term");
    const result = await response;
    assert.equal(result.status(), 404);
    assert.equal((await result.json()).errors[0].code, "TERM_NOT_FOUND");
    await page.getByRole("status").filter({ hasText: "No terms match" }).waitFor();
    assert.equal(await alert.count(), 0);
    assert.equal(await input.inputValue(), "no matching reviewer term");
    return;
  }
  if (id === "repeat-after-rename") {
    await search("base");
    await match.click();
    await page.getByRole("button", { name: "Edit Graph database", exact: true }).click();
    await page.getByRole("textbox", { name: "Term name", exact: true }).fill("Graph catalog");
    await delay(550);
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await page.getByRole("heading", { name: "Graph catalog", exact: true }).waitFor();
    const response = waitForSearch("base");
    await search("base");
    const result = await response;
    assert.equal(result.status(), 404);
    assert.equal((await result.json()).errors[0].code, "TERM_NOT_FOUND");
    await page.getByRole("status").filter({ hasText: "No terms match" }).waitFor();
    assert.equal(await match.count(), 0);
    return;
  }

  if (id === "repeat-after-create") {
    const name = "Knowledge cache addition";
    const original = termCard("Knowledge graph");
    await search("knowledge");
    await original.waitFor();
    assert.equal(await termCard(name).count(), 0);
    await delay(600);
    await page.getByRole("button", { name: "Create term", exact: true }).click();
    await page.getByRole("textbox", { name: "Term name", exact: true }).fill(name);
    await delay(500);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByRole("heading", { name, exact: true }).waitFor();
    const response = waitForSearch("knowledge");
    await search("knowledge");
    const result = await response;
    assert.equal(result.status(), 200);
    assert.deepEqual((await result.json()).map(({ name }) => name).sort(), [name, "Knowledge graph"]);
    await termCard(name).waitFor();
    await original.waitFor();
    return;
  }
  if (id === "repeat-after-delete") {
    const removed = "Cache fixture to delete";
    const kept = "Cache fixture to keep";
    await seedTerm(removed);
    await seedTerm(kept);
    await search("cache fixture");
    await termCard(removed).waitFor();
    await termCard(kept).waitFor();
    await delay(600);
    await termCard(removed).click();
    await page.getByRole("button", { name: "Delete " + removed, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Delete term?" });
    await delay(600);
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    const response = waitForSearch("cache fixture");
    await search("cache fixture");
    const result = await response;
    assert.equal(result.status(), 200);
    assert.deepEqual((await result.json()).map(({ name }) => name), [kept]);
    await termCard(kept).waitFor();
    assert.equal(await termCard(removed).count(), 0);
    return;
  }

  const simulations = {
    "service-failure": {
      message: "The database is unavailable. Try again.",
      run: (route) => route.fulfill({ status: 503, json: {
        detail: "The database is unavailable. Try again.",
        errors: [{ code: "DATABASE_UNAVAILABLE", field: null, message: "The database is unavailable. Try again." }],
      } }),
    },
    "invalid-response": {
      message: "The search service returned an invalid response. Try again.",
      run: (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{" }),
    },
    "network-failure": {
      message: "Unable to reach the search service. Try again.",
      run: (route) => route.abort("failed"),
    },
  };
  const { message, run } = simulations[id];
  await page.route("**/__review_api/terms/?q=base", run, { times: 2 });
  await search("base");
  await alert.filter({ hasText: message }).waitFor();
  assert.equal(await input.inputValue(), "base");
  assert.equal(requests, 1);
  const retry = page.getByRole("button", { name: "Retry search", exact: true });
  await delay(750);
  const failedRetry = id === "network-failure"
    ? page.waitForEvent("requestfailed", (request) => isSearch(request.url()))
    : waitForSearch("base");
  await retry.click();
  await failedRetry;
  await alert.filter({ hasText: message }).waitFor();
  assert.equal(await input.inputValue(), "base");
  assert.equal(requests, 2);
  await delay(750);
  await retry.click();
  await match.waitFor();
  assert.equal(await alert.count(), 0);
  assert.equal(requests, 3);
}
