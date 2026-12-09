import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { API, newName, openCreate, openEdit, readTerm, showTerm } from "./support/helpers.mjs";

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

test("TermCard previews pasted SVG and saves the original code", async ({ page, request }, testInfo) => {
  const name = "Request flow " + randomUUID().slice(0, 8);
  const seeded = await request.post(API + "/terms/", {
    data: { name, definition: "How Terminology looks up a term.", diagram: "Browser → API → Neo4j" },
  });
  expect(seeded.status()).toBe(201);
  const term = await readTerm(request, name);
  await page.goto("/");
  await openEdit(page, term);

  const writes = [];
  page.on("request", (entry) => {
    if (entry.method() === "PATCH" && entry.url().startsWith(API + "/terms/")) writes.push(entry);
  });
  const code = page.getByRole("textbox", { name: "Diagram", exact: true });
  await code.fill(svg);
  await code.evaluate((input) => {
    input.setSelectionRange(0, 0);
    input.scrollTop = 0;
  });
  const draft = page.getByRole("img", { name: "Draft SVG diagram" });
  await expect(draft).toBeVisible();
  await expect.poll(() => draft.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(code).toHaveValue(svg);
  expect(await readTerm(request, name)).toEqual(term);
  expect(writes).toHaveLength(0);
  await testInfo.attach("01-code-and-preview", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  // Give the two side-by-side panels time on screen in the recording.
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Update", exact: true }).click();
  const saved = page.getByRole("img", { name: "Saved SVG diagram" });
  await expect(saved).toBeVisible();
  await expect.poll(() => saved.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  expect(writes).toHaveLength(1);
  expect((await readTerm(request, name)).diagram).toBe(svg);
  await page.getByText("View SVG code", { exact: true }).click();
  const original = page.getByLabel("Original SVG code");
  await expect(original).toBeVisible();
  expect(await original.textContent()).toBe(svg);
  await testInfo.attach("02-saved-figure-and-original-code", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  await page.waitForTimeout(950);
  await page.reload();
  await showTerm(page, term);
  await expect(saved).toBeVisible();
});

test("Create shows an SVG error and saves after correction", async ({ page, request }) => {
  const name = newName("service map");
  await page.goto("/");
  await openCreate(page, name);
  const creates = [];
  page.on("request", (entry) => {
    if (entry.method() === "POST" && entry.url() === API + "/terms/") creates.push(entry);
  });
  const field = page.getByRole("textbox", { name: "Diagram", exact: true });
  await field.fill('<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>');
  await expect(page.getByRole("alert")).toContainText("Use complete SVG");
  await expect(page.getByRole("img", { name: "Draft SVG diagram" })).toHaveCount(0);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(field).toBeVisible();
  expect(creates).toHaveLength(0);

  await field.fill(svg);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Draft SVG diagram" })).toBeVisible();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("img", { name: "Saved SVG diagram" })).toBeVisible();
  expect(creates).toHaveLength(1);
  expect((await readTerm(request, name)).diagram).toBe(svg);
});
