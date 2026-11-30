# MathLabOS services contract

Read web/src/os/CONTRACT.md first. This file defines the server APIs and the client components for the remaining OS features. Security-critical: follow every security rule below.

## Rules for every server module

- Each server module lives at the repo root as `<name>.js` and exports `createX(ctx)` returning `{ handle(req, res, pathname, body) }`. `handle` returns `false` when the path is not its own, and otherwise sends a response itself.
- Modules never edit `server.js`, `db.js`, or other modules. The integrator wires them in and adds the data shapes to `db.js`.
- The integrator passes this ctx: `getDb()`, `saveDb()`, `sessionFor(req)` (returns `{ email, status, isAdmin }` or null), `isAdminAccount(name)`, `isModerator(name)`, `accessOf(name)`, `rateLimited(key, max, windowMs)`, `sendJson(res, status, body, headers?)`, `audit(actor, action, target)`, `dataDir`.
- Every route checks auth itself: no session returns 401, pending returns 403, and admin-only routes check `isAdminAccount`. Never trust the client's `isAdmin`.
- Writes must be validated: string length caps, allowlisted values, no path characters in names (reject `/ \ .. :` and control characters), JSON bodies capped.
- Only use `crypto.randomBytes` for IDs and tokens. Never log passwords, session IDs, or file contents.
- Data goes in `getDb()` under the top-level keys named below, and the integrator adds each key to the `SHAPE` table in `db.js`. Blobs (file contents, app packages) go on disk under `dataDir`, never in the JSON.
- Requests whose `Origin` is not allowed are already rejected by the integrator, so do not re-implement origin checks.

## Files (`files.js`, route prefix `/api/files`)

Data key: `files.items` (map of id -> item), `files.versions` (map of id -> array of version records), `files.links` (map of token -> link record).
Item: `{ id, owner, name, type: "file"|"folder", parent (folder id or null), mime, size, createdAt, modifiedAt, trashedAt (or null), sharedWith: [usernames] }`.
Blobs: `dataDir/os-files/<id>`.
Storage: one shared pool, `FILES_POOL_BYTES` env (default 5 GB). When full, delete the oldest trashed items first, then return 507 with a clear message.
Limits: no per-file size limit beyond the pool. Keep the last 5 versions of each file.
Trash: items stay 7 days, then are purged by a timer every hour.
Links: expire after 7 days, and need sign-in.

Routes:
- `GET /api/files/list?folder=<id|root>` -> `{ folder, items }` (items the caller owns or that are shared with them, not trashed).
- `POST /api/files/folder` `{ name, parent }` -> `{ item }`
- `POST /api/files/upload?parent=<id|root>&name=<name>` raw body, `Content-Type` = file mime -> `{ item }`
- `GET /api/files/item/:id` -> raw bytes with `Content-Disposition` attachment (owner or shared-with only)
- `PUT /api/files/item/:id` `{ name?, parent? }` -> rename or move
- `PUT /api/files/item/:id/content` raw body -> overwrite, keeps the previous version
- `GET /api/files/item/:id/versions` and `POST /api/files/item/:id/versions/:v/restore`
- `DELETE /api/files/item/:id` -> moves to trash
- `GET /api/files/trash`, `POST /api/files/item/:id/restore`, `POST /api/files/trash/empty`
- `POST /api/files/item/:id/share` `{ username }` -> adds to `sharedWith` and posts a notice to direct messages (call the DM module through ctx.sendDirectNotice if provided, else skip the notice)
- `POST /api/files/item/:id/link` -> `{ url }` expiring link; `GET /api/files/link/:token` (signed in) returns the bytes
- `GET /api/files/usage` -> `{ used, pool }`

## Camera (client, `apps/CameraApp.jsx`)

Uses `navigator.mediaDevices.getUserMedia`. Photo mode saves a JPEG, video mode records WebM, or MP4 when `MediaRecorder.isTypeSupported('video/mp4')`. Video is capped at 120 seconds. Timer 3 or 10 seconds, grid lines, and simple colour filters (CSS filter only). After capture, show a preview with Save (uploads with `POST /api/files/upload` to the Camera folder, creating it if missing) and Download (object URL with a download attribute). Names are dates like `2026-11-29 14.05.jpg`. Show a red dot indicator in the window title while the camera or microphone is on.

