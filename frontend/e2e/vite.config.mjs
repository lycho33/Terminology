import { mergeConfig } from "vite";
import applicationConfig from "../vite.config.ts";

const apiOrigin = process.env.E2E_API_ORIGIN;
if (!process.env.E2E_EMPTY_ENV_DIR || !apiOrigin)
  throw new Error("Use the E2E runner to supply isolated configuration.");

// Keep the real application's plugins. Read no user .env files.
export default mergeConfig(applicationConfig, {
  envDir: process.env.E2E_EMPTY_ENV_DIR,
  build: { outDir: process.env.E2E_EMPTY_ENV_DIR + "/dist" },
  define: { "import.meta.env.E2E_API_ORIGIN": JSON.stringify(apiOrigin) },
  // Block accidental requests to the development API, even on a stale URL.
  preview: {
    headers: { "Content-Security-Policy": `connect-src ${apiOrigin}` },
  },
});
