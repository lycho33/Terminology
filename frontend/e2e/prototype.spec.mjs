import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { API, newName, openCreate, readTerm, showTerm } from "./support/helpers.mjs";

test.use({ colorScheme: "light", viewport: { width: 1120, height: 1000 } });

const svg = `  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 188" width="400" height="188">
  <title>Term lookup request flow</title>
  <rect width="400" height="188" rx="18" fill="#f0f9f7"/>
  <text x="200" y="47" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#163c36">Term lookup</text>
  <g fill="#ffffff" stroke="#148174" stroke-width="2">
    <rect x="20" y="77" width="99" height="53" rx="10"/>
    <rect x="151" y="77" width="98" height="53" rx="10"/>
    <rect x="281" y="77" width="99" height="53" rx="10"/>
  </g>
  <path d="M123 103h22m-6-6 6 6-6 6m115-6h21m-6-6 6 6-6 6" fill="none" stroke="#148174" stroke-width="2"/>
  <g font-family="sans-serif" font-size="17" font-weight="700" text-anchor="middle" fill="#163c36">
    <text x="70" y="110">Browser</text>
    <text x="200" y="110">API</text>
    <text x="330" y="110">Neo4j</text>
  </g>
  <text x="200" y="158" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#365f57">Find the saved term and return its details</text>
</svg>  `;

async function expectRightAligned(button, diagramView) {
  await expect(button).toBeVisible();
  await expect(diagramView).toBeVisible();
  await expect.poll(async () => {
    const [control, pane] = await Promise.all([button.boundingBox(), diagramView.boundingBox()]);
    return Math.abs((control.x + control.width) - (pane.x + pane.width));
  }).toBeLessThan(1);
}

