import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createReviewer } from "./server.mjs";
import { revision } from "./examples/term-debt.mjs";
import { pilot } from "./pilot.mjs";

const tooling = resolve(process.env.REVIEWER_TOOLING ?? ".");
const { chromium } = createRequire(join(tooling, "frontend/package.json"))(
  "playwright",
);
const prs = [
  { ...revision, title: "Separate responsibilities" },
  { number: 12, head: pilot.head, base: "base", title: "Partial search" },
];
const reviewer = await createReviewer({
  playbackOnly: true,
  github: {
    read: async (number) => ({
      ...prs.find((pr) => pr.number === number),
      state: "open",
    }),
    list: async () => prs,
    files: async () => [
      { filename: "api/main.py" },
      { filename: "tests/test_api.py" },
    ],
    viewer: async () => "fixture",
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
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico"))
      errors.push(m.text());
  });
  await page.goto(origin + "/?pr=19");
  const feature = page.locator("#architecture-view"),
    debt = page.locator("#debt-view");
  const switchTo = async (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const click = async (selector) => debt.locator(selector).click();
  const active = feature.locator(".step.active");
  await feature.locator(".step").filter({ hasText: "Test double" }).click();
  await feature.locator('[data-code-mode="test"]').click();
  await feature
    .locator(".code")
    .getByText("Old/name", { exact: false })
    .first()
    .waitFor();
  await switchTo("Technical debt");
  assert.match(page.url(), /review=debt/);
  await page
    .locator("#review-views button:focus")
    .evaluate((button) => button.blur());
  await page.keyboard.press("ArrowLeft");
  assert.match(await active.textContent(), /Test double/);
  assert.equal(await debt.locator("[data-cleanup]").count(), 6);
  assert.equal(await debt.locator("[data-cleanup=name] .skill-tag").count(), 2);
  assert.equal(await debt.locator(".reason").count(), 2);
  assert.equal(await debt.locator("#td-result > .excerpt").count(), 5);
  assert.equal(
    await debt.locator('.new .ln[data-no="8"] .txt').textContent(),
    "    return name.capitalize()",
  );
  assert.equal(
    await debt.locator(".new .file a").first().getAttribute("href"),
    "https://github.com/lycho33/Terminology/blob/" +
      revision.head +
      "/api/models.py#L6-L8",
  );
  await click("[data-node=form]");
  await click("[data-task=save]");
  await click(".evidence summary");
  assert.match(await debt.locator(".evidence").innerText(), /planTermUpdate/);
  await switchTo("Feature review");
  assert.match(await active.innerText(), /Test double/);
  assert.equal(
    await feature
      .locator('[data-code-mode="test"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  await feature.locator('[data-command="play"]').click();
  await switchTo("Technical debt");
  assert.equal(
    await feature.locator('[data-command="pause"]').textContent(),
    "Resume",
  );
  assert.equal(
    await debt
      .locator("#td-browser [data-task=save]")
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.ok(await debt.locator(".evidence[open]").isVisible());
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const key of ["consent", "save", "rename", "query", "type", "name"]) {
      await click("[data-cleanup=" + key + "]");
      assert.equal(
        await debt
          .locator("[data-cleanup=" + key + "]")
          .getAttribute("aria-pressed"),
        "true",
      );
      const clipped = await debt
        .locator("#td-result > .excerpt")
        .evaluateAll((blocks) =>
          blocks.some(
            (block) =>
              block.scrollHeight > block.clientHeight + 1 ||
              block.scrollWidth > block.clientWidth + 1,
          ),
        );
      assert.equal(clipped, false, "Clipped " + key + " evidence at " + width);
      const diagram = await debt.locator(".edge").boundingBox();
      const list = await debt.locator("#td-list").boundingBox();
      assert.ok(diagram.y + diagram.height <= list.y);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        key + " at " + width,
      );
    }
  }
  for (const key of ["context", "action", "hook"]) {
    await click("[data-node=" + key + "]");
    assert.equal(
      await debt.locator("[data-cleanup=type]").getAttribute("aria-pressed"),
      "true",
    );
    assert.match(await debt.locator(".excerpt").first().innerText(), /tsx/);
  }
  await click("[data-group=introduced]");
  assert.match(await debt.innerText(), /No verified finding/);
  assert.equal(await debt.locator(".excerpt").count(), 0);
  await click("[data-group=remaining]");
  assert.equal(await debt.locator("[data-cleanup]").count(), 1);
  assert.match(await debt.locator("#td-task").innerText(), /409/);
  await switchTo("Feature review");
  await switchTo("Technical debt");
  assert.equal(
    await debt.locator("[data-group=remaining]").getAttribute("aria-pressed"),
    "true",
  );
  await click("[data-group=resolved]");
  assert.equal(
    await debt.locator("[data-node=hook]").getAttribute("aria-pressed"),
    "true",
  );
  await page.locator("#choose-pr").click();
  await page.locator("#pr-picker-list a").filter({ hasText: "#12" }).click();
  await debt.locator(".empty").waitFor();
  assert.match(await debt.innerText(), /No technical debt review/);
  assert.equal(await debt.locator("[data-cleanup]").count(), 0);
  assert.ok(await page.locator("#source-workspace").isVisible());
  await switchTo("Feature review");
  assert.equal(await feature.locator("#term-behavior option").count(), 17);
  assert.match(await feature.locator("h2").innerText(), /prefix and interior/);
  assert.deepEqual(errors, []);
  console.log(
    "Passed PR selection, both views, playback, shortcuts, committed evidence, debt categories and layout at three widths.",
  );
} finally {
  await browser?.close();
  await reviewer.close();
}
