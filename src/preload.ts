import { contextBridge, ipcRenderer, IpcRendererEvent } from "electron";

type Listener<T> = (value: T) => void;

function on<T>(channel: string, cb: Listener<T>): () => void {
  const handler = (_e: IpcRendererEvent, value: T) => cb(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

// Exposed exactly once (calling exposeInMainWorld twice with the same key throws)
contextBridge.exposeInMainWorld("electronAPI", {
  // Settings
  getSettings:      () => ipcRenderer.invoke("settings:get"),
  saveSettings:     (data: unknown) => ipcRenderer.invoke("settings:save", data),
  onSettingsChange: (cb: Listener<any>) => on("settings:changed", cb),
  pickGif:          (): Promise<string | null> => ipcRenderer.invoke("dialog:pickGif"),

  // System stats (CPU / GPU / RAM)
  getStats: (): Promise<{
    cpu: number;
    gpu: number | null;
    ramUsed: number;
    ramTotal: number;
  }> => ipcRenderer.invoke("stats:get"),

  // Shell (one per tab)
  createShell: (cols: number, rows: number): Promise<number> =>
    ipcRenderer.invoke("shell:create", { cols, rows }),
  sendInput:   (id: number, data: string) => ipcRenderer.send("shell:input", { id, data }),
  resize:      (id: number, cols: number, rows: number) =>
    ipcRenderer.send("shell:resize", { id, cols, rows }),
  closeShell:  (id: number) => ipcRenderer.send("shell:close", id),
  onOutput:    (cb: Listener<{ id: number; data: string }>) => on("shell:output", cb),
  onShellExit: (cb: Listener<{ id: number; exitCode: number }>) => on("shell:exit", cb),
  getCwd:      (): Promise<string> => ipcRenderer.invoke("shell:cwd"),

  // Window controls
  windowClose:    () => ipcRenderer.send("window:close"),
  windowMinimize: () => ipcRenderer.send("window:minimize"),
  windowMaximize: () => ipcRenderer.send("window:maximize"),

  // Window events (for animations)
  onWindowState: (cb: Listener<"maximize" | "unmaximize" | "minimize" | "restore">) =>
    on("window:state", cb),
  onWindowMove: (cb: Listener<boolean>) => on("window:move", cb),
});

// Settings type

type Settings = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  cursorStyle: string;
  cursorBlink: boolean;
  scrollback: number;
  cursorSmoothCaretAnimation: boolean;
  theme: {
    background: string;
    foreground: string;
    cursor: string;
    cursorAccent: string;
    selectionBackground: string;
    black: string;
    red: string;
    green: string;
    yellow: string;
    blue: string;
    magenta: string;
    cyan: string;
    white: string;
    brightBlack: string;
    brightRed: string;
    brightGreen: string;
    brightYellow: string;
    brightBlue: string;
    brightMagenta: string;
    brightCyan: string;
    brightWhite: string;
  };
};

contextBridge.exposeInMainWorld("electronAPI", {
  sendInput: (input: string) =>
    ipcRenderer.send("shell:input", input),

  resize: (cols: number, rows: number) =>
    ipcRenderer.send("shell:resize", { cols, rows }),

  onOutput: (callback: (data: string) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: string) =>
      callback(data);

    ipcRenderer.on("shell:output", handler);

    return () =>
      ipcRenderer.removeListener("shell:output", handler);
  },
  
  getSettings: (): Promise<Settings> =>
    ipcRenderer.invoke("settings:get"),

  saveSettings: (data: Settings) =>
    ipcRenderer.invoke("settings:save", data),

  onSettingsChange: (callback: (data: Settings) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: Settings) =>
      callback(data);

    ipcRenderer.on("settings:changed", handler);

    return () =>
      ipcRenderer.removeListener("settings:changed", handler);
  },

  getCwd: (): Promise<string> =>
    ipcRenderer.invoke("shell:cwd"),

  windowClose: () =>
    ipcRenderer.send("window:close"),

  windowMinimize: () =>
    ipcRenderer.send("window:minimize"),

  windowMaximize: () =>
    ipcRenderer.send("window:maximize"),
});