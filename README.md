# Phi

<div align="center">
  <img width="256" height="256" alt="logo" src="https://github.com/user-attachments/assets/4ad265e2-04ba-4973-b951-f661d15647ec" />
</div>

<div align="center">
  <strong>A minimal, fast terminal emulator built with Electron — designed to stay out of your way.</strong>
</div>

---

<img width="1917" height="1078" alt="image" src="https://github.com/user-attachments/assets/e40456f3-1715-4c0e-8fbf-eed7eafdacd6" />


<img width="1187" height="817" alt="image" src="https://github.com/user-attachments/assets/ca233659-5162-4a01-ba8a-2f79cd7d0169" />

Phi Term is a custom terminal emulator built with Electron, xterm.js and node-pty. It has a glassy, macOS-style look and runs mainly on Windows 11, with macOS handled as well.

How it's built
main.ts (main process) creates the window, spawns a real shell (PowerShell on Windows, $SHELL or zsh elsewhere) for each pane, stores settings in settings.json and hot-reloads them when the file changes. It also collects CPU, GPU and RAM stats.
preload.ts is the bridge that exposes a safe electronAPI to the page.
index.html is the whole UI: layout, styling and the renderer logic.
Look and feel
Glass window: Acrylic, Mica or Tabbed material on Windows, vibrancy on macOS, with an adjustable tint opacity layered over it.
macOS-style title bar: red, yellow and green traffic-light buttons, the current folder in the title, and a spinning settings gear.
Intro splash with the Phi logo, plus open, close, minimize, maximize and drag animations.
Optional background GIF or image behind the text, with its own opacity and fit.
Custom fonts: Fira Code for the terminal and SF Pro for the UI.
Features
Tabs with the folder name as the label, middle-click to close, and Ctrl+1 to 9 or Ctrl+Tab to switch.
Split panes to the right or down, with draggable dividers.
Drag a tab onto another tab or pane to merge it into a split layout.
Right-click menu for copy, paste, select all, clear, split and close.
Copy/paste indicator: a small dot in the tab bar that flashes green.
Folder tracking: the PowerShell prompt (φ path >) reports the current directory so the title and tab names stay accurate.
Settings panel for material, opacity, animations, font, cursor style, scrollback, GIF and a full color theme, including all 16 ANSI colors, with live apply.
Status bar at the bottom with CPU, GPU and RAM bars that turn yellow at 70% and red at 90%, plus a live clock.
Hotkeys
Shortcut	Action
Ctrl+Shift+T	New tab
Ctrl+Shift+W	Close pane
Ctrl+Shift+D / E	Split right / down
Ctrl+Shift+C / Ctrl+V	Copy / paste

I can also describe a specific part in more detail, such as the split-pane tree or the settings system, if that's what you meant. If you meant an image, nothing came through, so try attaching it again.

## Features

- Powered by `node-pty` and `xterm.js` for native shell performance
- Custom titlebar with macOS-style window controls
- Fully themeable — colors, fonts, cursor style, and more
- Settings panel with live preview
- Intro splash screen (optional)
- Scrollback history up to 100,000 lines
- Clean black-first aesthetic

## Download

Head to [Releases](../../releases) to grab the latest installer.

## Built With

- [Electron](https://www.electronjs.org/)
- [xterm.js](https://xtermjs.org/)
- [node-pty](https://github.com/microsoft/node-pty)
- TypeScript

## Author

Made by **Meed .M**
