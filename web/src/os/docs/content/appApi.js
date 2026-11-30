export default `# App API Reference

Inside your sandboxed app, the OS injects a single global object called \`sj\`. It is the only bridge between your app and the operating system.

## sj.storage

Persistent key-value store scoped to your app. Data survives page reloads. Requires the \`storage\` permission.

\`\`\`js
const value = await sj.storage.get(key);
await sj.storage.set(key, value);
await sj.storage.remove(key);
\`\`\`

### sj.storage.get(key)

Returns a **Promise** that resolves to the stored value, or \`undefined\` if the key does not exist.

- \`key\` — string, max 256 characters.

### sj.storage.set(key, value)

Returns a **Promise** that resolves when the value has been saved.

- \`key\` — string, max 256 characters.
- \`value\` — any JSON-serialisable value.

### sj.storage.remove(key)

Returns a **Promise** that resolves when the key has been deleted. Does nothing if the key does not exist.

## sj.files.pick()

Opens the OS file picker so the user can choose a file from their Files library. Returns a **Promise** that resolves to a read-only file object, or \`null\` if the user cancelled. Requires the \`files-pick\` permission.

\`\`\`js
const file = await sj.files.pick();
if (file) {
  console.log(file.name);   // "report.txt"
  console.log(file.mime);   // "text/plain"
  console.log(file.size);   // bytes
  const text = await file.text();     // Promise<string>
  const buffer = await file.arrayBuffer(); // Promise<ArrayBuffer>
}
\`\`\`

The returned object exposes:
- \`name\` — string, the filename.
- \`mime\` — string, the MIME type.
- \`size\` — number, size in bytes.
- \`text()\` — Promise that resolves to the file contents as a string.
- \`arrayBuffer()\` — Promise that resolves to an ArrayBuffer.

Your app receives a **read-only copy**. It cannot modify or delete the original file.

## sj.notify(title, body)

Sends an OS notification. Requires the \`notifications\` permission.

\`\`\`js
sj.notify('Reminder', 'Your timer has finished.');
\`\`\`

- \`title\` — string, max 64 characters.
- \`body\` — string, max 256 characters.

Notifications appear in the OS notification centre. If the user has dismissed all notifications they are stored and shown on the next bell-icon click.

## sj.window.close()

Asks the OS to close the current app window. The OS may prompt the user to confirm if your app has unsaved changes — to suppress the prompt, call this after the user has already saved.

\`\`\`js
document.getElementById('close-btn').addEventListener('click', () => {
  sj.window.close();
});
\`\`\`

---

## Full Example

\`\`\`js
// Save and restore user preferences
async function init() {
  const theme = await sj.storage.get('theme') ?? 'light';
  document.body.dataset.theme = theme;
}

async function saveTheme(value) {
  await sj.storage.set('theme', value);
  sj.notify('Settings', 'Theme saved.');
}

init();
\`\`\`
`;
