import { app, BrowserWindow, ipcMain, dialog } from "electron";
import * as path from "path";
import * as os from "os";
import * as pty from "node-pty";
import { execFile } from "child_process";
import * as fs from "fs";

type Material = "acrylic" | "mica" | "tabbed" | "none";

let mainWindow: BrowserWindow | null = null;

// One pty per tab
const shells = new Map<number, pty.IPty>();
let nextShellId = 1;

const isWin = process.platform === "win32";
const isMac = process.platform === "darwin";

const settingsPath = path.join(
  app.isPackaged ? path.dirname(app.getPath("exe")) : path.join(__dirname, ".."),
  "settings.json"
);

// ── SETTINGS ───────────────────────────────────────────────

const defaultSettings = {
  fontFamily: "'Fira'",
  fontSize: 13,
  lineHeight: 1,
  cursorStyle: "block",
  cursorBlink: true,
  scrollback: 5000,
  cursorSmoothCaretAnimation: true,

  // Glass
  windowMaterial: "acrylic" as Material, // acrylic | mica | tabbed | none
  backgroundOpacity: 0.18,               // tint strength over the glass (0 = clear, 1 = solid)
  animations: true,                      // window open/close/minimize/maximize/move animations

  // Background GIF (drawn behind the terminal text)
  backgroundGif: "",                     // absolute path to a gif/png/jpg/webp, "" = none
  gifOpacity: 0.35,                      // 0..1
  gifFit: "cover",                       // cover | contain | fill

  theme: {
    background: "#1c1c1e", // tint (macOS dark gray) color; opacity comes from backgroundOpacity
    foreground: "#ffffff",
    cursor: "#ffffff",
    cursorAccent: "#000000",
    selectionBackground: "rgba(255,255,255,0.18)",
    black: "#000000",
    red: "#f48771",
    green: "#89d185",
    yellow: "#dcdcaa",
    blue: "#569cd6",
    magenta: "#c586c0",
    cyan: "#4ec9b0",
    white: "#d4d4d4",
    brightBlack: "#666666",
    brightRed: "#f48771",
    brightGreen: "#89d185",
    brightYellow: "#dcdcaa",
    brightBlue: "#569cd6",
    brightMagenta: "#c586c0",
    brightCyan: "#4ec9b0",
    brightWhite: "#ffffff",
  },
  showIntro: true,
  startupEnabled: true,
};

type Settings = typeof defaultSettings;

// Fills in keys added in newer versions so old settings.json files keep working
function mergeSettings(raw: Partial<Settings>): Settings {
  return {
    ...defaultSettings,
    ...raw,
    theme: { ...defaultSettings.theme, ...(raw.theme ?? {}) },
  };
}

function loadSettings(): Settings {
  try {
    if (!fs.existsSync(settingsPath)) {
      writeSettings(defaultSettings);
      return defaultSettings;
    }
    return mergeSettings(JSON.parse(fs.readFileSync(settingsPath, "utf-8")));
  } catch (err) {
    console.error("loadSettings error:", err);
    return defaultSettings;
  }
}

function writeSettings(s: Settings): void {
  fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2), "utf-8");
}

function applyMaterial(material: Material): void {
  if (!mainWindow || !isWin) return;
  mainWindow.setBackgroundMaterial(material);
}

function broadcastSettings(s: Settings): void {
  applyMaterial(s.windowMaterial);
  send("settings:changed", s);
}

function watchSettings(): void {
  let timer: NodeJS.Timeout | null = null;
  try {
    // fs.watch fires several times per save, and mid-write reads can be partial,
    // so debounce before reading
    fs.watch(settingsPath, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          broadcastSettings(mergeSettings(JSON.parse(fs.readFileSync(settingsPath, "utf-8"))));
        } catch (err) {
          console.error("Settings error:", err);
        }
      }, 120);
    });
  } catch (err) {
    console.error("watchSettings error:", err);
  }
}

// ── WINDOW ───────────────────────────────────────────────

