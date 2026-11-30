export default `# Manifest Format

Every app package contains a \`manifest.json\` at its root. The Store reads it to display your app and the OS reads it at install time to decide which permissions to grant.

## Fields

### name

**Required.** The display name of your app. Shown in the launcher, the shelf, and the Store.

- Type: string
- Max length: 64 characters
- Must not exactly match the name of an already-approved app (case-insensitive).

### icon

**Required.** A small visual identifier shown in the launcher and shelf. Use a single emoji or a small inline SVG path string.

- Type: string
- Emoji example: \`"🧮"\`
- SVG path example: \`"M4 4h16v16H4z"\` (a path \`d\` attribute drawn on a 24×24 canvas)
- Max length: 256 characters

### version

**Required.** A semantic version string.

- Type: string
- Format: \`MAJOR.MINOR.PATCH\` (e.g. \`"1.0.0"\`, \`"2.3.1"\`)
- Each part must be a non-negative integer.

### minOS

**Required.** The minimum MathLabOS version your app requires.

- Type: string
- Format: \`MAJOR.MINOR\` (e.g. \`"1.0"\`, \`"1.2"\`)

### permissions

**Required.** An array of capability identifiers. Only declare what you use. Each permission shows in the Store privacy list and is confirmed with the user at install time.

- Type: array of strings
- Allowed values: \`"storage"\`, \`"files-pick"\`, \`"notifications"\`
- Max 5 permissions total (packages with more are auto-rejected)

### description

*Optional.* A short description shown on your Store page.

- Type: string
- Max length: 512 characters

### developer

*Optional.* Your display name or organisation.

- Type: string
- Max length: 64 characters

### category

*Optional.* Used to group your app in the Store.

- Type: string
- Suggested values: \`"productivity"\`, \`"utilities"\`, \`"education"\`, \`"games"\`, \`"creativity"\`

## Complete Example

\`\`\`json
{
  "name": "Quick Notes",
  "icon": "📝",
  "version": "1.2.0",
  "minOS": "1.0",
  "permissions": ["storage", "notifications"],
  "description": "Jot down quick notes with autosave.",
  "developer": "Example Dev",
  "category": "productivity"
}
\`\`\`

## Validation Errors

The Store runs automatic checks before every submission. Common rejections:

- \`icon\` contains a URL or remote reference — use inline SVG paths or emoji only.
- \`permissions\` contains an unknown value.
- \`name\` matches an existing approved app.
- \`version\` is lower than or equal to the current published version (use \`POST /api/store/apps/:id/versions\` to publish a new version).
- Package exceeds 512 KB.
- Source code contains a blocked pattern (\`eval(\`, \`new Function\`, \`document.cookie\`, \`localStorage\`, \`fetch(\` to external hosts, \`import(\`).
`;
