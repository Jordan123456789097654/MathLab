# MathLabOS contract (shared by all OS modules)

Everything lives in `web/src/os/`. Do not edit files outside your assigned folder or files, and do not edit `web/src/App.jsx`, `server.js`, `dm.js`, `chat.js`, `db.js`, or `public/`. The integrator (main session) wires things into the app.

## Window manager (`web/src/os/windows/`)

`WindowManagerProvider` wraps the desktop and exposes `useWindows()` returning:

- `windows`: array of `{ id, appId, title, x, y, w, h, minimized, maximized, snap, z, props }`, ordered by `z` (highest is front).
- `openApp(appId, props?)`: opens a new window for an app in the registry. Returns the window id.
- `focusWindow(id)`
- `closeWindow(id)`
- `minimizeWindow(id)`, `restoreWindow(id)`
- `toggleMaximize(id)`
- `moveWindow(id, x, y)`, `resizeWindow(id, w, h)`
- `snapWindow(id, zone)` where zone is `"left" | "right" | "max" | "tl" | "tr" | "bl" | "br" | null`
- `cycleFocus()`: used by Alt+Tab.
- `endTask(id)`: same as closeWindow, but used by Task Manager.

`WindowFrame` renders one window: title bar with minimize, maximize and close buttons, drag, resize handles, and the app's component inside. Snapping zones are the left and right halves, maximise (top edge), and quarters (corners).

Window positions and sizes are saved to `localStorage` under `mathlabos-windows-v1`, so they survive reloads.

## Apps (`web/src/os/apps/`)

Each app is a React component that receives `{ windowId, props }`. The registry at `web/src/os/apps/registry.js` is the only place apps are listed:

```js
export const APPS = [
  { id: "browser", title: "Browser", icon: "globe", component: BrowserApp, pinned: true, launcher: true },
  // ...
];
```

Fields: `id`, `title`, `icon` (a name from `web/src/components/Icons.jsx` or a short emoji), `component`, `pinned` (on the shelf by default), `launcher` (shown in the launcher).

Default pinned apps: Browser, Files, Chat, Settings.

## Shell pieces (`web/src/os/shell/`)

- `OSRoot` (props: `account`, `isAdmin`, `onExit`): the whole desktop. It runs the boot animation first (5 seconds, every load), then the lock screen (account picker, then the password), then the desktop.
- `Shelf`: bottom bar with the launcher button, pinned and open apps, the tray and the clock.
- `Launcher`: search box at the top, a "Continue where you left off" row, and a grid of apps with 5 per row.
- `Tray`: clock and date, battery (`navigator.getBattery()` where it exists), online status as the Wi-Fi icon, the notification bell, and quick settings (theme, volume, wallpaper).
- `Notifications`: `notify({ title, body, appId })` and `useNotifications()`.
- `Boot`, `Lock`.

## Settings for performance (`web/src/os/perf.js`)

`getPerfMode()`, `setPerfMode(mode)` with modes `"low" | "balanced" | "high"`. Low mode turns off the boot animation and live wallpapers and pauses inactive windows. The mode is stored in `localStorage` under `mathlabos-perf-v1`, and first run detects low-end devices (under 2 GB of memory where `navigator.deviceMemory` is available, otherwise frame-rate measurement).

## Security rules (apply to everything)

- Never insert user-supplied text with `innerHTML` or `dangerouslySetInnerHTML`. Use text nodes.
- Apps that run third-party code must run inside a sandboxed `<iframe sandbox="allow-scripts">` with no access to the parent session. Built-in apps are first-party code.
- Never store passwords, tokens or session IDs in `localStorage`. The session is an HttpOnly cookie already.
- Admin-only features must check `isAdmin` on the client for display, and the server must enforce the same check.
- Every admin action that touches user data must write an audit entry on the server (the integrator does this).
- No `eval` or `new Function` on user-supplied strings.
- Keep all URLs from users to `http:` or `https:`.

## Style

Two-space-free, tab-indented React function components, `.jsx`. Use plain CSS classes prefixed with `os-` and put styles in `web/src/os/os.css` (only the owner of the shell writes this file; other agents send their CSS to the shell owner by adding it under a comment block `/* APP: <name> */` at the end of their own file `web/src/os/apps/<name>.css`, which the shell imports).
