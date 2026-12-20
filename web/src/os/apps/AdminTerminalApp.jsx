import { useState, useEffect, useRef } from "react";
import "./adminTerminal.css";

// Read the stored account for display purposes only.
// The server enforces isAdminAccount on every request; this check is UI-only.
function getAccount() {
	try {
		const raw = localStorage.getItem("mathlabos-account-v1");
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}

const HELP_TEXT = [
	"Available commands:",
	"  status                       uptime, Node version, memory",
	"  logs                         last 200 in-memory error log entries",
	"  version                      MathLabOS version",
	"  env                          which settings are configured (names only, never values)",
	"  stats                        counts of accounts, chat, direct messages, forum and store",
	"  online                       accounts with a session seen in the last 5 minutes",
	"  users [all|admins|mods|suspended|banned|muted]",
	"  user <name>                  one account's details",
	"  sessions                     active sign-in sessions",
	"  storage                      file storage used and the largest accounts",
	"  audit [n]                    last n audit entries (default 20, max 50)",
	"  accesslog [n]                last n admin access records (default 20, max 50)",
	"  crashes [n]                  last n crash reports (codes and app names)",
	"  killlist                     apps force-closed for everyone",
	"  kill <appId> <reason>        force-close an app for everyone",
	"  unkill <appId> <reason>      allow an app again",
	"  maintenance [on|off] [why]   show or change maintenance mode",
	"  announce <text>|clear        set or clear the site announcement",
	"  mute <name> <minutes> <why>  mute an account in chat (0 minutes unmutes)",
	"  unmute <name> <reason>       remove a chat mute",
	"  suspend <name> <reason>      block an account from using MathLabOS",
	"  unsuspend <name> <reason>    lift a suspension",
	"  signout <name> <reason>      end all of an account's sessions",
	"  mod <name> <reason>          make an account a chat moderator",
	"  unmod <name> <reason>        remove chat moderator rights",
	"  ban <name> <reason>          ban an account (ends sessions, blocks sign-in)",
	"  unban <name> <reason>        lift a ban",
	"  chatpurge PURGE              delete all chat messages except pinned ones",
	"  railway status               the latest Railway deployments of this server",
	"  railway deploys [n]          last n deployments (default 5, max 20)",
	"  railway logs [n]             last n log lines from the latest deployment (default 50, max 200)",
	"  railway restart RESTART      restart the server on Railway (the site is down for a moment)",
	"  resetpw <name> <reason>      issue a temporary password (shown once here); the user must change it",
	"  signins                      sign-ins in the last hour and the last 24 hours",
	"  feedback [n]                 last n feedback messages (default 10, max 50)",
	"  contacts [n]                 last n contact-form messages (default 10, max 50)",
	"  reports                      open chat and direct-message reports, and store submissions waiting",
	"  store pending                apps waiting for approval",
	"  store feature <appId> on|off show or hide an app in the store's featured row",
	"  store remove <appId> <reason> take an app out of the store",
	"  config                       site settings that are safe to show (no secrets)",
	"  webhook list                 show configured Discord webhook channels",
	"  webhook set <channel> <url>  set webhook URL (aliases: login, chat, mod, proxy, app, ai, ai-mod)",
	"  webhook set-many <ch>=<url> ...  set and enable multiple webhooks at once (also: setmany, bulk)",
	"  webhook test <channel>       send a test message to a webhook channel",
	"  webhook enable <channel>     enable a webhook channel",
	"  webhook disable <channel>    disable a webhook channel",
	"  webhook clear <channel>      remove a webhook channel URL",
	"  run ping        — connectivity probe",
].join("\n");

export default function AdminTerminalApp({ windowId, props }) {
	const account = getAccount();
	// isAdmin from props (set by the shell when opening admin apps) or account flag.
	const isAdmin = props?.isAdmin ?? account?.isAdmin ?? false;

	const [enabled, setEnabled] = useState(false);
	const [loadingStatus, setLoadingStatus] = useState(true);
	const [confirmText, setConfirmText] = useState("");
	const [enableError, setEnableError] = useState("");
	const [input, setInput] = useState("");
	const [lines, setLines] = useState([]); // { text, kind: "prompt"|"output"|"error" }
	const [busy, setBusy] = useState(false);
	const outputRef = useRef(null);
	const inputRef = useRef(null);

	// Check whether the terminal is already enabled for this session.
	useEffect(() => {
		if (!isAdmin) {
			setLoadingStatus(false);
			return;
		}
		fetch("/api/admin/terminal/status", { credentials: "include" })
			.then((r) => r.json())
			.then((data) => {
				setEnabled(!!data.enabled);
			})
			.catch(() => {})
			.finally(() => setLoadingStatus(false));
	}, [isAdmin]);

	// Auto-scroll to the bottom of the output whenever lines change.
	useEffect(() => {
		const el = outputRef.current;
		if (el) el.scrollTop = el.scrollHeight;
	}, [lines]);

	// Focus the input after enabling.
	useEffect(() => {
		if (enabled && inputRef.current) inputRef.current.focus();
	}, [enabled]);

	function appendLine(text, kind) {
		setLines((prev) => [...prev, { text: String(text), kind }]);
	}

	async function handleEnable(e) {
		e.preventDefault();
		if (confirmText !== "ENABLE") {
			setEnableError("Type ENABLE (all caps) to confirm.");
			return;
		}
		setEnableError("");
		setBusy(true);
		try {
			const r = await fetch("/api/admin/terminal/enable", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ confirm: "ENABLE" }),
			});
			const data = await r.json();
			if (r.ok && data.enabled) {
				setEnabled(true);
				setConfirmText("");
				appendLine("Terminal enabled. Type a command or 'help'.", "output");
			} else {
				setEnableError(data.error ?? "Failed to enable terminal.");
			}
		} catch {
			setEnableError("Network error. Try again.");
		} finally {
			setBusy(false);
		}
	}

	async function handleDisable() {
		setBusy(true);
		try {
			await fetch("/api/admin/terminal/disable", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: "{}",
			});
		} catch {}
		setEnabled(false);
		setLines([]);
		setInput("");
		setBusy(false);
	}

	async function handleRun(e) {
		e.preventDefault();
		const cmd = input.trim();
		if (!cmd) return;
		setInput("");

		if (cmd === "help") {
			appendLine("$ help", "prompt");
			appendLine(HELP_TEXT, "output");
			return;
		}
		if (cmd === "clear") {
			setLines([]);
			return;
		}

		appendLine(`$ ${cmd}`, "prompt");
		setBusy(true);
		try {
			const r = await fetch("/api/admin/terminal/run", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ command: cmd }),
			});
			const data = await r.json();
			if (r.ok) {
				appendLine(data.output ?? "", "output");
				// Server exits on restart; reflect that the terminal is now disabled.
				if (cmd.trim() === "restart") {
					setEnabled(false);
					setLines([]);
				}
			} else {
				appendLine(data.error ?? `Error ${r.status}`, "error");
			}
		} catch {
			appendLine("Network error.", "error");
		} finally {
			setBusy(false);
			if (inputRef.current) inputRef.current.focus();
		}
	}

	// Not an admin: show access-denied message.
	if (!isAdmin) {
		return (
			<div className="os-adminterminal os-adminterminal--denied">
				<p className="os-adminterminal__denied-msg">Admin access required.</p>
			</div>
		);
	}

	if (loadingStatus) {
		return (
			<div className="os-adminterminal os-adminterminal--loading">
				<p>Loading…</p>
			</div>
		);
	}

	// Enable confirmation screen.
	if (!enabled) {
		return (
			<div className="os-adminterminal os-adminterminal--enable">
				<div className="os-adminterminal__enable-card">
					<h2 className="os-adminterminal__enable-title">Admin Terminal</h2>
					<p className="os-adminterminal__enable-desc">
						The admin terminal lets you run server-side maintenance commands.
						It is disabled by default and must be turned on explicitly for
						each server session. Type <strong>ENABLE</strong> to continue.
					</p>
					<form className="os-adminterminal__enable-form" onSubmit={handleEnable}>
						<input
							className="os-adminterminal__enable-input"
							type="text"
							autoComplete="off"
							spellCheck={false}
							placeholder="Type ENABLE to confirm"
							value={confirmText}
							onChange={(e) => setConfirmText(e.target.value)}
							disabled={busy}
						/>
						{enableError && (
							<p className="os-adminterminal__enable-error">{enableError}</p>
						)}
						<button
							className="os-adminterminal__enable-btn"
							type="submit"
							disabled={busy || confirmText !== "ENABLE"}
						>
							Enable terminal
						</button>
					</form>
				</div>
			</div>
		);
	}

	// Terminal panel.
	return (
		<div className="os-adminterminal os-adminterminal--active">
			<div className="os-adminterminal__warning" role="alert">
				<span className="os-adminterminal__warning-icon" aria-hidden="true">⚠</span>
				Admin terminal is active. Commands execute on the server.
				<button
					className="os-adminterminal__disable-btn"
					onClick={handleDisable}
					disabled={busy}
				>
					Disable
				</button>
			</div>

			<div className="os-adminterminal__output" ref={outputRef} aria-live="polite" aria-label="Terminal output">
				{lines.map((line, i) => (
					<div key={i} className={`os-adminterminal__line os-adminterminal__line--${line.kind}`}>
						{line.text.split("\n").map((part, j) => (
							<span key={j} className="os-adminterminal__linepart">
								{part}
							</span>
						))}
					</div>
				))}
				{busy && (
					<div className="os-adminterminal__line os-adminterminal__line--output os-adminterminal__line--busy">
						…
					</div>
				)}
			</div>

			<form className="os-adminterminal__input-row" onSubmit={handleRun}>
				<span className="os-adminterminal__prompt" aria-hidden="true">$</span>
				<input
					ref={inputRef}
					className="os-adminterminal__input"
					type="text"
					autoComplete="off"
					spellCheck={false}
					aria-label="Command input"
					placeholder="command…"
					value={input}
					onChange={(e) => setInput(e.target.value)}
					disabled={busy}
				/>
				<button
					className="os-adminterminal__run-btn"
					type="submit"
					disabled={busy || !input.trim()}
				>
					Run
				</button>
			</form>
		</div>
	);
}
