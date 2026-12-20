import { useRef, useState } from "react";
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
	const [reloadSeq, setReloadSeq] = useState(0);
	const iframeRef = useRef(null);

	const currentSource = SOURCES[source] || SOURCES.spotify;
	const win = windows.find((w) => w.id === windowId);
	const isPinnedTop = Boolean(win?.pinnedTop);

	const embedSrc = `/?embed=browser&url=${encodeURIComponent(currentSource.url)}&minimal=1&r=${reloadSeq}`;

	function handleBack() {
		try {
			iframeRef.current?.contentWindow?.history?.back();
		} catch {}
	}

	function handleReload() {
		setReloadSeq((n) => n + 1);
	}

	function handleHome() {
		setReloadSeq((n) => n + 1);
	}

	function handleOpenInBrowser() {
		openApp("browser", { url: currentSource.url });
	}

	return (
		<div className={`mp-root${compact ? " is-compact" : ""}`}>
			<div className="mp-toolbar">
				<div className="mp-sources" role="tablist" aria-label="Music services">
					{Object.values(SOURCES).map((item) => {
						const active = source === item.id;
						return (
							<button
								key={item.id}
								type="button"
								role="tab"
								aria-selected={active}
								className={`mp-source-pill mp-source-pill--${item.id}${active ? " is-active" : ""}`}
								onClick={() => setSource(item.id)}
							>
								<span className="mp-source-dot" aria-hidden="true" />
								<span>{item.label}</span>
							</button>
						);
					})}
				</div>

				<div className="mp-actions">
					<button
						type="button"
						className="mp-btn"
						onClick={handleBack}
						title="Back"
						aria-label="Back"
					>
						&#8592;
					</button>
					<button
						type="button"
						className="mp-btn"
						onClick={handleReload}
						title="Reload"
						aria-label="Reload"
					>
						&#8635;
					</button>
					<button
						type="button"
						className="mp-btn"
						onClick={handleHome}
						title={`Go to ${currentSource.label} home`}
						aria-label="Home"
					>
						&#8962;
					</button>
					<button
						type="button"
						className={`mp-btn${isPinnedTop ? " is-active" : ""}`}
						onClick={() => togglePinTop?.(windowId)}
						title={isPinnedTop ? "Unpin from top" : "Keep Always-on-Top"}
					>
						{isPinnedTop ? "Pinned" : "Pin"}
					</button>
					<button
						type="button"
						className={`mp-btn${compact ? " is-active" : ""}`}
						onClick={() => setCompact((v) => !v)}
						title="Toggle compact mini-player controls"
					>
						{compact ? "Expand" : "Compact"}
					</button>
					<button
						type="button"
						className="mp-btn mp-btn--browser"
						onClick={handleOpenInBrowser}
						title={`Open ${currentSource.label} in Browser`}
					>
						Open in Browser
					</button>
				</div>
			</div>

			<div className="mp-stage">
				<iframe
					key={`${source}-${reloadSeq}`}
					ref={iframeRef}
					src={embedSrc}
					className="mp-frame"
					title={`${currentSource.label} Mini Player`}
					allow="autoplay; encrypted-media; clipboard-write; fullscreen"
					sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
				/>
			</div>
		</div>
	);
}
