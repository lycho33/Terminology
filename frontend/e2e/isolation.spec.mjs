import { expect, test } from "@playwright/test";
import { API, lookup, newName } from "./support/helpers.mjs";

test("browser and test helpers use the same isolated API", async ({ page, baseURL }) => {
  const web = new URL(baseURL);
  const api = new URL(API);
  for (const url of [web, api]) {
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.port).toBeTruthy();
    expect(["3030", "8000"]).not.toContain(url.port);
  }
  expect(web.origin).not.toBe(api.origin);

  const response = await page.goto("/");
  expect(response.headers()["content-security-policy"]).toBe(`connect-src ${API}`);
  const query = newName("isolation");
  const search = page.waitForResponse(
    (res) => new URL(res.url()).searchParams.get("q") === query,
  );
  await lookup(page, query);
  const result = await search;
  expect(new URL(result.url()).origin).toBe(API);
  expect(result.status()).toBe(404);
});