test("TermCard switches between code and preview, then saves the original SVG", async ({ page, request }, testInfo) => {
  const name = "Request flow " + randomUUID().slice(0, 8);
  const seeded = await request.post(API + "/terms/", {
    data: { name, definition: "How Terminology looks up a term." },
  });
  expect(seeded.status()).toBe(201);
  const term = await readTerm(request, name);
  await page.goto("/");
  await showTerm(page, term);
  const views = page.getByRole("group", { name: "Diagram view" });
  await expect(page.getByText("No diagram saved yet.", { exact: true })).toBeVisible();
  await expect(views).toHaveCount(0);
  await page.getByRole("button", { name: "Edit " + term.name, exact: true }).click();

  const writes = [];
  page.on("request", (entry) => {
    if (entry.method() === "PATCH" && entry.url().startsWith(API + "/terms/")) writes.push(entry);
  });
  const code = page.getByRole("textbox", { name: "Diagram", exact: true });
  const draft = page.getByRole("img", { name: "Draft SVG diagram" });
  const codeButton = views.getByRole("button", { name: "Code", exact: true });
  const previewButton = views.getByRole("button", { name: "Preview", exact: true });

  await expect(code).toHaveValue("");
  await expect(views).toHaveCount(0);
  await testInfo.attach("00-no-controls-before-paste", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await page.waitForTimeout(650);
  await code.fill(svg);
  await code.evaluate((input) => {
    input.setSelectionRange(0, 0);
    input.scrollTop = 0;
  });
  await expect(codeButton).toHaveAttribute("aria-pressed", "true");
  await expect(draft).toHaveCount(0);
  await expectRightAligned(previewButton, code);
  await testInfo.attach("01-edit-code", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  // Keep each selected view visible in the prototype recording.
  await page.waitForTimeout(950);
  await previewButton.click();
  await expect(previewButton).toHaveAttribute("aria-pressed", "true");
  await expect(code).toBeHidden();
  await expect(draft).toBeVisible();
  await expect.poll(() => draft.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await expectRightAligned(previewButton, page.locator("figure").filter({ has: draft }));
  await testInfo.attach("02-edit-preview", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  await page.waitForTimeout(950);
  await codeButton.click();
  await expect(code).toHaveValue(svg);
  await expect(draft).toHaveCount(0);
  expect(await readTerm(request, name)).toEqual(term);
  expect(writes).toHaveLength(0);

  await previewButton.click();
  await page.getByRole("button", { name: "Update", exact: true }).click();
  const saved = page.getByRole("img", { name: "Saved SVG diagram" });
  const original = page.getByLabel("Original SVG code");
  await expect(saved).toBeVisible();
  await expect.poll(() => saved.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(original).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect((await readTerm(request, name)).diagram).toBe(svg);

  await page.waitForTimeout(900);
  await codeButton.click();
  await expect(saved).toHaveCount(0);
  await expect(original).toBeVisible();
  await expectRightAligned(previewButton, original);
  expect(await original.textContent()).toBe(svg);
  await testInfo.attach("03-saved-code", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await page.waitForTimeout(900);

  await page.reload();
  await showTerm(page, term);
  await expect(saved).toBeVisible();
});

test("Create switches between SVG views and saves after correction", async ({ page, request }, testInfo) => {
  const name = newName("service map");
  await page.goto("/");
  await openCreate(page, name);
  const creates = [];
  page.on("request", (entry) => {
    if (entry.method() === "POST" && entry.url() === API + "/terms/") creates.push(entry);
  });
  const field = page.getByRole("textbox", { name: "Diagram", exact: true });
  const views = page.getByRole("group", { name: "Diagram view" });
  await expect(field).toHaveValue("");
  await expect(views).toHaveCount(0);
  await field.fill('<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>');
  await expect(page.getByRole("alert")).toContainText("Use complete SVG");
  await expect(page.getByRole("img", { name: "Draft SVG diagram" })).toHaveCount(0);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(field).toBeVisible();
  expect(creates).toHaveLength(0);

  const preview = page.getByRole("img", { name: "Draft SVG diagram" });
  const codeButton = views.getByRole("button", { name: "Code", exact: true });
  const previewButton = views.getByRole("button", { name: "Preview", exact: true });
  await field.fill(svg);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(codeButton).toHaveAttribute("aria-pressed", "true");
  await expect(preview).toHaveCount(0);
  await expectRightAligned(previewButton, field);
  await field.fill("");
  await expect(views).toHaveCount(0);
  await field.fill(svg);
  await previewButton.click();
  await expect(preview).toBeVisible();
  await expect(field).toBeHidden();
  await expectRightAligned(previewButton, page.locator("figure").filter({ has: preview }));
  await testInfo.attach("04-create-preview", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await codeButton.click();
  await expect(preview).toHaveCount(0);
  await expect(field).toHaveValue(svg);
  expect(creates).toHaveLength(0);

  await previewButton.click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("img", { name: "Saved SVG diagram" })).toBeVisible();
  expect(creates).toHaveLength(1);
  expect((await readTerm(request, name)).diagram).toBe(svg);
  await codeButton.click();
  await expect(page.getByRole("img", { name: "Saved SVG diagram" })).toHaveCount(0);
  expect(await page.getByLabel("Original SVG code").textContent()).toBe(svg);
});

test("name omitted SVG elements and let the user decide whether to save", async ({ page, request }, testInfo) => {
  const name = "Draft with a label " + randomUUID().slice(0, 8);
  const incomplete = svg.replace("</svg>", '<foreignObject x="10" y="10" width="75" height="30"><div xmlns="http://www.w3.org/1999/xhtml">Embedded label</div></foreignObject></svg>');
  const writes = [];
  page.on("request", (entry) => {
    if (entry.method() === "POST" && entry.url() === API + "/terms/") writes.push(entry);
  });
  await page.goto("/");
  await openCreate(page, name);
  const code = page.getByRole("textbox", { name: "Diagram", exact: true });
  await code.fill(incomplete);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("img", { name: "Draft SVG diagram" })).toBeVisible();
  await expect(page.getByText(/Preview is incomplete/).filter({ hasText: "<foreignObject>" })).toBeVisible();
  await testInfo.attach("05-incomplete-preview", { body: await page.screenshot(), contentType: "image/png" });
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: "Paste a different SVG" }).click();
  await expect(code).toHaveValue(incomplete);
  await expect(code).toBeFocused();
  expect(writes).toHaveLength(0);

  await code.fill(svg);
  await expect(page.getByText(/Preview is incomplete/)).toHaveCount(0);
  await code.fill(incomplete);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByRole("button", { name: "Save original SVG" }).click();
  await expect(page.getByRole("img", { name: "Saved SVG diagram" })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect((await readTerm(request, name)).diagram).toBe(incomplete);
  await page.waitForTimeout(650);
});

for (const outcome of ["confirmed", "missing", "keep stored", "save submitted", "dismiss conflict", "escape conflict"]) {
  test(`check the saved SVG after a timeout and handle ${outcome}`, async ({ page, request }, testInfo) => {
    const name = "SVG recovery " + randomUUID().slice(0, 8);
    const storedSvg = svg.replaceAll("Term lookup", "Stored diagram");
    const created = await request.post(API + "/terms/", {
      data: { name, diagram: outcome === "missing" ? "" : storedSvg },
    });
    expect(created.status()).toBe(201);
    const term = await readTerm(request, name);
    const writes = [];
    let recoveryReads = 0;
    await page.goto("/");
    await showTerm(page, term);
    await page.getByRole("button", { name: "Edit " + term.name, exact: true }).click();
    await page.route((url) => url.origin === API && url.pathname === "/terms/" + encodeURIComponent(term.name), async (route) => {
      if (route.request().method() === "PATCH") {
        writes.push(route.request().postDataJSON());
        if (writes.length === 1) {
          if (outcome === "confirmed") {
            const committed = await route.fetch();
            expect(committed.ok()).toBe(true);
          }
          await route.abort("timedout");
          return;
        }
      } else if (route.request().method() === "GET" && writes.length) {
        recoveryReads++;
      }
      await route.continue();
    });

    const code = page.getByRole("textbox", { name: "Diagram", exact: true });
    await code.fill(svg);
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(page.getByRole("img", { name: "Draft SVG diagram" })).toBeVisible();
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect.poll(() => recoveryReads).toBeGreaterThan(0);
    expect(writes[0]).toEqual({ diagram: svg });

    if (outcome === "confirmed") {
      await expect(page.getByText("SVG save confirmed.", { exact: true })).toBeVisible();
      expect(writes).toHaveLength(1);
      expect((await readTerm(request, name)).diagram).toBe(svg);
      await testInfo.attach("06-save-confirmed", { body: await page.screenshot(), contentType: "image/png" });
      return;
    }
    if (outcome === "missing") {
      await expect(page.getByRole("alert")).toHaveText("No SVG is stored for this term.");
      await page.getByRole("button", { name: "Code", exact: true }).click();
      await expect(code).toHaveValue(svg);
      expect(writes).toHaveLength(1);
      expect((await readTerm(request, name)).diagram).toBe("");
      return;
    }

    const conflict = page.getByRole("dialog", { name: "SVG conflict" });
    await expect(conflict).toBeVisible();
    expect(await conflict.evaluate((dialog) => dialog.matches(":modal"))).toBe(true);
    await expect(conflict).toHaveAccessibleDescription("The stored and submitted SVGs differ. Choose which one you'd like to save");
    const save = conflict.getByRole("button", { name: "Save", exact: true });
    const submittedChoice = conflict.getByRole("radio", { name: "Submitted SVG" });
    const storedChoice = conflict.getByRole("radio", { name: "Stored SVG" });
    await expect(save).toHaveCount(0);
    await expect(submittedChoice).not.toBeChecked();
    await expect(storedChoice).not.toBeChecked();
    await expect(conflict.locator("pre")).toHaveCount(0);
    const submittedPreview = conflict.getByRole("img", { name: "Submitted SVG" });
    const storedPreview = conflict.getByRole("img", { name: "Stored SVG" });
    await expect.poll(() => submittedPreview.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await expect.poll(() => storedPreview.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    expect(decodeURIComponent(await submittedPreview.getAttribute("src"))).toContain("Term lookup request flow");
    expect(decodeURIComponent(await storedPreview.getAttribute("src"))).toContain("Stored diagram request flow");

    if (outcome === "dismiss conflict" || outcome === "escape conflict") {
      await submittedPreview.click();
      await expect(save).toBeVisible();
      if (outcome === "dismiss conflict") {
        await conflict.getByRole("button", { name: "Cancel", exact: true }).click();
      } else {
        await page.keyboard.press("Escape");
      }
      await expect(conflict).toHaveCount(0);
      await page.getByRole("button", { name: "Code", exact: true }).click();
      await expect(code).toHaveValue(svg);
      expect(writes).toHaveLength(1);
      expect((await readTerm(request, name)).diagram).toBe(storedSvg);
      return;
    }
    if (outcome === "save submitted") {
      const submittedCard = conflict.locator("label").filter({ has: submittedChoice });
      const normalBorder = await submittedCard.evaluate((card) => card.ownerDocument.defaultView.getComputedStyle(card).borderColor);
      await submittedPreview.hover();
      await expect.poll(() => submittedCard.evaluate((card) => card.ownerDocument.defaultView.getComputedStyle(card).borderColor)).not.toBe(normalBorder);
      await expect(save).toHaveCount(0);
      await testInfo.attach("07-svg-conflict-hover", { body: await page.screenshot(), contentType: "image/png" });
      await page.waitForTimeout(900);
    }

    await (outcome === "keep stored" ? storedPreview : submittedPreview).click();
    await expect(outcome === "keep stored" ? storedChoice : submittedChoice).toBeChecked();
    await expect(save).toBeVisible();
    expect(writes).toHaveLength(1);
    if (outcome === "save submitted") {
      await testInfo.attach("08-svg-conflict-selected", { body: await page.screenshot(), contentType: "image/png" });
      await page.waitForTimeout(1200);
    }
    await save.click();
    await expect(conflict).toHaveCount(0);
    await expect(page.getByRole("img", { name: "Saved SVG diagram" })).toBeVisible();
    expect(writes).toHaveLength(outcome === "keep stored" ? 1 : 2);
    expect((await readTerm(request, name)).diagram).toBe(outcome === "keep stored" ? storedSvg : svg);
    if (outcome === "save submitted") {
      const repeated = await request.patch(API + "/terms/" + encodeURIComponent(name), { data: { diagram: svg } });
      expect(repeated.ok()).toBe(true);
      expect((await readTerm(request, name)).diagram).toBe(svg);
      await page.waitForTimeout(650);
    }
  });
}
