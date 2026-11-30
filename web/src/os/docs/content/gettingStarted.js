export default `# Getting Started

Welcome to MathLabOS app development. This guide walks you through building your first sandboxed app.

## How Apps Work

Every third-party app runs inside a sandboxed \`<iframe sandbox="allow-scripts">\`. The OS injects the \`sj\` object into the iframe's \`window\` before your code runs. Your app talks to the OS only through that object — there is no direct DOM access to the parent page.

This isolation means:
- Your app cannot read cookies, localStorage, or any OS data.
- The OS can safely run your code alongside its own.
- Crashes in your app do not crash the OS.

## Your First App

An app needs two files:

**manifest.json** — describes your app to the OS and the Store.

\`\`\`json
{
  "name": "Hello World",
  "icon": "👋",
  "version": "1.0.0",
  "minOS": "1.0",
  "permissions": []
}
\`\`\`

**app.js** — your app logic. It runs in the iframe and can use \`window.sj\`.

\`\`\`js
// app.js
const h1 = document.createElement('h1');
h1.textContent = 'Hello, MathLabOS!';
document.body.style.padding = '24px';
document.body.style.fontFamily = 'sans-serif';
document.body.appendChild(h1);
\`\`\`

## Requesting Permissions

Declare every capability you need in the \`permissions\` array. If you call an API you did not declare, it throws. Available permissions: \`storage\`, \`files-pick\`, \`notifications\`.

\`\`\`json
{
  "name": "My App",
  "icon": "📝",
  "version": "1.0.0",
  "minOS": "1.0",
  "permissions": ["storage", "notifications"]
}
\`\`\`

## Security Rules

- Never use \`innerHTML\` or \`document.write\` with user-supplied text. Use \`textContent\` or DOM methods.
- Do not use \`eval\`, \`new Function\`, or \`setTimeout\` / \`setInterval\` with a string argument.
- Only link to \`http://\` or \`https://\` URLs.
- Do not make network requests to external hosts.

## Example Apps

The \`docs/examples/\` directory contains five complete example apps:
- **notes** — plain-text note editor with persistent storage.
- **counter** — increment/decrement counter that saves state.
- **weather** — static weather display (no network required).
- **calculator** — arithmetic without \`eval\`.
- **fileViewer** — opens a user-chosen file and shows its contents.

Each example follows all security rules and is a good starting point.

---

Next: read the **App API Reference** to learn every method on the \`sj\` object.
`;
