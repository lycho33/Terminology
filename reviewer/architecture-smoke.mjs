import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createReviewer } from "./server.mjs";
import { pilot } from "./pilot.mjs";

// Exercise the real reviewer, CSP, and git-backed source endpoints. No app, DB, or GitHub writes.
const tooling = resolve(process.env.REVIEWER_TOOLING ?? ".");
const { chromium } = createRequire(join(tooling, "frontend/package.json"))(
  "playwright",
);
const reviewer = await createReviewer({
  playbackOnly: true,
  github: {
    read: async (number) => ({
      number,
      head: pilot.head,
      base: "base",
      title: "Partial term search",
      state: "open",
      sameRepository: true,
    }),
    files: async () => [
      { filename: "frontend/src/actions.tsx" },
      { filename: "api/main.py" },
    ],
    viewer: async () => "fixture",
    list: async () => [],
  },
});
reviewer.server.listen(0, "127.0.0.1");
await once(reviewer.server, "listening");
const origin = "http://127.0.0.1:" + reviewer.server.address().port;
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.REVIEWER_BROWSER_CHANNEL || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1080 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico"))
      errors.push(m.text() + " " + m.location().url);
  });
  await page.goto(origin);
  const root = page.locator("#term-flow");
  const picker = root.locator("#term-behavior");
  const steps = root.locator(".step");
  const control = (name) => root.locator(`[data-command="${name}"]`);
  const status = root.locator(".playback-status");
  const code = root.locator(".code");
  const counter = root.locator(".counter");
  await code.locator(".code-row").first().waitFor();
  assert.deepEqual(
    await picker
      .locator("optgroup")
      .evaluateAll((groups) => groups.map((g) => g.label)),
    ["Main behavior (4)", "Edge cases (13)"],
  );
  assert.equal(
    await page.locator("#source-workspace").getAttribute("open"),
    null,
  );
  // Arrow keys navigate on the page and stop playback like Back and Next.
  const firstStep = await counter.innerText();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await counter.innerText(), firstStep);
  await page.keyboard.press("ArrowRight");
  assert.match(await counter.innerText(), /^02/);
  await page.keyboard.press("ArrowLeft");
  assert.equal(await counter.innerText(), firstStep);
  await control("play").click();
  await page.keyboard.press("Shift+ArrowRight");
  assert.equal(await counter.innerText(), firstStep);
  await page.keyboard.press("ArrowRight");
  assert.match(await counter.innerText(), /^02/);
  assert.ok(await control("pause").isDisabled());
  await steps.last().click();
  const lastStep = await counter.innerText();
  await page.keyboard.press("ArrowRight");
  assert.equal(await counter.innerText(), lastStep);
  await picker.press("ArrowLeft");
  assert.equal(await counter.innerText(), lastStep);
  await steps.first().click();

  const review = await (await page.request.get(origin + "/api/review")).json();
  const source = await (
    await page.request.get(
      origin + "/api/source?path=frontend/src/terms/Term.tsx",
    )
  ).json();
  const first = review.architecture.behaviors[0].flow[0];
  assert.deepEqual(
    await code.locator(".src").allTextContents(),
    source.reviewed
      .split("\n")
      .slice(first.start - 1, first.end)
      .map((line) => line || " "),
  );
  await root
    .getByRole("button", { name: "Test assertions", exact: true })
    .click();
  await root
    .locator(".file")
    .filter({ hasText: "frontend/e2e/search.spec.mjs:18" })
    .waitFor();
  // A component with no step must not switch the source mode behind the displayed test.
  await root.locator('[data-node="driver"]').click();
  assert.equal(
    await root.locator('[data-code-mode="test"]').getAttribute("aria-pressed"),
    "true",
  );
  assert.match(await root.locator(".file").innerText(), /search.spec.mjs:18/);
  await root.locator("[data-open-source]:not(:disabled)").waitFor();
  await root.locator("[data-open-source]").click();
  await page.locator('#code [data-active][data-line="18"]').waitFor();
  assert.ok(await page.locator("#source-workspace").evaluate((e) => e.open));
  // History must restore architecture frames that are not in the recordings list.
  await page.getByRole("button", { name: "Focus code", exact: true }).click();
  await page.locator("#code").press("ArrowRight");
  assert.equal(await counter.innerText(), firstStep);
  await page.locator("#code").press("BracketRight");
  await page.locator("#code").press("m");
  await page
    .locator("#file")
    .filter({ hasText: "frontend/src/terms/Term.tsx" })
    .waitFor();
  await page.locator("#code .vim-caret").waitFor();
  await page.locator("#code").press("Control+o");
  await page
    .locator("#file")
    .filter({ hasText: "frontend/e2e/search.spec.mjs:18" })
    .waitFor();
  await page.locator('#code [data-line="18"] .vim-caret').waitFor();

  await page.locator("#source-workspace > summary").click();
  await root.getByRole("button", { name: "Step code", exact: true }).click();

  // Real animation time: pause must freeze packet positions, not just the next-step timer.
  await steps.nth(3).click();
  await control("step").click();
  await page.waitForTimeout(350);
  await control("pause").click();
  await root.evaluate(async (e) => {
    await Promise.all(
      e.getAnimations({ subtree: true }).map((a) => a.ready.catch(() => {})),
    );
  });
  const positions = () =>
    root.evaluate((e) =>
      e
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.target?.matches?.(".packet,.playback-fill"))
        .map((a) => ({
          state: a.playState,
          time: a.currentTime,
          transform: getComputedStyle(a.effect.target).transform,
        })),
    );
  const frozen = await positions();
  assert.ok(frozen.length >= 3);
  assert.ok(frozen.every((a) => a.state === "paused"));
  const selected = await counter.innerText();
  await page.waitForTimeout(500);
  assert.deepEqual(await positions(), frozen);
  assert.equal(await counter.innerText(), selected);
  await control("pause").click();
  await page.waitForTimeout(200);
  assert.ok((await positions()).some((a, i) => a.time > frozen[i].time + 100));
  await status.filter({ hasText: "Step 4 complete" }).waitFor();
  assert.equal(await counter.innerText(), selected);
  assert.ok(await control("pause").isDisabled());

  // Advance the browser clock to check every behavior and every single-step stop.
  await page.clock.install();
  let checked = 0;
  for (const behavior of review.architecture.behaviors) {
    await picker.selectOption(behavior.id);
    for (let i = 0; i < behavior.flow.length; i++) {
      await steps.nth(i).click();
      const selected = await counter.innerText();
      await control("step").click();
      await page.clock.runFor(10000);
      assert.equal(
        await counter.innerText(),
        selected,
        behavior.id + " step " + i,
      );
      assert.equal(
        await status.innerText(),
        `Step ${i + 1} complete · stopped here`,
      );
      checked++;
    }
    await control("play").click();
    assert.match(await counter.innerText(), /^01/);
    await page.clock.runFor(60000);
    assert.equal(
      await status.innerText(),
      "Flow complete · stopped at the last step",
    );
    const end = await counter.innerText();
    await page.clock.runFor(60000);
    assert.equal(await counter.innerText(), end);
  }
  await picker.selectOption("select");
  assert.equal(
    await root.locator('[data-node="action"] code').innerText(),
    "getTerm",
  );
  assert.equal(
    await root.locator('[data-node="query"] code').innerText(),
    "useFetchTerm",
  );
  await picker.selectOption("network");
  const network = review.architecture.behaviors.find((b) => b.id === "network");
  await steps.nth(network.flow.findIndex((s) => s.visual.breakLink)).click();
  await page.clock.runFor(50);
  assert.equal(await root.locator(".break-mark").count(), 1);
  assert.equal(await root.locator(".api.is-unreached").count(), 1);
  assert.equal(await root.locator(".packet.blocked").count(), 1);
  await picker.selectOption("outage");
  const outage = review.architecture.behaviors.find((b) => b.id === "outage");
  await steps.nth(outage.flow.findIndex((s) => s.visual.dbOffline)).click();
  assert.equal(await root.locator(".db.is-offline").count(), 1);
  if (process.env.REVIEWER_ARCHITECTURE_SCREENSHOT) {
    await page.clock.runFor(100);
    await root.screenshot({
      path: process.env.REVIEWER_ARCHITECTURE_SCREENSHOT,
    });
  }
  await steps
    .nth(outage.flow.findIndex((s) => s.visual.restored?.includes("db")))
    .click();
  assert.equal(await root.locator(".db.is-offline").count(), 0);
  assert.equal(await root.locator(".db.is-restored").count(), 1);
  await control("play").click();
  await page.clock.runFor(3700);
  await control("pause").click();
  const paused = await counter.innerText();
  await page.clock.runFor(60000);
  assert.equal(await counter.innerText(), paused);
  await control("pause").click();
  await page.clock.runFor(60000);
  assert.equal(
    await status.innerText(),
    "Flow complete · stopped at the last step",
  );
  await control("step").click();
  await picker.selectOption("network");
  await page.clock.runFor(60000);
  assert.match(await counter.innerText(), /^01/);
  assert.ok(await control("pause").isDisabled());
  for (const width of [1024, 736, 375, 320]) {
    await page.setViewportSize({ width, height: 1300 });
    await page.clock.runFor(100);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "page fits " + width,
    );
    assert.ok(
      await root.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      "architecture fits " + width,
    );
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await control("step").click();
  await page.clock.runFor(100);
  assert.equal(
    await root.evaluate((e) => e.getAnimations({ subtree: true }).length),
    0,
  );
  await page.clock.runFor(10000);
  assert.match(await status.innerText(), /complete/);
  await page.goto(origin + "/?pr=42");
  await root.locator(".empty-state").waitFor();
  assert.equal(await root.locator(".stage").isVisible(), false);
  assert.match(await root.innerText(), /No behavior walkthrough/);
  assert.deepEqual(errors, []);
  console.log(
    `Passed ${checked} step stops, 17 flow stops, real pause/resume, failure states, source links, reduced motion, four widths, and missing-evidence view.`,
  );
} finally {
  await browser?.close();
  await reviewer.close();
}
