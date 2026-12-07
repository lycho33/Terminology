import { once } from "node:events";
import { app, BrowserWindow, dialog, nativeTheme, shell } from "electron";
import { createReviewer } from "../server.mjs";
import { buildEditor } from "./build-editor.mjs";

app.setName("Terminology PR Review");
if (process.env.REVIEWER_DESKTOP_PROFILE) app.setPath("userData", process.env.REVIEWER_DESKTOP_PROFILE);

// Title-bar layout and renderer navigation boundary adapted from T3 Code's
// DesktopWindow.ts at a86e3007ef3262f30769884490bdd93f9a260cec. See LICENSE-T3-CODE.
function titleBarOptions(dark, platform) {
  if (platform === "darwin") {
    return { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 16, y: 20 } };
  }
  return {
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: dark ? "#151b23" : "#f5f7f7",
      symbolColor: dark ? "#e9eff7" : "#15232b",
      height: 46,
    },
  };
}

let reviewer;
let window;

function openGitHub(url) {
  const link = URL.parse(url);
  if (link?.origin !== "https://github.com" || link.username || link.password) return;
  void shell.openExternal(link.href).catch((error) => dialog.showErrorBox("Cannot open GitHub", error.message));
}

async function start() {
  reviewer = await createReviewer({ playbackOnly: true, editorAssets: await buildEditor() });
  reviewer.server.listen(0, "127.0.0.1");
  await once(reviewer.server, "listening");
  const origin = "http://127.0.0.1:" + reviewer.server.address().port;
  const dark = nativeTheme.shouldUseDarkColors;
  window = new BrowserWindow({
    title: app.name,
    width: 1420,
    height: 1000,
    minWidth: 420,
    minHeight: 420,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: dark ? "#151b23" : "#f5f7f7",
    ...titleBarOptions(dark, process.platform),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    openGitHub(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event) => {
    if (URL.parse(event.url)?.origin === origin) return;
    event.preventDefault();
    openGitHub(event.url);
  });
  window.webContents.on("will-redirect", (event) => {
    if (URL.parse(event.url)?.origin !== origin) event.preventDefault();
  });
  window.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission === "fullscreen");
  });
  window.once("ready-to-show", () => window.show());
  await window.loadURL(origin + "/?view=desktop");
  console.log("Terminology desktop reviewer: " + origin + "/?view=desktop");
}

app.whenReady().then(start).catch((error) => {
  console.error(error.message);
  dialog.showErrorBox("Cannot start Terminology PR Review", error.message);
  app.quit();
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => { void reviewer?.close(); });
