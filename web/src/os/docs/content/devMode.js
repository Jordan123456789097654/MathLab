export default `# Dev Mode & Sideloading

Developer Mode lets you install and test apps directly from local files, without going through the Store review process. Use it only during development.

## Enabling Developer Mode

1. Open **Settings** from the launcher.
2. Navigate to the **Developer** section.
3. Toggle **Developer Mode** on.

> **Risk warning:** Developer Mode lets you install unsigned code that has not been reviewed. Only sideload apps you wrote yourself or that you fully trust. Malicious sideloaded apps can read and modify your stored data, send notifications, and access files you pick — whatever permissions you grant at install time. Turn off Developer Mode when you are done testing.

## Sideloading an App

With Developer Mode on, a **Sideload** button appears in the Store. Click it and select your \`manifest.json\`. The OS reads the manifest and the \`app.js\` from the same directory, runs the automatic checks (blocked patterns, size limit, permission count), and installs the app if they pass.

Sideloaded apps:
- Appear in the launcher with a **DEV** badge.
- Run in the same sandboxed iframe as Store apps.
- Are removed automatically when you turn off Developer Mode, unless you chose *Keep after disabling*.

## Live Reload

While Developer Mode is active, the OS watches your sideloaded app's source file for changes. Save your \`app.js\` and the app window refreshes automatically. Saved storage data is preserved across reloads.

## Automatic Checks

Even in Dev Mode the OS rejects packages that contain:

- \`eval(\` or \`new Function(\`
- \`document.cookie\` or \`localStorage\`
- \`fetch(\` with a non-relative URL
- \`import(\`
- More than 5 permissions

These checks exist to protect you during development, not just Store review.

## Debugging

Open the OS **Console** (Settings → Developer → Console) to see \`console.log\` output from your sideloaded app. Errors thrown inside the iframe are caught by the crash boundary and shown with an error code, but the full stack trace goes to the Console.

## Clearing Sideload Data

To reset the storage your sideloaded app has written, open the app's detail view in the launcher (right-click → App info) and click **Clear data**.

---

When your app is ready, see the **Publishing Guide** to submit it to the Store.
`;
