# MathLabOS

MathLabOS is a browser desktop with a window manager, app launcher, community chat, files, and other apps. The Node server serves the built React client and provides the API and realtime connections.

## Local setup

Install Node.js 20 or newer, then run the following from the project root.

```sh
npm ci
npm --prefix web ci
npm run build
npm test
```

The server requires `DATABASE_URL`. For a local file-backed development instance, set it before starting the server.

```powershell
$env:DATABASE_URL = 'file:./data/dev.json'
npm start
```

Open [http://127.0.0.1:8091](http://127.0.0.1:8091). After editing the React client, run `npm run build` again to refresh the files served from `public`.

For PostgreSQL, set `DATABASE_URL` to the connection URL supplied by your database host. Set `DATABASE_SSL=true` when required by the host. Certificate verification is enabled by default. If your host uses a private certificate authority, configure Node's trust store with `NODE_EXTRA_CA_CERTS` pointing to its CA certificate. An explicit `DATABASE_SSL_REJECT_UNAUTHORIZED=false` disables verification and should be reserved for trusted development environments.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL URL or `file:` path for local development. |
| `PUBLIC_ORIGIN` | Public HTTPS origin. Optional on Railway or Render when their public-domain variable is available. Production always uses Secure cookies. |
| `NODE_ENV` | Set to `production` for hosted deployments. |
| `PORT`, `HOST` | Listen port and address, defaulting to `8091` and `127.0.0.1`. |
| `DATA_DIR` | Persistent directory for uploaded files and legacy data. Mount a durable volume in production. |
| `ADMIN_USERNAMES` | Comma-separated usernames granted administrative access. Configure explicitly for deployment. |
| `TRUST_PROXY` | Set to `true` only behind a trusted reverse proxy. A public origin also enables proxy header handling. |

Keep credentials in your host's secret manager or environment variables. Never commit database exports or `.env` files. Configure HTTPS and restrict direct access to the application behind the trusted proxy.

## Health checks

`GET /health/live` reports that the HTTP process is responding. `GET /health/ready` checks storage connectivity and pending saves. It returns HTTP 503 if the storage check fails. Configure the hosting readiness check to use `/health/ready`.

## Backup and recovery

Keep independent, access-controlled PostgreSQL backups and backups of `DATA_DIR`. In-app snapshots contain private account data and should be protected as secrets. File-backed development instances can be backed up by copying the database file while the server is stopped.

To recover, stop the application, preserve the current database and files, then restore the chosen database backup and matching file volume. Start a single application instance and check `/health/ready`, sign-in, chat history, and file access. Test restores against an isolated database before replacing production data.

The legacy `DATA_DIR/db.json` import runs only when the target store is empty. The server renames the legacy file to `db.json.migrated` after a successful save. Retain a separate backup until the imported data has been verified.

Use `tools/set-password.mjs` only with the application stopped because the tool loads and saves the entire store. Its password argument may be visible in shell history and process listings, so run it in a trusted environment and protect those records.

## Checks

`npm test` runs the Node test suite. `npm run build` builds the React client. GitHub Actions runs both on supported Node versions for pushes and pull requests.
