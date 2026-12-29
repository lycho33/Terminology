import { expect, test } from "@playwright/test";
import {
  API,
  newName,
  openCreate,
  openEdit,
  readTerm,
  savedTerm,
  showTerm,
  termUrl,
} from "./support/helpers.mjs";

const submitted = `  <svg xmlns="http://www.w3.org/2000/svg" width="64" height="32">
  <title>Submitted flow</title>
  <rect width="64" height="32" fill="teal"/>
</svg>  `;
const stored = submitted.replace("Submitted flow", "Stored flow").replace("teal", "purple");
const partial = submitted.replace(
  "</svg>",
  '  <foreignObject width="20" height="20"><div xmlns="http://www.w3.org/1999/xhtml">Label</div></foreignObject>\n</svg>',
);
const malformed = '<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>';
const featureTimeout = 5_000;

test.use({ colorScheme: "light" });

const source = (page) => page.getByRole("textbox", { name: "Diagram", exact: true });
const views = (page) => page.getByRole("group", { name: "Diagram view" });
const view = (page, name) => views(page).getByRole("button", { name, exact: true });
const draftSvg = (page) => page.getByRole("img", { name: "Draft SVG diagram" });
const savedSvg = (page) => page.getByRole("img", { name: "Saved SVG diagram" });
const button = (page, name) => page.getByRole("button", { name, exact: true });

function watchWrites(page, method, url) {
  const bodies = [];
  page.on("request", (request) => {
    if (request.url() === url && request.method() === method) {
      bodies.push(request.postDataJSON());
    }
  });
  return bodies;
}

async function expectImage(image) {
  await expect(image).toBeVisible({ timeout: featureTimeout });
  await expect.poll(() => image.evaluate((element) => element.naturalWidth))
    .toBeGreaterThan(0);
}

// Compare the drawing at its intrinsic size, independent of the card layout.
async function renderedPreview(image) {
  await expectImage(image);
  return image.evaluate(async (element) => {
    await element.decode();
    const canvas = element.ownerDocument.createElement("canvas");
    canvas.width = element.naturalWidth;
    canvas.height = element.naturalHeight;
    canvas.getContext("2d").drawImage(element, 0, 0);
    return canvas.toDataURL();
  });
}

async function expectSingleSvgWrite(request, name, writes, expectedSource) {
  expect(writes).toHaveLength(1);
  expect(writes[0].diagram).toBe(expectedSource);
  const term = await readTerm(request, name);
  expect(term.diagram).toBe(expectedSource);
  return term;
}

const saveCases = [
  { mode: "create", method: "POST", saveLabel: "Create" },
  { mode: "edit", method: "PATCH", saveLabel: "Update" },
];

for (const { mode, method, saveLabel } of saveCases) {
  test(`SVG-01 ${mode}: preview or inspect the source without saving, then save the exact SVG`, async ({ page, request }) => {
    const original = mode === "edit" ? await savedTerm(request, "SVG edit") : null;
    const name = original?.name ?? newName("SVG create");
    const url = original ? termUrl(name) : `${API}/terms/`;
    const writes = watchWrites(page, method, url);
    await page.goto("/");
    if (original) {
      await openEdit(page, original);
    } else {
      await openCreate(page, name);
    }

    const editor = source(page);
    const preview = draftSvg(page);
    await expect(views(page)).toHaveCount(0);
    await editor.fill(submitted);
    await expect(view(page, "Code")).toHaveAttribute("aria-pressed", "true", { timeout: featureTimeout });
    await expect(preview).toBeHidden();
    const right = (box) => box.x + box.width;
    expect(right(await view(page, "Preview").boundingBox())).toBeCloseTo(right(await editor.boundingBox()), 0);

    await view(page, "Preview").click();
    const draftPreview = await renderedPreview(preview);
    await expect(editor).toBeHidden();
    await view(page, "Code").click();
    await expect(editor).toHaveValue(submitted);
    await expect(preview).toBeHidden();
    expect(writes).toHaveLength(0);
    if (original) {
      expect(await readTerm(request, name)).toEqual(original);
    } else {
      expect((await request.get(termUrl(name))).status()).toBe(404);
    }

    await button(page, saveLabel).click();
    const saved = savedSvg(page);
    expect(await renderedPreview(saved), "Saved preview matches the draft").toBe(draftPreview);
    const persisted = await expectSingleSvgWrite(request, name, writes, submitted);

    await page.reload();
    await showTerm(page, persisted);
    expect(await renderedPreview(saved), "Reloaded preview matches the draft").toBe(draftPreview);
    await view(page, "Code").click();
    await expect(saved).toBeHidden();
    expect(await page.getByLabel("Original SVG code").textContent()).toBe(submitted);
  });
}