## Notes (client, `apps/NotesApp.jsx`)

Plain text, Markdown (headings, bold, lists, links with http/https only), and checklists. Each note is a file named `*.note.md` in a Notes folder through `/api/files`. Autosave after one second. Render Markdown with text nodes only, never innerHTML from user text. Use the same safe Markdown helper as chat if it helps, but it must escape input first.

## Calculator and Clock (client, `apps/CalculatorApp.jsx`, `apps/ClockApp.jsx`)

Calculator: basic arithmetic, scientific (sin, cos, tan, log, ln, sqrt, power, pi, e), unit conversion (length, weight, temperature), and a history tape. Evaluate expressions with a small hand-written parser, never `eval` or `new Function`. The GitHub-library option from the user's answers: prefer the npm package `mathjs` only if it's in `web/package.json`, otherwise use the parser. Clock: world clock (a fixed list of cities with `Intl`), alarms (stored in localStorage, fire while the OS is open, with a notification), a countdown timer, and a stopwatch with laps.

## VS Studio (client, `apps/VsStudioApp.jsx`)

A single-file code editor (plain textarea with line numbers, no third-party editor) with JavaScript, HTML, CSS, and Python support. Save and open through `/api/files`. Run JavaScript and HTML in a `<iframe sandbox="allow-scripts">` with `srcdoc`, never in the page. Python runs in Pyodide loaded lazily from `https://cdn.jsdelivr.net/pyodide/`, shown as a notice first, and only after the user clicks Run. Output goes to a text pane.

## App store (`store.js`, `/api/store`, and `apps/StoreApp.jsx`)

