import { useEffect, useRef, useState, useCallback } from "react";
import { useWindows } from "../windows/WindowManager.jsx";
import { saveDownloadToFiles } from "../../browser/DownloadsPage.jsx";
import "../../browser/browser-features.css";

const DOWNLOADS_KEY = "mathlabos-browser-downloads-v1";

// ── Self-contained Pure-JS QR Code Generator (Version 1–10, Level L, Byte) ──

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
	let x = 1;
	for (let i = 0; i < 255; i++) {
		GF_EXP[i] = x;
		GF_LOG[x] = i;
		x <<= 1;
		if (x & 0x100) x ^= 0x11d;
	}
	for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
	if (a === 0 || b === 0) return 0;
	return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
	let poly = [1];
	for (let i = 0; i < ecCount; i++) {
		const next = new Array(poly.length + 1).fill(0);
		const factor = GF_EXP[i];
		for (let j = 0; j < poly.length; j++) {
			next[j] ^= poly[j];
			next[j + 1] ^= gfMul(poly[j], factor);
		}
		poly = next;
	}
	return poly;
}

function rsEncode(data, ecCount) {
	const gen = rsGeneratorPoly(ecCount);
	const res = new Uint8Array(data.length + ecCount);
	res.set(data);
	for (let i = 0; i < data.length; i++) {
		const coef = res[i];
		if (coef !== 0) {
			for (let j = 0; j < gen.length; j++) {
				res[i + j] ^= gfMul(gen[j], coef);
			}
		}
	}
	return res.slice(data.length);
}

// [version, totalDataCodewords, ecPerBlock, blocks: [[count, dataLen], ...], alignCoords]
const QR_VERSIONS = [
	[1, 19, 7, [[1, 19]], []],
	[2, 34, 10, [[1, 34]], [6, 18]],
	[3, 55, 15, [[1, 55]], [6, 22]],
	[4, 80, 20, [[1, 80]], [6, 26]],
	[5, 108, 26, [[1, 108]], [6, 30]],
	[6, 136, 18, [[2, 68]], [6, 34]],
	[7, 156, 20, [[2, 78]], [6, 22, 38]],
	[8, 194, 24, [[2, 97]], [6, 24, 42]],
	[9, 232, 30, [[2, 116]], [6, 26, 46]],
	[10, 274, 18, [[2, 68], [2, 69]], [6, 28, 50]],
];