test("Editing the definition and SVG together sends one full update", async ({ page, request }) => {
  const original = await savedTerm(request, "mixed edit", { definition: "Before" });
  const writes = watchWrites(page, "PATCH", termUrl(original.name));
  await page.goto("/");
  await openEdit(page, original);
  await page.getByRole("textbox", { name: "Definition", exact: true }).fill("  After  ");
  await source(page).fill(submitted);
  await button(page, "Update").click();
  await expectImage(savedSvg(page));

  expect(writes).toEqual([{ name: original.name, definition: "After", diagram: submitted }]);
  expect(await readTerm(request, original.name)).toEqual({
    ...original, definition: "After", diagram: submitted,
  });
});

test("Malformed SVG: show a validation message, keep the source, and send no create request", async ({ page, request }) => {
  const name = newName("invalid SVG");
  const writes = watchWrites(page, "POST", `${API}/terms/`);
  await page.goto("/");
  await openCreate(page, name);
  await source(page).fill(malformed);
  await expect(page.getByRole("alert")).toContainText(/complete SVG/i, { timeout: featureTimeout });
  await expect(draftSvg(page)).toHaveCount(0);
  const create = button(page, "Create");
  if (await create.isEnabled()) await create.click();
  await expect(source(page)).toHaveValue(malformed);
  expect(writes).toHaveLength(0);
  expect((await request.get(termUrl(name))).status()).toBe(404);
});

test("SVG-02 through SVG-04: name omitted elements and save only with the user's consent", async ({ page, request }) => {
  const name = newName("partial SVG");
  const writes = watchWrites(page, "POST", `${API}/terms/`);
  await page.goto("/");
  await openCreate(page, name);
  await source(page).fill(partial);
  await expect(view(page, "Preview")).toBeVisible({ timeout: featureTimeout });
  await view(page, "Preview").click();
  await expectImage(draftSvg(page));
  const warning = page.getByText(/Preview is incomplete/i);
  await expect(warning).toContainText("<foreignObject>");
  await expect(button(page, "Save original SVG")).toBeVisible();
  await expect(button(page, "Create")).toBeDisabled();
  await button(page, "Paste a different SVG").click();
  await expect(source(page)).toBeFocused();
  await expect(source(page)).toHaveValue(partial);
  expect(writes).toHaveLength(0);
  expect((await request.get(termUrl(name))).status()).toBe(404);

  await source(page).fill(submitted);
  await view(page, "Preview").click();
  await expect(warning).toHaveCount(0);
  await view(page, "Code").click();
  await source(page).fill(partial);
  await view(page, "Preview").click();
  await button(page, "Save original SVG").click();
  await expectImage(savedSvg(page));
  await expectSingleSvgWrite(request, name, writes, partial);
});

async function loseSaveResponse({ page, request }, diagram, waitForDeadline = false) {
  const term = await savedTerm(request, "SVG recovery", { diagram, definition: "Keep this definition" });
  await page.goto("/");
  await openEdit(page, term);

  const writes = [];
  let readsAfterWrite = 0;
  const heldReply = Promise.withResolvers();
  await page.route(termUrl(term.name), async (route) => {
    const incoming = route.request();
    if (incoming.method() === "PATCH") {
      writes.push(incoming.postDataJSON());
      if (writes.length === 1) {
        if (waitForDeadline) {
          expect((await route.fetch()).status()).toBe(200);
          // Let the app's own timeout end the pending save in this case.
          await heldReply.promise;
          // The browser may already have closed the request.
          await route.abort("aborted").catch(() => {});
        } else {
          await route.abort("timedout");
        }
        return;
      }
    }
    if (incoming.method() === "GET" && writes.length > 0) readsAfterWrite++;
    await route.continue();
  });

  try {
    await source(page).fill(submitted);
    await button(page, "Update").click();
    await expect.poll(() => readsAfterWrite, {
      message: "A lost response must trigger a fresh GET for the term",
      timeout: featureTimeout,
    }).toBeGreaterThan(0);
    expect(writes).toEqual([{ diagram: submitted }]);
    return { term, writes };
  } finally {
    heldReply.resolve();
  }
}

test("SVG-05: the browser deadline triggers a fresh read and confirms the saved SVG", async ({ page, request }) => {
  const { term, writes } = await loseSaveResponse({ page, request }, stored, true);
  await expect(page.getByRole("status").filter({ hasText: "SVG save confirmed." })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "SVG conflict" })).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(await readTerm(request, term.name)).toEqual({ ...term, diagram: submitted });
});