Data keys: `store.apps` (map of id -> app), `store.reviews` (not used yet, do not add).
App: `{ id, name, developer, category, summary, description, icon (data URL, max 64 KB, png/jpeg/svg-free), screenshots (max 4, data URLs), version, versions: [{ version, createdAt, packageId, changelog }], status: "pending"|"approved"|"rejected"|"removed", privacy: { usesCamera, usesMic, usesFiles, usesNotifications }, createdAt }`.
Package: a single JSON manifest plus code, stored on disk under `dataDir/store/<id>/<version>.json`, max 512 KB.
Submission checks (automatic): reject blocked code patterns (a list in code: `document.cookie`, `localStorage`, `fetch(` to other hosts, `eval(`, `new Function`, `import(`), reject more than 5 permissions, reject names that match an approved app exactly (case-insensitive), and enforce the size limit.
Approval: admins approve or reject. Only approved apps are listed.
Rollback: keep every version, and a user can pick an older one.
Routes: `GET /api/store/apps?category=`, `GET /api/store/apps/:id`, `POST /api/store/apps` (submit, any approved account), `POST /api/store/apps/:id/versions` (new version, goes through checks), `POST /api/store/apps/:id/approve|reject` (admin), `GET /api/store/submissions` (admin), `GET /api/store/apps/:id/package/:version` (approved apps only).
Client: home page with featured and category rows, search, app detail page with privacy list and version picker, install (adds to the user's installed list in localStorage key `mathlabos-installed-v1`), submit form with the manifest format from the developer docs.
Installed third-party apps run only inside a `<iframe sandbox="allow-scripts">` with no same-origin access.

## Developer docs and examples (`web/src/os/docs/`)

Content as JS modules: `web/src/os/docs/content/*.js` exporting strings in Markdown. `apps/DevDocsApp.jsx` renders them with text nodes only. Sections: Getting started, App API reference (the `sj` API inside an app: `storage.get/set/remove`, `files.pick` (user chooses a file), `notify`, `window.close`), Manifest format (name, icon, version, minOS, permissions), Publishing guide (submit, review, update, rollback), and Dev mode and sideloading (developer mode switch in Settings with a risk warning). Also write five example apps as manifests with source in `web/src/os/docs/examples/`: Notes, Counter, Weather widget (a static demo, no network), Calculator, File viewer (uses files.pick). Each example must follow the security rules.

## Forum (`forum.js`, `/api/forum`, and `apps/ForumApp.jsx`)

Data keys: `forum.topics` (map id -> topic `{ id, category, title, author, createdAt, lastPostAt, locked, hidden }`), `forum.posts` (list `{ id, topic, author, text, images (data or uploaded file ids, max 4), createdAt, editedAt, hidden, deleted }`), `forum.reports` (list).
Categories are the store categories. Images only (uploads via `/api/files` or the chat upload route). Links allowed; the client shows the destination before opening an external link. Text is rendered as text, never innerHTML. Moderators are volunteers chosen by admins (`isModerator`): they hide, delete, lock topics, and mute with the chat's mute function. Five reports hide a post until a moderator reviews it. Rate limits: 5 posts per minute.

## User terminal (client, `apps/TerminalApp.jsx`)

PowerShell-style syntax, a fixed command set, and sandboxed file access only. Commands: `ls`, `cd`, `pwd`, `cat`, `echo`, `mkdir`, `rm` (moves to trash), `calc <expression>` (uses the Calculator's parser), `units`. File commands use `/api/files` and only see the user's own folders. No network commands. Time limit 2 seconds per command and a memory cap via a worker-less check (stop long loops by limiting input length and recursion). Output is text only.

## Admin server terminal (`adminTerminal.js`, `/api/admin/terminal`, and `apps/AdminTerminalApp.jsx`)

Admins only, and off until an admin turns it on for the session (`POST /api/admin/terminal/enable` with confirmation text). Allowed commands, a fixed list in code: `status` (uptime, versions, counts), `logs` (last 200 entries of the in-memory error log), `restart` (exits with code 1 so the host's ON_FAILURE policy restarts it), `run <script>` where script must be in a fixed allowlist in code. No shell, no arbitrary arguments, no output stored. Every command is written to the audit log with the time and command name, not its output. Rate-limit 20 commands per minute.

## Admin app (`adminTools.js`, `/api/admin/os/*`, and `apps/AdminOsApp.jsx`)

Admin only. Features:
- Storage per user: `GET /api/admin/os/storage` (bytes per account).
- Delete a user's files: `DELETE /api/admin/os/users/:name/files/:id` requires a reason in the body; logs the reason.
- Set a per-user storage limit: `PUT /api/admin/os/users/:name/limit` `{ bytes, reason }`.
- Open a user's account view (read-only list of their files and notes): `POST /api/admin/os/users/:name/open` `{ reason }`. Creates an access record with the admin, the user, the reason, and the time, and sends the user an in-app notice. Keep access records 90 days.
- Force-close an app for everyone: `POST /api/admin/os/apps/:appId/kill` `{ reason }`; the OS reads the kill list from `GET /api/admin/os/kill-list` and closes that app's windows on load.
- Crash reports: `POST /api/crash` (signed in users; rate-limited) with `{ appId, code, message, stack }`, stored with the account name (as the user chose), kept 7 days, `GET /api/admin/os/crashes` (admin only).
- Access logs: `GET /api/admin/os/access-log` (admin only).
Client: the admin app lists these, requires a reason for each sensitive action, and shows the access log.

## Shell additions (`web/src/os/shell/`)

- `SafeMode.jsx`: export default SafeMode({ onStart }). Safe mode starts with the built-in apps only, no store apps. The OS calls it on load when the URL contains `?safe=1` or after three crashes in a row (read from localStorage key `mathlabos-crashes-v1`).
- `Tour.jsx`: export default Tour({ onDone }). A three-screen welcome tour (launcher, shelf, Files) with Skip. It shows once per account (localStorage key `mathlabos-tour-v1` keyed by username).
- `FeedbackButton.jsx`: export default FeedbackButton({ account }). A shelf button that opens a small form and posts to the existing `POST /api/feedback` endpoint with the text only.
- `CrashScreen.jsx`: export default CrashScreen({ appId, code, onClose, onRetry }). The custom error screen the user chose: says the app stopped, shows the error code (for example `MOS-0x1F`) and a Retry and Close button. Other windows keep running.

## Crash boundary

`web/src/os/shell/CrashBoundary.jsx`: export default class CrashBoundary extends React.Component, which wraps each window's app content. On error it renders CrashScreen for that window only, reports to `POST /api/crash` (no stack in the message field beyond 2000 characters), and increments the crash counter.