function buildQrMatrix(text) {
	const bytes = new TextEncoder().encode(text || "https://mathlab");
	let spec = QR_VERSIONS.find((v) => {
		const countBits = v[0] <= 9 ? 8 : 16;
		const neededBits = 4 + countBits + bytes.length * 8;
		return Math.ceil(neededBits / 8) <= v[1];
	});
	if (!spec) {
		spec = QR_VERSIONS[QR_VERSIONS.length - 1];
	}
	const [ver, totalData, ecPerBlock, blockGroups, alignCoords] = spec;
	const maxBytes = totalData - (ver <= 9 ? 2 : 3);
	const payload = bytes.slice(0, maxBytes);

	// Bit buffer: mode=0100 (Byte), char count, data, terminator, padding
	const bits = [];
	const pushBits = (val, len) => {
		for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
	};
	pushBits(0b0100, 4);
	pushBits(payload.length, ver <= 9 ? 8 : 16);
	for (const b of payload) pushBits(b, 8);
	for (let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
	while (bits.length % 8 !== 0) bits.push(0);

	const dataCodewords = [];
	for (let i = 0; i < bits.length; i += 8) {
		let v = 0;
		for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
		dataCodewords.push(v);
	}
	const pads = [0xec, 0x11];
	for (let p = 0; dataCodewords.length < totalData; p++) {
		dataCodewords.push(pads[p % 2]);
	}

	// Split into blocks and compute RS EC
	const dataBlocks = [];
	const ecBlocks = [];
	let offset = 0;
	for (const [count, len] of blockGroups) {
		for (let b = 0; b < count; b++) {
			const blk = dataCodewords.slice(offset, offset + len);
			offset += len;
			dataBlocks.push(blk);
			ecBlocks.push(Array.from(rsEncode(blk, ecPerBlock)));
		}
	}

	// Interleave data and EC codewords
	const finalCodewords = [];
	const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
	for (let i = 0; i < maxDataLen; i++) {
		for (const blk of dataBlocks) if (i < blk.length) finalCodewords.push(blk[i]);
	}
	for (let i = 0; i < ecPerBlock; i++) {
		for (const blk of ecBlocks) finalCodewords.push(blk[i]);
	}

	// Matrix setup
	const size = ver * 4 + 17;
	const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
	const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

	const setFunc = (r, c, v) => {
		if (r >= 0 && r < size && c >= 0 && c < size) {
			mat[r][c] = v ? 1 : 0;
			isFunc[r][c] = 1;
		}
	};

	const drawFinder = (r0, c0) => {
		for (let dr = -1; dr <= 7; dr++) {
			for (let dc = -1; dc <= 7; dc++) {
				const r = r0 + dr;
				const c = c0 + dc;
				if (r < 0 || r >= size || c < 0 || c >= size) continue;
				const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
				const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
				const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
				setFunc(r, c, inOuter && (onBorder || inInner));
			}
		}
	};

	drawFinder(0, 0);
	drawFinder(0, size - 7);
	drawFinder(size - 7, 0);

	// Timing patterns
	for (let i = 8; i < size - 8; i++) {
		const v = i % 2 === 0;
		if (!isFunc[6][i]) setFunc(6, i, v);
		if (!isFunc[i][6]) setFunc(i, 6, v);
	}

	// Alignment patterns
	for (const r0 of alignCoords) {
		for (const c0 of alignCoords) {
			if (isFunc[r0][c0]) continue;
			for (let dr = -2; dr <= 2; dr++) {
				for (let dc = -2; dc <= 2; dc++) {
					const v = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
					setFunc(r0 + dr, c0 + dc, v);
				}
			}
		}
	}

	// Dark module + reserve format info
	setFunc(size - 8, 8, 1);
	for (let i = 0; i < 9; i++) {
		if (!isFunc[8][i]) setFunc(8, i, 0);
		if (!isFunc[i][8]) setFunc(i, 8, 0);
	}
	for (let i = 0; i < 8; i++) {
		setFunc(8, size - 1 - i, 0);
		if (i < 7) setFunc(size - 1 - i, 8, 0);
	}

	// Reserve version info for ver >= 7
	if (ver >= 7) {
		let vBits = ver << 12;
		let rem = vBits;
		for (let i = 17; i >= 12; i--) {
			if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
		}
		const verInfo = vBits | rem;
		for (let i = 0; i < 18; i++) {
			const bit = (verInfo >> i) & 1;
			const r = Math.floor(i / 3);
			const c = size - 11 + (i % 3);
			setFunc(r, c, bit);
			setFunc(c, r, bit);
		}
	}

	// Place data bits in zigzag
	const allBits = [];
	for (const cw of finalCodewords) {
		for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
	}
	let bitIdx = 0;
	let up = true;
	for (let col = size - 1; col >= 1; col -= 2) {
		if (col === 6) col--;
		for (let i = 0; i < size; i++) {
			const row = up ? size - 1 - i : i;
			for (let dc = 0; dc < 2; dc++) {
				const c = col - dc;
				if (!isFunc[row][c]) {
					mat[row][c] = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
				}
			}
		}
		up = !up;
	}

	// Apply best mask (0..7)
	const maskFn = [
		(r, c) => (r + c) % 2 === 0,
		(r) => r % 2 === 0,
		(_, c) => c % 3 === 0,
		(r, c) => (r + c) % 3 === 0,
		(r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
		(r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
		(r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
		(r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
	];

	let bestMask = 0;
	let bestPenalty = Infinity;
	for (let m = 0; m < 8; m++) {
		let penalty = 0;
		for (let r = 0; r < size; r++) {
			let run = 1;
			for (let c = 1; c < size; c++) {
				const cur = isFunc[r][c] ? mat[r][c] : mat[r][c] ^ (maskFn[m](r, c) ? 1 : 0);
				const prev = isFunc[r][c - 1] ? mat[r][c - 1] : mat[r][c - 1] ^ (maskFn[m](r, c - 1) ? 1 : 0);
				if (cur === prev) {
					run++;
					if (run === 5) penalty += 3;
					else if (run > 5) penalty += 1;
				} else {
					run = 1;
				}
			}
		}
		if (penalty < bestPenalty) {
			bestPenalty = penalty;
			bestMask = m;
		}
	}

	for (let r = 0; r < size; r++) {
		for (let c = 0; c < size; c++) {
			if (!isFunc[r][c] && maskFn[bestMask](r, c)) mat[r][c] ^= 1;
		}
	}

	// Write format info (EC Level L = 01)
	const dataFmt = (0b01 << 3) | bestMask;
	let rem = dataFmt << 10;
	for (let i = 14; i >= 10; i--) {
		if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
	}
	const fmt = ((dataFmt << 10) | rem) ^ 0x5412;
	for (let i = 0; i < 15; i++) {
		const bit = (fmt >> i) & 1;
		if (i < 6) mat[i][8] = bit;
		else if (i < 8) mat[i + 1][8] = bit;
		else mat[size - 15 + i][8] = bit;

		if (i < 8) mat[8][size - 1 - i] = bit;
		else if (i < 9) mat[8][15 - i] = bit;
		else mat[8][15 - i - 1] = bit;
	}

	return mat;
}

function QrCanvas({ value, size = 188 }) {
	const canvasRef = useRef(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const mat = buildQrMatrix(value);
		const n = mat.length;
		const quiet = 3;
		const cell = Math.floor(size / (n + quiet * 2));
		const dim = cell * (n + quiet * 2);
		canvas.width = dim;
		canvas.height = dim;
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, dim, dim);
		ctx.fillStyle = "#0f172a";
		for (let r = 0; r < n; r++) {
			for (let c = 0; c < n; c++) {
				if (mat[r][c] === 1) {
					ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
				}
			}
		}
	}, [value, size]);

	return <canvas ref={canvasRef} style={{ display: "block", width: size, height: size, imageRendering: "pixelated" }} />;
}

// ── Download helpers ──────────────────────────────────────────────────────────

function readDownloads() {
	try {
		return JSON.parse(localStorage.getItem(DOWNLOADS_KEY) || "[]");
	} catch {
		return [];
	}
}

function writeDownloads(next) {
	try {
		localStorage.setItem(DOWNLOADS_KEY, JSON.stringify(next));
		window.dispatchEvent(new Event("mathlab-downloads-changed"));
	} catch {}
}

// ── BrowserApp ───────────────────────────────────────────────────────────────

export default function BrowserApp({ windowId, props }) {
	const { openApp } = useWindows() || {};
	const iframeRef = useRef(null);
	const initialUrlRef = useRef(props?.url || "");

	const [isIncognito, setIsIncognito] = useState(Boolean(props?.incognito || props?.private));
	const [privateTabs, setPrivateTabs] = useState(() =>
		props?.incognito || props?.private ? [{ id: "priv-1", url: props?.url || "mathlab://newtab" }] : []
	);

	// Current URL for Share Sheet
	const [currentUrl, setCurrentUrl] = useState(props?.url || window.location.origin);
	const [shareOpen, setShareOpen] = useState(false);
	const [shareUrl, setShareUrl] = useState("");
	const [copied, setCopied] = useState(false);
	const [airdropMsg, setAirdropMsg] = useState("");

	// Download Manager Drawer state
	const [downloads, setDownloads] = useState(readDownloads);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [savingId, setSavingId] = useState(null);
	const [savedIds, setSavedIds] = useState({});
	const [drawerError, setDrawerError] = useState("");
	const prevCountRef = useRef(downloads.length);

	const src = initialUrlRef.current
		? `/?embed=browser${isIncognito ? "&incognito=1" : ""}&url=${encodeURIComponent(initialUrlRef.current)}`
		: `/?embed=browser${isIncognito ? "&incognito=1" : ""}`;

	// Clear private tabs on close (unmount)
	useEffect(() => {
		return () => {
			if (isIncognito) {
				setPrivateTabs([]);
			}
		};
	}, [isIncognito]);

	// Forward new URL props into the embedded browser
	useEffect(() => {
		if (!props?.url) return;
		setCurrentUrl(props.url);
		if (isIncognito) {
			setPrivateTabs((prev) => [...prev, { id: `priv-${Date.now()}`, url: props.url }]);
		}
		try {
			iframeRef.current?.contentWindow?.postMessage({ type: "mathlab-open-url", url: props.url }, "*");
		} catch {}
	}, [props?.url, isIncognito]);

	// Sync downloads with DownloadsPage.jsx
	const refreshDownloads = useCallback(() => {
		const next = readDownloads();
		if (next.length > prevCountRef.current) {
			setDrawerOpen(true);
		}
		prevCountRef.current = next.length;
		setDownloads(next);
	}, []);

	useEffect(() => {
		window.addEventListener("mathlab-downloads-changed", refreshDownloads);
		window.addEventListener("storage", refreshDownloads);
		return () => {
			window.removeEventListener("mathlab-downloads-changed", refreshDownloads);
			window.removeEventListener("storage", refreshDownloads);
		};
	}, [refreshDownloads]);

	// Isolate Incognito iframe: block /api/browser/state sync & history localStorage writes
	function handleIframeLoad() {
		if (!isIncognito) return;
		try {
			const win = iframeRef.current?.contentWindow;
			if (!win || win.__mlIncognitoPatched) return;
			win.__mlIncognitoPatched = true;

			const origFetch = win.fetch.bind(win);
			win.fetch = (input, init) => {
				const url = typeof input === "string" ? input : input?.url || "";
				const method = (init?.method || "GET").toUpperCase();
				if (url.includes("/api/browser/state") && method !== "GET") {
					return Promise.resolve(new Response(JSON.stringify({ ok: true, incognito: true }), {
						status: 200,
						headers: { "Content-Type": "application/json" },
					}));
				}
				return origFetch(input, init);
			};

			const origSetItem = win.Storage.prototype.setItem;
			win.Storage.prototype.setItem = function (key, value) {
				const k = String(key || "").toLowerCase();
				if (k.includes("history") || k.includes("browser-tabs") || k.includes("mathlabos-tabs")) {
					return;
				}
				return origSetItem.call(this, key, value);
			};
		} catch {}
	}

	function openIncognito() {
		if (typeof openApp === "function") {
			openApp("browser", { incognito: true });
		} else {
			setIsIncognito((v) => !v);
			setPrivateTabs([{ id: `priv-${Date.now()}`, url: "mathlab://newtab" }]);
		}
	}

	function openShareSheet() {
		let detected = currentUrl || window.location.origin;
		try {
			const href = iframeRef.current?.contentWindow?.location?.href;
			if (href && !href.includes("embed=browser")) detected = href;
		} catch {}
		setShareUrl(detected);
		setCopied(false);
		setAirdropMsg("");
		setShareOpen(true);
	}

	function copyShareUrl() {
		if (!shareUrl) return;
		navigator.clipboard?.writeText(shareUrl).then(() => {
			setCopied(true);
			setTimeout(() => setCopied(false), 1800);
		}).catch(() => {});
	}

	function sendAirDrop() {
		window.dispatchEvent(new CustomEvent("mathlab:airdrop-send", {
			detail: {
				type: "airdrop_offer",
				url: shareUrl,
				title: "Shared Link from MathLab Browser",
				timestamp: Date.now(),
			},
		}));
		setAirdropMsg("AirDrop offer broadcast to online friends!");
		setTimeout(() => setAirdropMsg(""), 3000);
	}

	function updateDownload(index, patch) {
		const next = downloads.map((d, i) => (i === index ? { ...d, ...patch } : d));
		writeDownloads(next);
		setDownloads(next);
	}

	async function handleSaveToFiles(entry, key) {
		setSavingId(key);
		setDrawerError("");
		try {
			await saveDownloadToFiles(entry);
			setSavedIds((prev) => ({ ...prev, [key]: true }));
		} catch (e) {
			setDrawerError(e.message || "Failed to save to FilesApp");
		} finally {
			setSavingId(null);
		}
	}

	const activeDownloadsCount = downloads.filter((d) => d.status === "downloading" || d.status === "paused").length;

	return (
		<div className={`ml-browser-shell${isIncognito ? " ml-browser-incognito" : ""}`}>
			{/* ChromeOS Browser Utility Bar */}
			<div className="ml-browser-topbar">
				{isIncognito && (
					<span className="ml-incognito-badge" title="Incognito mode active">
						🕵️ Incognito
					</span>
				)}
				<span className="ml-browser-url-pill" title={currentUrl}>
					{isIncognito ? `Private session (${privateTabs.length} tab${privateTabs.length === 1 ? "" : "s"})` : "MathLab Browser"}
				</span>
				<span className="ml-browser-spacer" />
				<button
					className="ml-browser-btn ml-browser-btn-incognito"
					onClick={openIncognito}
					title="Open New Incognito Window"
				>
					🕵️ New Incognito
				</button>
				<button
					className={`ml-browser-btn${shareOpen ? " active" : ""}`}
					onClick={openShareSheet}
					title="Share URL & QR Code"
				>
					↗ Share
				</button>
				<button
					className={`ml-browser-btn${drawerOpen ? " active" : ""}`}
					onClick={() => setDrawerOpen((v) => !v)}
					title="Toggle Download Manager"
				>
					⬇ Downloads
					{downloads.length > 0 && (
						<span className="ml-browser-badge">
							{activeDownloadsCount > 0 ? activeDownloadsCount : downloads.length}
						</span>
					)}
				</button>
			</div>

			{/* Incognito Banner */}
			{isIncognito && (
				<div className="ml-incognito-banner" role="status">
					<span>
						<strong>You&apos;ve gone Incognito.</strong> Visits are not recorded to browser history or synced to your account, and private tabs are cleared on close.
					</span>
				</div>
			)}

			{/* Embedded Browser Frame */}
			<iframe
				ref={iframeRef}
				title={isIncognito ? "Incognito Browser" : "Browser"}
				src={src}
				onLoad={handleIframeLoad}
				allowFullScreen
				allow="fullscreen *; autoplay *; gamepad *; clipboard-read *; clipboard-write *; microphone *; camera *; display-capture *; accelerometer *; gyroscope *"
				style={{ flex: "1 1 auto", minHeight: 0, minWidth: 0, border: "none", width: "100%", height: "100%", display: "block" }}
			/>

			{/* Share Sheet Popover / Modal */}
			{shareOpen && (
				<div className="ml-share-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setShareOpen(false); }}>
					<div className="ml-share-sheet" role="dialog" aria-modal="true" aria-label="Share link">
						<div className="ml-share-header">
							<span>Share Page</span>
							<button className="ml-share-close" onClick={() => setShareOpen(false)} aria-label="Close">✕</button>
						</div>
						<div className="ml-share-qr-wrap">
							<QrCanvas value={shareUrl} size={184} />
						</div>
						<input
							type="text"
							className="ml-share-url-input"
							value={shareUrl}
							onChange={(e) => setShareUrl(e.target.value)}
							aria-label="URL to share"
						/>
						<div className="ml-share-actions">
							<button className="ml-share-action-btn primary" onClick={copyShareUrl}>
								{copied ? "Copied URL ✓" : "Copy URL"}
							</button>
							<button className="ml-share-action-btn" onClick={sendAirDrop}>
								📡 AirDrop to Online Friend
							</button>
						</div>
						{airdropMsg && <div className="ml-share-status">{airdropMsg}</div>}
					</div>
				</div>
			)}

			{/* Chrome-style Bottom Download Manager Drawer */}
			{drawerOpen && (
				<div className="ml-dl-drawer" role="region" aria-label="Download Manager">
					<div className="ml-dl-drawer-header">
						<span>Downloads ({downloads.length})</span>
						<button className="ml-dl-mini-btn" onClick={() => setDrawerOpen(false)}>✕</button>
					</div>
					{drawerError && <div style={{ color: "#f28b82", fontSize: 12 }}>{drawerError}</div>}
					{downloads.length === 0 ? (
						<div style={{ fontSize: 12, opacity: 0.7 }}>No recent downloads.</div>
					) : (
						<div className="ml-dl-drawer-list">
							{downloads.slice(0, 8).map((entry, idx) => {
								const key = entry.id || `${entry.time}-${entry.url}-${idx}`;
								const status = entry.status || "completed";
								const progress = typeof entry.progress === "number" ? entry.progress : 100;
								return (
									<div key={key} className="ml-dl-card">
										<div className="ml-dl-info">
											<div className="ml-dl-name" title={entry.name}>{entry.name || "Unknown file"}</div>
											<div className="ml-dl-meta">{status}{status === "downloading" ? ` · ${progress}%` : ""}</div>
											{(status === "downloading" || status === "paused") && (
												<div className="download-progress-track">
													<div className="download-progress-fill" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
												</div>
											)}
										</div>
										<div className="ml-dl-controls">
											{status === "downloading" && (
												<button className="ml-dl-mini-btn" onClick={() => updateDownload(idx, { status: "paused" })}>Pause</button>
											)}
											{status === "paused" && (
												<button className="ml-dl-mini-btn" onClick={() => updateDownload(idx, { status: "downloading" })}>Resume</button>
											)}
											{(status === "downloading" || status === "paused") && (
												<button className="ml-dl-mini-btn danger" onClick={() => updateDownload(idx, { status: "cancelled" })}>Cancel</button>
											)}
											{status !== "cancelled" && (
												<button
													className="ml-dl-mini-btn primary"
													onClick={() => handleSaveToFiles(entry, key)}
													disabled={savingId === key}
												>
													{savedIds[key] ? "Saved ✓" : savingId === key ? "Saving…" : "Save to Files"}
												</button>
											)}
										</div>
									</div>
								);
							})}
						</div>
					)}
				</div>
			)}
		</div>
	);
}
