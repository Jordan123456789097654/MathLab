// DeveloperSection — developer mode toggle and sideload manager.
// Stored: developerMode in mathlabos-shell-v1
//         sideloaded apps in mathlabos-sideload-v1 as { [id]: { id, name, version, code, permissions, sideloadedAt } }
// NOTE: Launching sideloaded apps is handled by AppRunner. This component only manages storage.

import { useState, useRef } from "react";
import "./developer.css";

const SIDELOAD_KEY = "mathlabos-sideload-v1";
const SHELL_KEY    = "mathlabos-shell-v1";
const MAX_BYTES    = 300 * 1024; // 300 KB total sideload store

// ── storage helpers ──────────────────────────────────────────────────
function readShell() {
	try { return JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}"); } catch { return {}; }
}
function writeShell(patch) {
	const obj = readShell();
	Object.assign(obj, patch);
	try { localStorage.setItem(SHELL_KEY, JSON.stringify(obj)); } catch {}
}
function readSideloaded() {
	try { return JSON.parse(localStorage.getItem(SIDELOAD_KEY) ?? "{}"); } catch { return {}; }
}
function writeSideloaded(map) {
	try { localStorage.setItem(SIDELOAD_KEY, JSON.stringify(map)); } catch {}
}

// ── local copies of shared components (use the same class names as settingsApp.css) ─
function SRow({ label, description, control }) {
	return (
		<div className="os-srow">
			<div className="os-srow-text">
				<span className="os-srow-label">{label}</span>
				{description && <span className="os-srow-desc">{description}</span>}
			</div>
			{control != null && <div className="os-srow-control">{control}</div>}
		</div>
	);
}

function SCard({ title, children }) {
	return (
		<div className="os-scard">
			{title && <h3 className="os-scard-title">{title}</h3>}
			<div className="os-scard-body">{children}</div>
		</div>
	);
}

function SToggle({ id, checked, onChange }) {
	return (
		<label className="os-stoggle" htmlFor={id}>
			<input
				id={id}
				type="checkbox"
				className="os-stoggle-input"
				checked={checked}
				onChange={e => onChange(e.target.checked)}
			/>
			<span className="os-stoggle-track" aria-hidden="true" />
		</label>
	);
}

// ── main component ───────────────────────────────────────────────────
export default function DeveloperSection() {
	const [devMode, setDevMode] = useState(() => !!readShell().developerMode);
	const [apps, setApps]       = useState(() => readSideloaded());
	const [error, setError]     = useState(null);
	const [success, setSuccess] = useState(null);
	const fileRef = useRef(null);

	function handleDevMode(val) {
		setDevMode(val);
		writeShell({ developerMode: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { developerMode: val } }));
	}

	function handleFileChange(e) {
		const file = e.target.files?.[0];
		if (fileRef.current) fileRef.current.value = "";
		if (!file) return;
		setError(null);
		setSuccess(null);

		if (!file.name.endsWith(".json")) {
			setError("File must be a .json package.");
			return;
		}

		const reader = new FileReader();
		reader.onload = () => {
			const text = typeof reader.result === "string" ? reader.result : "";
			if (text.length > MAX_BYTES) {
				setError(`Package exceeds 300 KB limit (${Math.round(text.length / 1024)} KB).`);
				return;
			}
			let pkg;
			try { pkg = JSON.parse(text); } catch {
				setError("Invalid JSON — could not parse file.");
				return;
			}
			if (
				!pkg || typeof pkg !== "object" ||
				!pkg.manifest || typeof pkg.manifest.name !== "string" ||
				typeof pkg.code !== "string"
			) {
				setError("Package must have manifest.name (string) and code (string) fields.");
				return;
			}
			const id = typeof crypto.randomUUID === "function"
				? crypto.randomUUID()
				: `app-${Date.now()}`;
			const entry = {
				id,
				name: String(pkg.manifest.name),
				version: pkg.manifest.version != null ? String(pkg.manifest.version) : "1.0",
				code: pkg.code,
				permissions: Array.isArray(pkg.manifest.permissions) ? pkg.manifest.permissions : [],
				sideloadedAt: Date.now(),
			};
			const current = readSideloaded();
			const proposed = { ...current, [id]: entry };
			if (JSON.stringify(proposed).length > MAX_BYTES) {
				setError("Total sideloaded storage would exceed 300 KB. Remove an app first.");
				return;
			}
			writeSideloaded(proposed);
			setApps({ ...proposed });
			setSuccess(`"${entry.name}" loaded. It will appear in the launcher once the app runner supports sideloaded apps.`);
		};
		reader.onerror = () => setError("Could not read file.");
		reader.readAsText(file);
	}

	function removeApp(id) {
		const next = { ...readSideloaded() };
		delete next[id];
		writeSideloaded(next);
		setApps({ ...next });
		setSuccess(null);
		setError(null);
	}

	const appList = Object.values(apps);

	return (
		<>
			<SCard title="Developer">
				<SRow
					label="Developer mode"
					description="Enable advanced features for app development. Allows loading app packages from files."
					control={<SToggle id="dev-mode" checked={devMode} onChange={handleDevMode} />}
				/>
				<SRow
					label="Developer tools"
					description="Coming soon"
				/>
			</SCard>

			{devMode && (
				<SCard title="Sideload apps">
					<div className="os-dev-warning" role="alert">
						Warning: developer mode can run code you did not check. Only sideload apps you trust.
					</div>
					<SRow
						label="Sideload an app"
						description="Load a .json package — { manifest: { name, version, permissions }, code }"
						control={
							<button className="os-sbtn" onClick={() => fileRef.current?.click()}>
								Load .json
							</button>
						}
					/>
					<input
						ref={fileRef}
						type="file"
						accept=".json"
						style={{ display: "none" }}
						onChange={handleFileChange}
						aria-hidden="true"
					/>
					{error   && <div className="os-dev-msg os-dev-msg--error">{error}</div>}
					{success && <div className="os-dev-msg os-dev-msg--ok">{success}</div>}
					{appList.length > 0 ? (
						<>
							<div className="os-dev-applist">
								{appList.map(app => (
									<div key={app.id} className="os-dev-approw">
										<div className="os-dev-appinfo">
											<span className="os-dev-appname">{app.name}</span>
											<span className="os-dev-appver">v{app.version}</span>
										</div>
										<button
											className="os-sbtn os-sbtn--danger"
											onClick={() => removeApp(app.id)}
										>
											Remove
										</button>
									</div>
								))}
							</div>
							<div className="os-dev-sideload-note">
								Sideloaded apps appear in the launcher once the app runner supports them.
							</div>
						</>
					) : (
						<SRow
							label="No sideloaded apps"
							description="Load a .json package above to add an app."
						/>
					)}
				</SCard>
			)}
		</>
	);
}
