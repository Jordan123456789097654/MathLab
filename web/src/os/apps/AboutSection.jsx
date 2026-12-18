// The About page for MathLabOS: version, changelog, credits, libraries, legal links and this device.
import { useState } from "react";
import { CHANGELOG } from "../../changelog.js";

// The version shown is always the newest entry in the changelog, so the two never disagree.
const OS_VERSION = CHANGELOG[0]?.version ?? "1.0";
const OS_CODENAME = "Command Center";

const HOW_IT_WORKS = [
	"MathLabOS runs in your browser. Each app is a small program that opens in its own window on the desktop.",
	"Your account, settings, chats and files are kept on the MathLab server, so they follow you to other devices when you sign in.",
	"The web browser app opens websites through a built-in proxy, so pages load through MathLab's servers rather than directly from the site.",
	"Apps from the store and apps you write in the App Builder run in a sandbox. They can't read your other data unless you allow it.",
];

const DATA_NOTES = [
	"Your settings, layout and app data are saved in this browser and on the server, so they stay in step across devices.",
	"Files you upload count toward a shared storage pool. Your Files app shows how much you're using.",
	"Your AI Friend chats are saved to your account. You can clear a chat or delete it at any time.",
	"Your password is stored only as a salted hash. Nobody at MathLab can read it.",
];

const SUPPORT = [
	"Report a problem or ask a question: Settings → Feedback, or the Contact us form on the sign-in screen.",
	"Forgot your password: use the Contact us form and ask for a reset.",
	"If an app is closed by an administrator, it will say so in a notification. Contact us if you think that's a mistake.",
];

const CREDITS = [
	{ name: "Jordan Daniels", role: "Creator and maintainer of MathLab and MathLabOS" },
];

const LIBRARIES = [
	{ name: "React", note: "User interface" },
	{ name: "Vite", note: "Build tool" },
	{ name: "Scramjet", note: "Web proxy engine (Mercury Workshop)" },
	{ name: "Wisp (wisp-js)", note: "Proxy network protocol" },
	{ name: "libcurl transport", note: "Network transport for the proxy" },
	{ name: "ws", note: "Live connections for chat and messages" },
	{ name: "node-postgres (pg)", note: "Database access" },
	{ name: "Pyodide", note: "Python runtime, downloaded only when you run Python in VS Studio" },
];

function systemInfo() {
	const nav = navigator;
	return [
		["Browser", nav.userAgent],
		["Language", nav.language || "unknown"],
		["Memory", nav.deviceMemory ? nav.deviceMemory + " GB (approximate)" : "not reported"],
		["Cores", nav.hardwareConcurrency ? String(nav.hardwareConcurrency) : "unknown"],
		["Screen", window.screen.width + " × " + window.screen.height],
		["Connection", nav.onLine ? "Online" : "Offline"],
	];
}

export default function AboutSection() {
	const [info] = useState(() => systemInfo());
	return (
		<div className="os-about">
			<div className="os-about-hero">
				<div className="os-about-logo" aria-hidden="true">
					MathLab<span>OS</span>
				</div>
				<div>
					<h2>MathLabOS</h2>
					<p className="os-about-version">Version {OS_VERSION} · “{OS_CODENAME}”</p>
				</div>
			</div>

			<p>MathLabOS is a browser-based desktop for fun. It is not a real operating system. It runs inside your browser and keeps your files and settings on the MathLab server.</p>

			<h3>What's new</h3>
			{CHANGELOG.map((entry) => (
				<div key={entry.version} className="os-about-release">
					<strong>{entry.version}</strong> <span className="os-about-muted">{entry.date}</span>
					<ul>
						{entry.changes.map((c) => (
							<li key={c}>{c}</li>
						))}
					</ul>
				</div>
			))}

			<h3>How MathLabOS works</h3>
			<ul className="os-about-list">
				{HOW_IT_WORKS.map((line) => <li key={line}>{line}</li>)}
			</ul>

			<h3>Your data</h3>
			<ul className="os-about-list">
				{DATA_NOTES.map((line) => <li key={line}>{line}</li>)}
			</ul>

			<h3>Support</h3>
			<ul className="os-about-list">
				{SUPPORT.map((line) => <li key={line}>{line}</li>)}
			</ul>

			<h3>Credits</h3>
			<ul className="os-about-list">
				{CREDITS.map((c) => (
					<li key={c.name}>
						<strong>{c.name}</strong>: {c.role}
					</li>
				))}
			</ul>

			<h3>Built with</h3>
			<ul className="os-about-list">
				{LIBRARIES.map((l) => (
					<li key={l.name}>
						<strong>{l.name}</strong>: {l.note}
					</li>
				))}
			</ul>

			<h3>Legal</h3>
			<p className="os-about-muted">
				<a href="/terms.html" target="_blank" rel="noreferrer noopener">Terms of Service</a> ·{" "}
				<a href="/privacy.html" target="_blank" rel="noreferrer noopener">Privacy Policy</a> ·{" "}
				<a href="/acceptable-use.html" target="_blank" rel="noreferrer noopener">Acceptable Use Policy</a>
			</p>
			<p className="os-about-muted">The libraries above are used under their own open-source licences. See each project for its licence.</p>

			<h3>This device</h3>
			<dl className="os-about-info">
				{info.map(([k, v]) => (
					<div key={k} className="os-about-info-row">
						<dt>{k}</dt>
						<dd>{v}</dd>
					</div>
				))}
			</dl>
		</div>
	);
}
