import { build } from "esbuild";
import { fileURLToPath } from "node:url";

export async function buildEditor() {
  const outdir = fileURLToPath(new URL("./node_modules/.cache/terminology-ide/", import.meta.url));
  await build({
    absWorkingDir: fileURLToPath(new URL(".", import.meta.url)),
    entryPoints: {
      editor: "./editor/editor.mjs",
      "editor.worker": "monaco-editor/esm/vs/editor/editor.worker.js",
      "ts.worker": "monaco-editor/esm/vs/language/typescript/ts.worker.js",
    },
    alias: {
      "monaco-vim": fileURLToPath(import.meta.resolve("monaco-vim")),
      "monaco-editor/esm/vs/editor/editor.api": "monaco-editor/esm/vs/editor/editor.api.js",
      "monaco-editor/esm/vs/editor/common/commands/shiftCommand": "monaco-editor/esm/vs/editor/common/commands/shiftCommand.js",
    },
    outdir,
    bundle: true,
    format: "esm",
    minify: true,
    assetNames: "[name]",
    loader: { ".ttf": "file" },
  });
  return outdir;
}
