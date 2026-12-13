# Browser Extensions

MathLab extensions let you run JavaScript or inject CSS into the pages you browse through the proxy. Install community extensions or publish your own.

---

## Installing

Open MathLab, go to **Settings › Extensions**, and browse the list. Each extension shows its name, author, the sites it matches, and the permissions it requests. Click Install to add it to your account.

Installed extensions are stored server-side and follow your account across devices.

---

## Permissions

Extensions declare the permissions they need. Users see the permission list before installing.

| Permission | What it allows |
|---|---|
| `run-script` | Run JavaScript on matching pages |
| `inject-css` | Inject a CSS stylesheet into matching pages |
| `storage` | Save and read the extension's own data in your account (server-side) |

---

## Site matching

A `matches` entry is a bare domain such as `youtube.com`. Use `*` to match every site. Extensions do not run on `mathlab://` internal pages.

---

## Extension schema

```json
{
  "name": "My Extension",
  "description": "What it does (optional, max 300 characters)",
  "version": "1.0",
  "changelog": "What changed in this version (optional)",
  "matches": ["youtube.com", "reddit.com"],
  "permissions": ["run-script", "inject-css"],
  "js": "/* JavaScript code */",
  "css": "/* CSS code */"
}
```

### Validation rules

| Field | Constraint |
|---|---|
| `name` | 1–60 characters |
| `description` | Up to 300 characters |
| `version` | Numeric: `1.0` or `1.2.3` |
| `matches` | 1–20 entries; each is a bare domain or `*` |
| `permissions` | Subset of `["run-script", "inject-css", "storage"]` |
| Total JS + CSS | Up to 100 KB |

- If `js` is present, `run-script` must be in `permissions`.
- If `css` is present, `inject-css` must be in `permissions`.
- At least one of `js` or `css` must be non-empty.

---

## JavaScript environment

Scripts run after the page finishes loading, inside the page's own JavaScript context. You can:

- Read and modify `document`
- Call `fetch()` (requests go through the proxy)
- Use most browser APIs

You cannot communicate directly with the MathLab server from an extension script.

---

## Publishing

Go to **Settings › Extensions › Publish**. Paste your extension JSON or use a starter template. All signed-in users can then browse and install it.

You can update or delete your own extensions at any time from the same page.

Administrators may remove extensions that break the [Acceptable Use Policy](https://your-domain/acceptable-use.html).

---

## API endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/extensions` | List all published extensions |
| `POST` | `/api/extensions` | Publish a new extension |
| `GET` | `/api/extensions/:id` | Get a single extension |
| `PUT` | `/api/extensions/:id` | Update an extension (author or admin only) |
| `DELETE` | `/api/extensions/:id` | Delete an extension (author or admin only) |
| `POST` | `/api/extensions/:id/report` | Report an extension |

See the [API Reference](../api/index.md) for details.
