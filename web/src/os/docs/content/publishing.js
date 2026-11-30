export default `# Publishing Guide

This page explains how to submit an app, what happens during review, how to publish updates, and how to roll back a release.

## Before You Submit

1. Test your app in **Dev Mode** (see *Dev Mode & Sideloading*) so you can catch issues before review.
2. Make sure your \`manifest.json\` is complete and valid.
3. Confirm your package is under **512 KB** uncompressed.
4. Run through the security checklist:
   - No \`eval\` or \`new Function\`.
   - No \`document.cookie\`, \`localStorage\`, or \`sessionStorage\`.
   - No \`fetch\` to external hosts.
   - No dynamic \`import()\`.
   - All user text inserted with \`textContent\`, never \`innerHTML\`.

## Submitting for the First Time

Send a \`POST\` request to \`/api/store/apps\` with a JSON body:

\`\`\`json
{
  "manifest": { ... },
  "code": "... your app.js source ...",
  "icon": "data:image/png;base64,...",
  "screenshots": [],
  "description": "A short description."
}
\`\`\`

- **icon** — a data URL (PNG, JPEG, or SVG), max 64 KB.
- **screenshots** — up to 4 data URLs.
- **code** — the full source of \`app.js\` as a string.

A successful submission returns \`{ "id": "app_abc123", "status": "pending" }\`.

## Review Process

An admin reviews your submission. While it is pending:
- It is not listed in the Store.
- You can submit a new version, which replaces the pending one.

If **approved**, the app appears in the Store immediately.
If **rejected**, you receive a reason and can fix and resubmit.

## Publishing an Update

Send a \`POST\` to \`/api/store/apps/:id/versions\` with the same body shape. The new version goes through the same automatic checks and admin review. The previous approved version remains live until the new one is approved.

\`\`\`json
{
  "manifest": { "version": "1.1.0", ... },
  "code": "... updated source ...",
  "changelog": "Fixed a bug where the counter reset unexpectedly."
}
\`\`\`

## Rollback

If a published update causes issues, any user can install an older version from the app's detail page in the Store. As the developer you can also mark a version as the current one by contacting an admin, or by publishing a new version that reverts the changes.

## Removing an App

Contact an admin to have your app set to \`"removed"\` status. It will no longer appear in search results or be installable, but users who have it installed can keep using their local copy.

---

## Privacy Declarations

The manifest \`permissions\` array automatically populates the Store privacy list. Be honest — if your app uses a capability but you did not declare it, the OS will throw at runtime.

| Permission | Privacy label |
| \`storage\` | Stores data on this device |
| \`files-pick\` | Can read user-chosen files |
| \`notifications\` | Can send notifications |
`;