function send(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow(): void {
  const settings = loadSettings();

  mainWindow = new BrowserWindow({
    width: 900,
    height: 600,
    minWidth: 500,
    minHeight: 300,
    // frame:false removes the DWM frame, and on many Windows 11 builds that kills
    // acrylic entirely. titleBarStyle "hidden" hides the title bar but keeps the
    // DWM frame: acrylic works, plus native rounded corners, shadow and Snap.
    ...(isWin ? { titleBarStyle: "hidden" as const } : { frame: false }),
    backgroundColor: "#00000000",
    ...(isWin ? { backgroundMaterial: settings.windowMaterial } : {}),
    ...(isMac
      ? {
          vibrancy: "under-window" as const,
          visualEffectState: "active" as const,
          transparent: true,
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
    title: "Terminal",
    icon: path.join(__dirname, "../resources/icon.ico"),
  });

  mainWindow.loadFile(path.join(__dirname, "../index.html"));

  // mainWindow.webContents.openDevTools();

  // ── Window state → renderer (drives the animations) ──
  const sendState = (state: string) => send("window:state", state);
  mainWindow.on("maximize",   () => sendState("maximize"));
  mainWindow.on("unmaximize", () => sendState("unmaximize"));
  mainWindow.on("minimize",   () => sendState("minimize"));
  mainWindow.on("restore",    () => sendState("restore"));

  // "will-move" fires continuously while dragging; debounce it into start/end
  let moving = false;
  let moveTimer: NodeJS.Timeout | null = null;
  mainWindow.on("will-move", () => {
    if (!moving) {
      moving = true;
      send("window:move", true);
    }
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      moving = false;
      send("window:move", false);
    }, 180);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    for (const p of shells.values()) p.kill();
    shells.clear();
  });
}

// ── SHELL (one per tab) ──────────────────────────────────

function spawnShell(cols = 80, rows = 24): number {
  const id = nextShellId++;
  const shell = isWin ? "powershell.exe" : process.env.SHELL || "/bin/zsh";

  const args = isWin
    ? [
        "-NoLogo",
        "-NoExit",
        "-Command",
        `
          function prompt {
            $p = (Get-Location).Path -replace '\\\\','/'
            # Tell the terminal the current folder (OSC 7) for the title bar.
            # Written separately so PSReadLine doesn't count it in the prompt width.
            [Console]::Write("$([char]27)]7;file://localhost/$p$([char]7)")
            "φ $p > "
          }
          Clear-Host
        `,
      ]
    : [];

  const proc = pty.spawn(shell, args, {
    name: "xterm-256color",
    cols,
    rows,
    cwd: os.homedir(),
    env: process.env as { [key: string]: string },
  });

  shells.set(id, proc);

  proc.onData((data: string) => send("shell:output", { id, data }));

  proc.onExit(({ exitCode }) => {
    // Only notify the renderer if the tab didn't already close this shell itself
    if (shells.delete(id)) send("shell:exit", { id, exitCode });
  });

  return id;
}

// ── IPC SETTINGS ─────────────────────────────────────────

ipcMain.handle("settings:get", () => loadSettings());

ipcMain.handle("settings:save", (_event, data: Settings) => {
  const merged = mergeSettings(data);
  writeSettings(merged);
  broadcastSettings(merged);
});

// File picker for the background GIF
ipcMain.handle("dialog:pickGif", async () => {
  if (!mainWindow) return null;
  const r = await dialog.showOpenDialog(mainWindow, {
    title: "Choose a background image",
    properties: ["openFile"],
    filters: [{ name: "Images", extensions: ["gif", "apng", "png", "jpg", "jpeg", "webp"] }],
  });
  return r.canceled ? null : r.filePaths[0];
});

// ── SHELL IPC ───────────────────────────────────────────

ipcMain.handle("shell:create", (_e, { cols, rows }: { cols: number; rows: number }) =>
  spawnShell(cols, rows)
);

ipcMain.on("shell:input", (_e, { id, data }: { id: number; data: string }) => {
  shells.get(id)?.write(data);
});

ipcMain.on("shell:resize", (_e, { id, cols, rows }: { id: number; cols: number; rows: number }) => {
  try {
    shells.get(id)?.resize(cols, rows);
  } catch {
    /* pty may already be gone */
  }
});

ipcMain.on("shell:close", (_e, id: number) => {
  const p = shells.get(id);
  if (!p) return;
  shells.delete(id); // delete first so onExit doesn't echo back to the renderer
  p.kill();
});

ipcMain.handle("shell:cwd", () => os.homedir());

// ── WINDOW CONTROLS ──────────────────────────────────────

ipcMain.on("window:close", () => mainWindow?.close());
ipcMain.on("window:minimize", () => mainWindow?.minimize());
ipcMain.on("window:maximize", () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize();
  else mainWindow?.maximize();
});

// ── CPU: compare cumulative CPU times between two samples
function cpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) {
    for (const t of Object.values(c.times)) total += t;
    idle += c.times.idle;
  }
  return { idle, total };
}
let prevCpu = cpuTimes();
function cpuPercent() {
  const cur = cpuTimes();
  const dIdle = cur.idle - prevCpu.idle;
  const dTotal = cur.total - prevCpu.total;
  prevCpu = cur;
  return dTotal > 0 ? Math.round((1 - dIdle / dTotal) * 100) : 0;
}

// ── GPU: polled in the background and cached, because the queries are slow
let gpuPercent: number | null = null;
let gpuBusy = false;

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true, timeout: 4000 }, (err, out) =>
      err ? reject(err) : resolve(out.toString())
    );
  });
}

async function pollGpu() {
  if (gpuBusy) return;
  gpuBusy = true;
  try {
    // NVIDIA
    const out = await run("nvidia-smi", [
      "--query-gpu=utilization.gpu", "--format=csv,noheader,nounits",
    ]);
    gpuPercent = Math.min(100, parseInt(out.split("\n")[0], 10));
  } catch {
    try {
      // Any GPU on Windows 10+ (AMD / Intel / NVIDIA): sum of 3D engine usage
      const out = await run("powershell", [
        "-NoProfile", "-Command",
        "(Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage').CounterSamples | Measure-Object CookedValue -Sum | ForEach-Object { [math]::Round($_.Sum) }",
      ]);
      const v = parseInt(out.trim(), 10);
      gpuPercent = Number.isFinite(v) ? Math.min(100, v) : null;
    } catch {
      gpuPercent = null;
    }
  } finally {
    gpuBusy = false;
  }
}
pollGpu();
setInterval(pollGpu, 2500);

ipcMain.handle("stats:get", () => ({
  cpu: cpuPercent(),
  gpu: gpuPercent,
  ramUsed: os.totalmem() - os.freemem(),
  ramTotal: os.totalmem(),
}));

// ── APP START ────────────────────────────────────────────

app.whenReady().then(() => {
  loadSettings(); // make sure settings.json exists before watching it
  createWindow(); // the renderer opens the first tab itself
  watchSettings();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});