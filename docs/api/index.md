# API Reference

The MathLab server exposes a JSON HTTP API used by the app. All endpoints are under `/api/`. Errors are returned as `{ "error": "message" }` with an HTTP status code.

## Authentication

Most endpoints require a session cookie (`sj_session`). The cookie is set automatically by the sign-in and sign-up endpoints. Anonymous requests to protected endpoints return `401`.

Sessions last up to 30 days (or until the browser closes if `remember` is `false`).

---

## Auth

### `POST /api/auth/signup`

Create an account.

**Body:** `{ username, password, inviteCode? }`

- `username`: 3–20 characters, letters, numbers and underscores.
- `password`: 8–128 characters.
- `inviteCode`: required when sign-ups are invite-only.

**Returns:** account object + sets `sj_session` cookie.

---

### `POST /api/auth/login`

Sign in.

**Body:** `{ username, password, remember? }`

- `remember: false` creates a session-only cookie.

**Returns:** `{ email, username, isAdmin, status, mustChangePassword }` + sets cookies.  
**Rate limit:** 30 attempts per 15 minutes per IP; 10 per 15 minutes per username.

---

### `POST /api/auth/logout`

End the current session and clear the session cookie.

---

### `POST /api/auth/password`

Change password.

**Body:** `{ current, next }`

- `next`: 8–128 characters.

Revokes all other sessions on success.

---

## Account

### `GET /api/me`

Return the signed-in account.

**Response:** `{ username, email, isAdmin, status, mustChangePassword, notices }`

Also available as `GET /api/me/profile` and `GET /users/me`.

---

### `DELETE /api/account`

Permanently delete the signed-in account. Removes account record, all sessions, history, bookmarks, settings, and published extensions. Irreversible.

---

### `GET /api/sessions`

List active sessions for the signed-in account.

**Response:** `{ sessions: [{ id, current, device, createdAt, lastSeen }] }`

---

### `POST /api/sessions/revoke-others`

End all sessions except the current one.

---

### `DELETE /api/sessions/:id`

End a specific session by its 16-character hex ID.

---

### `GET /api/state`  `PUT /api/state`

Read or write the account's saved application state.

**PUT body:** `{ state: { ... } }` — any JSON object.

---

### `GET /api/appdata/:appId`  `PUT /api/appdata/:appId`

Read or write per-app data. `appId` is an 8–64 character hex string.

**PUT body:** `{ data: { ... } }` — limit: 200 KB.

---

### `GET /api/browser/state`  `PUT /api/browser/state`

Read or write the account's browser state (proxy cookies and proxied-site local storage).

**PUT body:** `{ cookies?, appNetCookies?, storage? }` — total limit: 4 MB.

---

## Extensions

### `GET /api/extensions`

List all published extensions, sorted newest first. Requires a session.

---

### `POST /api/extensions`

Publish a new extension. See [Extensions](../extensions/index.md) for the full schema.

---

### `GET /api/extensions/:id`  `PUT /api/extensions/:id`  `DELETE /api/extensions/:id`

Read, update, or delete an extension by its 12-character hex ID. Only the author (or an admin) can update or delete.

---

### `POST /api/extensions/:id/report`

Report an extension.

**Body:** `{ reason }` — up to 500 characters.

---

## Config

### `GET /api/config`

Public configuration. No session required.

**Response:** `{ announcement, maintenance, maintenanceUntil }`

---

## Contact

### `POST /api/contact`

Open a support thread.

**Body:** `{ username, message, subject? }`

- `username`: required if not signed in; must match an existing account.
- `message`: 10–2000 characters.
- `subject`: up to 120 characters.

**Rate limit:** 10 per hour per IP.

---

### `GET /api/contact`

List all support threads for the signed-in account.

---

### `POST /api/contact/:threadId/reply`

Add a reply to a support thread (account owner only).

**Body:** `{ text }` — 1–2000 characters.

---

## Feedback

### `POST /api/feedback`

Submit feedback. Requires a session.

**Body:** `{ message }` — 3–1000 characters.

---

## Site icons

### `GET /api/favicon?host=example.com`

Fetch a site's favicon, proxied by the server. No session required. Returns the image directly.  
**Rate limit:** 300 per minute per IP. Cached 24 hours.

---

## OS endpoints

### `GET /api/os/killed`

List apps that an administrator has force-closed. Requires a session.

**Response:** `{ killed: [{ appId, reason }] }`

---

## Chat API

See [Chat API](chat.md) for the full `/api/v2/chat` contract.
