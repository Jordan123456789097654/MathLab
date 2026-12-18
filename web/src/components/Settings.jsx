import { useEffect, useState } from "react";
import { BookmarkManager } from "./Bookmarks.jsx";
import { CHANGELOG } from "../changelog.js";
import ContactThreads from "./ContactThreads.jsx";
import ShortcutEditor from "./ShortcutEditor.jsx";
import { ACCENTS, DNS_PROVIDERS, SEARCH_ENGINES, defaultState, mergeState, saveState } from "../lib/state.js";
import { setCustomBlockDomains } from "../lib/adblock.js";

function Toggle({ value, onChange }) {
	return (
		<button type="button" role="switch" aria-checked={value} className={"toggle" + (value ? " on" : "")} onClick={() => onChange(!value)} />
	);
}

function Row({ label, hint, children }) {
	return (
		<div className="setting">
			<div>
				<div className="label">{label}</div>
				{hint && <div className="hint">{hint}</div>}
			</div>
			{children}
		</div>
	);
}

// Settings page. Every change is saved straight away, like the classic version.
export default function Settings({ state, account, isAdmin, onChange, onReplaceState, onResetTabs, onSignIn, onSignOut, onDeleteAccount, onOpenAdmin }) {
	const s = state.settings;
	const set = (key, value) => onChange((draft) => (draft.settings[key] = value));
	const [adminNote, setAdminNote] = useState("");
	const [confirmAction, setConfirmAction] = useState(null); // "history" | "alldata" | "account" | null
	const [exportingAccount, setExportingAccount] = useState(false);
	const [rulesText, setRulesText] = useState(() => (s.customBlockDomains || []).join("\n"));

	useEffect(() => {
		setRulesText((s.customBlockDomains || []).join("\n"));
	}, [s.customBlockDomains]);

	function applyCustomRules(rawText) {
		const lines = rawText.split(/\r?\n/);
		const active = setCustomBlockDomains(lines);
		set("customBlockDomains", active);
		setRulesText(active.join("\n"));
		return active;
	}

	function importFilterList(event) {
		const file = event.target.files[0];
		event.target.value = "";
		if (!file) return;
		file.text().then((text) => {
			const combined = [...(s.customBlockDomains || []), ...text.split(/\r?\n/)];
			const active = setCustomBlockDomains(combined);
			set("customBlockDomains", active);
			setRulesText(active.join("\n"));
			setAdminNote(`Imported filter list (${active.length} custom domain${active.length === 1 ? "" : "s"}).`);
		});
	}

	async function exportAccountData() {
		setExportingAccount(true);
		try {
			const res = await fetch("/api/account/export", { credentials: "same-origin" });
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || `Export failed (${res.status})`);
			}
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = `mathlab-account-export-${new Date().toISOString().slice(0, 10)}.json`;
			document.body.appendChild(link);
			link.click();
			link.remove();
			setAdminNote("Full account export downloaded.");
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		} catch (err) {
			setAdminNote("Account export failed: " + err.message);
		} finally {
			setExportingAccount(false);
		}
	}

	function exportData() {
		const blob = new Blob([JSON.stringify({ format: "mathlab-export", version: 1, exportedAt: new Date().toISOString(), state }, null, 2)], {
			type: "application/json",
		});
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = `mathlab-export-${new Date().toISOString().slice(0, 10)}.json`;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setAdminNote("Export downloaded.");
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function importData(event) {
		const file = event.target.files[0];
		event.target.value = "";
		if (!file) return;
		file.text().then((text) => {
			try {
				const data = JSON.parse(text);
				if (!["mathlab-export", "scramjet-export"].includes(data.format) || !data.state) throw new Error("This is not a MathLab export file.");
				onReplaceState(mergeState(data.state));
				setAdminNote("Imported.");
			} catch (err) {
				setAdminNote("Import failed: " + err.message);
			}
		});
	}

	return (
		<div className="internal-body">
			<section className="internal-section">
				<h2>You and MathLab</h2>
				<Row label={account ? "Signed in" : "Not signed in"} hint={account || "Sign in to save your history, bookmarks and settings to your account."}>
					{account ? (
						<div className="row-actions">
							{isAdmin && (
								<button className="button" onClick={onOpenAdmin}>
									Admin panel
								</button>
							)}
							<button className="button" onClick={onSignOut}>
								Sign out
							</button>
						</div>
					) : (
						<button className="button" onClick={onSignIn}>
							Sign in
						</button>
					)}
				</Row>
			</section>

			<section className="internal-section">
				<h2>On startup</h2>
				<Row label="On startup" hint="What to show when MathLab opens.">
					<select value={s.onStartup} onChange={(e) => set("onStartup", e.target.value)}>
						<option value="session">Continue where you left off</option>
						<option value="newtab">Open the New Tab page</option>
					</select>
				</Row>
			</section>

			<section className="internal-section">
				<h2>Search and home</h2>
				<Row label="Search engine" hint="Used when you type words instead of a URL.">
					<select value={s.searchEngine} onChange={(e) => set("searchEngine", e.target.value)}>
						{Object.entries(SEARCH_ENGINES).map(([key, info]) => (
							<option key={key} value={key}>
								{info.name}
							</option>
						))}
					</select>
				</Row>
				<Row label="Homepage" hint="Opened by the Home button.">
					<input type="text" placeholder="Leave empty to use the New Tab page" value={s.homepage} onChange={(e) => set("homepage", e.target.value)} onBlur={(e) => set("homepage", e.target.value.trim())} />
				</Row>
				<Row label="Show home button">
					<Toggle value={s.showHomeButton} onChange={(v) => set("showHomeButton", v)} />
				</Row>
			</section>

			<section className="internal-section">
				<h2>Appearance and behavior</h2>
				<Row label="Show bookmarks bar">
					<Toggle value={s.showBookmarksBar} onChange={(v) => set("showBookmarksBar", v)} />
				</Row>
				<Row label="Theme" hint="Light, dark, or match your system.">
					<select value={s.theme ?? "system"} onChange={(e) => set("theme", e.target.value)}>
						<option value="system">Match system</option>
						<option value="light">Light</option>
						<option value="dark">Dark</option>
					</select>
				</Row>
				<Row label="Accent color" hint="Colors buttons and highlights.">
					<select
						value={s.accent}
						onChange={(e) => {
							set("accent", e.target.value);
							const c = ACCENTS[e.target.value] ?? ACCENTS.blue;
							document.documentElement.style.setProperty("--accent", c.accent);
							document.documentElement.style.setProperty("--primary", c.primary);
						}}
					>
						{Object.entries(ACCENTS).map(([key, c]) => (
							<option key={key} value={key}>
								{c.name}
							</option>
						))}
					</select>
				</Row>
				<Row label="Save browsing history" hint="Turn off to stop recording new visits. Existing history is kept.">
					<Toggle value={s.saveHistory} onChange={(v) => set("saveHistory", v)} />
				</Row>
				<Row label="Remember open tabs" hint="Restore your tabs the next time you open MathLab.">
					<Toggle value={s.rememberTabs} onChange={(v) => set("rememberTabs", v)} />
				</Row>
				<Row label="Search suggestions" hint="Show matches from history and bookmarks as you type.">
					<Toggle value={s.searchSuggestions} onChange={(v) => set("searchSuggestions", v)} />
				</Row>
			</section>

			<section className="internal-section">
				<h2>Privacy and data</h2>
				<Row label="Ad & tracker blocker" hint="Block known ad networks and tracking domains before they load.">
					<Toggle value={s.adBlock !== false} onChange={(v) => set("adBlock", v)} />
				</Row>
				<Row label="DNS-over-HTTPS (DoH) resolver" hint="Encrypted DNS resolver used for proxy lookups.">
					<select value={s.dnsProvider ?? "cloudflare"} onChange={(e) => set("dnsProvider", e.target.value)}>
						{Object.entries(DNS_PROVIDERS).map(([key, info]) => (
							<option key={key} value={key}>
								{info.name}
							</option>
						))}
					</select>
				</Row>
				<div className="setting setting-column">
					<div className="setting-head">
						<div>
							<div className="label">Custom AdBlock rules</div>
							<div className="hint">One domain per line (supports hosts or ||domain^ syntax). {(s.customBlockDomains || []).length} active.</div>
						</div>
						<label className="button file-button">
							Import .txt filter list
							<input type="file" accept=".txt,text/plain" onChange={importFilterList} hidden />
						</label>
					</div>
					<textarea
						className="adblock-rules-input"
						rows={4}
						placeholder={"ads.example.com\n||tracker.example.org^"}
						value={rulesText}
						onChange={(e) => setRulesText(e.target.value)}
						onBlur={(e) => {
							const active = applyCustomRules(e.target.value);
							setAdminNote(`Saved ${active.length} custom AdBlock rule${active.length === 1 ? "" : "s"}.`);
						}}
					/>
				</div>
				<Row label="Full account export" hint="Download all data associated with your signed-in account from the server.">
					<button type="button" className="button" disabled={exportingAccount} onClick={exportAccountData}>
						{exportingAccount ? "Exporting…" : "Download full account export (.json)"}
					</button>
				</Row>
				<Row label="Browsing history" hint={`${state.history.length} saved visits.`}>
					{confirmAction === "history" ? (
						<div className="row-actions">
							<button
								type="button"
								className="button danger"
								onClick={() => {
									onChange((draft) => (draft.history = []));
									setConfirmAction(null);
									setAdminNote("Browsing history cleared.");
								}}
							>
								Confirm clear
							</button>
							<button type="button" className="button" onClick={() => setConfirmAction(null)}>Cancel</button>
						</div>
					) : (
						<button type="button" className="button danger" onClick={() => setConfirmAction("history")}>
							Clear history
						</button>
					)}
				</Row>
				<Row label="Export data" hint="Download your bookmarks, history, settings and zoom levels as a file.">
					<button type="button" className="button" onClick={exportData}>
						Export
					</button>
				</Row>
				<Row label="Import data" hint="Replace this browser's data with an exported file.">
					<label className="button file-button">
						Import
						<input type="file" accept="application/json,.json" onChange={importData} hidden />
					</label>
				</Row>
				<Row label="Delete all data" hint="Removes history, bookmarks, open tabs and settings from this browser.">
					{confirmAction === "alldata" ? (
						<div className="row-actions">
							<button
								type="button"
								className="button danger"
								onClick={() => {
									onReplaceState(defaultState());
									onResetTabs?.();
									setConfirmAction(null);
									setAdminNote("All browser data deleted.");
								}}
							>
								Confirm delete
							</button>
							<button type="button" className="button" onClick={() => setConfirmAction(null)}>Cancel</button>
						</div>
					) : (
						<button type="button" className="button danger" onClick={() => setConfirmAction("alldata")}>
							Delete
						</button>
					)}
				</Row>
				{account && (
					<Row label="Delete account" hint="Removes your account and everything saved for it on the server.">
						{confirmAction === "account" ? (
							<div className="row-actions">
								<button
									type="button"
									className="button danger"
									onClick={() => {
										setConfirmAction(null);
										onDeleteAccount?.(true);
									}}
								>
									Confirm delete account
								</button>
								<button type="button" className="button" onClick={() => setConfirmAction(null)}>Cancel</button>
							</div>
						) : (
							<button type="button" className="button danger" onClick={() => setConfirmAction("account")}>
								Delete account
							</button>
						)}
					</Row>
				)}
				{adminNote && <p className="muted" role="status">{adminNote}</p>}
			</section>

			<section className="internal-section">
				<h2>Bookmarks</h2>
				<BookmarkManager state={state} onChange={onChange} setStatus={setAdminNote} />
			</section>

			<section className="internal-section">
				<h2>Keyboard shortcuts</h2>
				<ShortcutEditor shortcuts={state.settings.shortcuts} onChange={onChange} />
			</section>

			<section className="internal-section">
				<h2>Contact us</h2>
				<ContactThreads />
			</section>

			<section className="internal-section about">
				<h2>About</h2>
				<div className="about-hero">
					<div className="about-logo">
						<svg xmlns="http://www.w3.org/2000/svg" width="284" height="64" viewBox="0 0 284 64" aria-label="MathLab">
							<text x="142" y="48" textAnchor="middle" fontFamily="Segoe UI, system-ui, sans-serif" fontSize="44" fontWeight="600" letterSpacing="-0.5">
								<tspan fill="#e8eaed">Math</tspan>
								<tspan fill="#8ab4f8">Lab</tspan>
							</text>
						</svg>
					</div>
					<p className="about-tagline">A private, Chrome-style browser.</p>
					<span className="pill about-version">Version 1.0</span>
				</div>
				<p className="about-text">
					Browse the web with tabs, bookmarks, history, zoom, find in page and community extensions. Sign in with your email to keep your bookmarks, history and settings in sync across your devices. Your data stays under your control: export it, delete it, or delete your account at any time.
				</p>
				<Row label="Created by" hint="Jordan Daniels." />
				<Row label="Changelog" hint="What is new in each version of MathLab." />
				{CHANGELOG.map((release) => (
					<div key={release.version} className="changelog-release">
						<div className="changelog-head"><strong>Version {release.version}</strong> <span className="muted">{release.date}</span></div>
						<ul>{release.changes.map((c) => <li key={c}>{c}</li>)}</ul>
					</div>
				))}
				<Row label="Legal" hint="The rules and policies that apply to MathLab.">
					<div className="row-actions">
						<a className="button" href="/terms.html" target="_blank" rel="noreferrer">Terms of Service</a>
						<a className="button" href="/privacy.html" target="_blank" rel="noreferrer">Privacy Policy</a>
						<a className="button" href="/acceptable-use.html" target="_blank" rel="noreferrer">Acceptable Use</a>
					</div>
				</Row>
							</section>
		</div>
	);
}

export { saveState };
