import { useEffect, useRef, useState } from "react";
import { startController } from "../../lib/proxy.js";
import { useWindows } from "../windows/WindowManager.jsx";
import "./musicPlayer.css";

const SOURCES = {
	spotify: {
		id: "spotify",
		label: "Spotify",
		url: "https://open.spotify.com",
	},
	ytmusic: {
		id: "ytmusic",
		label: "YouTube Music",
		url: "https://music.youtube.com",
	},
};

export default function MusicPlayerApp({ windowId }) {
	const { windows, openApp, togglePinTop } = useWindows();
	const [source, setSource] = useState("spotify");
	const [compact, setCompact] = useState(false);
	const [status, setStatus] = useState("loading"); // "loading" | "ready" | "error"
	const [errorMsg, setErrorMsg] = useState("");
	const [retrySeq, setRetrySeq] = useState(0);

	const iframeRef = useRef(null);
	const frameRef = useRef(null);
	const lastSourceRef = useRef(null);

	const currentSource = SOURCES[source] || SOURCES.spotify;
	const win = windows.find((w) => w.id === windowId);
	const isPinnedTop = Boolean(win?.pinnedTop);

	useEffect(() => {
		let cancelled = false;
		setStatus("loading");
		setErrorMsg("");

		startController()
			.then((controller) => {
				if (cancelled || !iframeRef.current) return;
				if (!frameRef.current) {
					frameRef.current = controller.createFrame(iframeRef.current);
				}
				setStatus("ready");
				lastSourceRef.current = source;
				frameRef.current.go(SOURCES[source].url);
			})
			.catch((err) => {
				if (cancelled) return;
				setStatus("error");
				setErrorMsg(err?.message || "Failed to start proxy for Music Player.");
			});

		return () => {
			cancelled = true;
		};
	}, [retrySeq]);

	useEffect(() => {
		if (status !== "ready" || !frameRef.current) return;
		if (lastSourceRef.current === source) return;
		lastSourceRef.current = source;
		frameRef.current.go(currentSource.url);
	}, [source, status, currentSource.url]);

	function handleBack() {
		try {
			if (typeof frameRef.current?.back === "function") {
				frameRef.current.back();
			} else {
				iframeRef.current?.contentWindow?.history?.back();
			}
		} catch {}
	}

	function handleReload() {
		if (!frameRef.current) {
			setRetrySeq((n) => n + 1);
			return;
		}
		try {
			if (typeof frameRef.current.reload === "function") {
				frameRef.current.reload();
			} else {
				frameRef.current.go(currentSource.url);
			}
		} catch {
			frameRef.current.go(currentSource.url);
		}
	}

	function handleHome() {
		if (!frameRef.current) return;
		try {
			frameRef.current.go(currentSource.url);
		} catch {}
	}

	function handleOpenInBrowser() {
		openApp("browser", { url: currentSource.url });
	}

	return (
		<div className={"mp-root" + (compact ? " mp-compact" : "")}>
			<header className="mp-toolbar">
				<div className="mp-pills" role="tablist" aria-label="Music source">
					{Object.values(SOURCES).map((s) => (
						<button
							key={s.id}
							type="button"
							role="tab"
							aria-selected={source === s.id}
							className={"mp-pill" + (source === s.id ? " is-active" : "") + ` mp-pill--${s.id}`}
							onClick={() => setSource(s.id)}
						>
							<span className="mp-pill-dot" aria-hidden="true" />
							<span>{s.label}</span>
						</button>
					))}
				</div>

				<div className="mp-actions">
					<button type="button" className="mp-btn" onClick={handleBack} title="Back" aria-label="Back">
						&#8592;
					</button>
					<button type="button" className="mp-btn" onClick={handleReload} title="Reload" aria-label="Reload">
						&#8635;
					</button>
					<button type="button" className="mp-btn" onClick={handleHome} title={`Home (${currentSource.label})`} aria-label="Home">
						&#8962;
					</button>
					<button
						type="button"
						className={"mp-btn" + (isPinnedTop ? " is-active" : "")}
						onClick={() => windowId && togglePinTop?.(windowId)}
						title={isPinnedTop ? "Unpin from top" : "Always on top"}
						aria-pressed={isPinnedTop}
						aria-label="Always on top"
					>
						Pin
					</button>
					<button
						type="button"
						className={"mp-btn" + (compact ? " is-active" : "")}
						onClick={() => setCompact((v) => !v)}
						title={compact ? "Standard toolbar" : "Compact view"}
						aria-pressed={compact}
						aria-label="Toggle compact view"
					>
						{compact ? "Expand" : "Compact"}
					</button>
					<button
						type="button"
						className="mp-btn mp-btn--browser"
						onClick={handleOpenInBrowser}
						title="Open in Browser"
					>
						Open in Browser
					</button>
				</div>
			</header>

			<div className="mp-stage">
				{status === "loading" && (
					<div className="mp-overlay" role="status">
						<div className="mp-spinner" aria-hidden="true" />
						<span>Connecting to {currentSource.label}…</span>
					</div>
				)}
				{status === "error" && (
					<div className="mp-overlay mp-overlay--error" role="alert">
						<p>{errorMsg}</p>
						<div className="mp-error-actions">
							<button type="button" className="mp-btn mp-btn--primary" onClick={() => setRetrySeq((n) => n + 1)}>
								Retry
							</button>
							<button type="button" className="mp-btn mp-btn--browser" onClick={handleOpenInBrowser}>
								Open in Browser
							</button>
						</div>
					</div>
				)}
				<iframe
					ref={iframeRef}
					className="mp-frame"
					title={`${currentSource.label} Mini Player`}
					allow="autoplay; encrypted-media; clipboard-write; fullscreen"
					allowFullScreen
				/>
			</div>
		</div>
	);
}
