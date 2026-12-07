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
await mkdir(output, { recursive: true });

const live = await startLive({
  repository: fileURLToPath(repository), tooling, head: pilot.head,
  viewerOrigin: "http://127.0.0.1:4000",
});
let browser, recordings;
try {
  recordings = await mkdtemp(join(tmpdir(), "terminology-clips-"));
  browser = await chromium.launch();
  for (const step of pilot.steps) {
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
      if (step.id === "type") {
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
    console.log("Recorded " + step.label + ".");
  }
} finally {
  await browser?.close();
  await live.close();
  if (recordings) await rm(recordings, { recursive: true, force: true });
}