for (const diagram of [null, ""]) {
  test(`SVG-06: keep the draft and report missing when the API returns ${JSON.stringify(diagram)}`, async ({ page, request }) => {
    const { term, writes } = await loseSaveResponse({ page, request }, diagram);
    await expect(page.getByRole("alert")).toContainText("No SVG is stored for this term.");
    await expect(source(page)).toHaveValue(submitted);
    expect(writes).toHaveLength(1);
    expect(await readTerm(request, term.name)).toEqual(term);
  });
}

for (const choice of ["Submitted SVG", "Stored SVG", "Cancel"]) {
  test(`SVG-07: resolve the preview conflict with ${choice}`, async ({ page, request }) => {
    const { term, writes } = await loseSaveResponse({ page, request }, stored);
    const modal = page.getByRole("dialog", { name: "SVG conflict" });
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAccessibleDescription(
      "The stored and submitted SVGs differ. Choose which one you'd like to save",
    );
    const bounds = await modal.boundingBox();
    const cancel = button(modal, "Cancel");
    const closeBounds = await cancel.boundingBox();
    expect(closeBounds.x).toBeGreaterThan(bounds.x + bounds.width / 2);
    expect(closeBounds.y).toBeLessThan(bounds.y + bounds.height / 2);

    const draftPreview = modal.getByRole("img", { name: "Submitted SVG" });
    const savedPreview = modal.getByRole("img", { name: "Stored SVG" });
    await expectImage(draftPreview);
    await expectImage(savedPreview);
    expect(await draftPreview.getAttribute("src")).not.toEqual(await savedPreview.getAttribute("src"));
    await expect(modal.getByText("<svg", { exact: false })).toHaveCount(0);
    const save = button(modal, "Save");
    await expect(save).toBeHidden();

    const label = choice === "Stored SVG" ? "Stored SVG" : "Submitted SVG";
    const selected = modal.getByRole("radio", { name: label });
    const preview = label === "Stored SVG" ? savedPreview : draftPreview;
    await expect(selected).not.toBeChecked();
    const border = () => selected.evaluate((radio) =>
      radio.ownerDocument.defaultView.getComputedStyle(radio.closest("label")).borderColor,
    );
    await cancel.focus();
    await cancel.hover();
    const beforeHover = await border();
    await preview.hover();
    await expect.poll(border).not.toBe(beforeHover);
    await expect(save).toBeHidden();
    await preview.click();
    await expect(selected).toBeChecked();
    await expect(save).toBeVisible();
    const saveBounds = await save.boundingBox();
    expect(saveBounds.x).toBeGreaterThan(bounds.x + bounds.width / 2);
    expect(saveBounds.y).toBeGreaterThan(bounds.y + bounds.height / 2);
    expect(writes).toHaveLength(1);
    expect(await readTerm(request, term.name)).toEqual(term);

    await (choice === "Cancel" ? cancel : save).click();
    await expect(modal).toBeHidden();
    const update = choice === "Submitted SVG";
    if (choice !== "Cancel") {
      await expectImage(savedSvg(page));
    }
    expect(writes).toEqual([{ diagram: submitted }, ...(update ? [{ diagram: submitted }] : [])]);
    expect(await readTerm(request, term.name)).toEqual({ ...term, diagram: update ? submitted : stored });
    if (choice === "Cancel") {
      await expect(source(page)).toHaveValue(submitted);
    } else {
      await view(page, "Code").click();
      expect(await page.getByLabel("Original SVG code").textContent()).toBe(update ? submitted : stored);
    }
  });
}

test("SVG-08: repeating the same PATCH leaves one term with the same saved state", async ({ request }) => {
  const term = await savedTerm(request, "SVG retry", { diagram: stored, definition: "Keep this definition" });
  const url = termUrl(term.name);
  const data = { diagram: submitted };

  const first = await request.patch(url, { data });
  expect(first.status()).toBe(200);
  const afterFirst = await readTerm(request, term.name);
  expect(afterFirst).toEqual({ ...term, diagram: submitted });

  const repeated = await request.patch(url, { data });
  expect(repeated.status()).toBe(200);
  expect(await repeated.json()).toEqual(await first.json());
  expect(await readTerm(request, term.name)).toEqual(afterFirst);
  const matching = await request.get(`${API}/terms/`, { params: { q: term.name } });
  expect(matching.status()).toBe(200);
  expect(await matching.json()).toEqual([afterFirst]);
});
