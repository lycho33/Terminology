import { expect, test } from "@playwright/test";
import { openEdit, readTerm, savedTerm } from "./support/helpers.mjs";

test("Cancel a term edit and return to the saved definition", async ({ page, request }, testInfo) => {
  const term = await savedTerm(request, "prototype cancel", { definition: "Saved definition" });
  await page.goto("/");
  await openEdit(page, term);
  const definition = page.getByRole("textbox", { name: "Definition", exact: true });
  await definition.fill("");
  await definition.pressSequentially("Unsaved draft", { delay: 65 });
  await testInfo.attach("01-draft-before-cancel", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  await page.getByRole("button", { name: "Cancel update", exact: true }).click();
  await expect(page.getByText("Saved definition", { exact: true })).toBeVisible();
  expect(await readTerm(request, term.name)).toEqual(term);
  await testInfo.attach("02-saved-definition-after-cancel", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
});
