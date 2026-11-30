import { useState, useRef } from "react";
import { captureFrame } from "../shell/screenshot.js";
import "./screenshots.css";

// ── Helpers ───────────────────────────────────────────────────────────────────

function dateFilename() {
	const now = new Date();
	const pad = n => String(n).padStart(2, "0");
	return (
		"Screenshot " +
		now.getFullYear() + "-" +
		pad(now.getMonth() + 1) + "-" +
		pad(now.getDate()) + " " +
		pad(now.getHours()) + "." +
		pad(now.getMinutes()) + ".png"
	);
}

async function findOrCreateScreenshotsFolder() {
	const listRes = await fetch("/api/files/list?folder=root", { credentials: "include" });
	if (!listRes.ok) throw new Error("Could not list files");
	const data = await listRes.json();
	const folder = (data.items ?? []).find(it => it.type === "folder" && it.name === "Screenshots");
	if (folder) return folder.id;
	const createRes = await fetch("/api/files/folder", {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ name: "Screenshots", parent: null }),
	});
	if (!createRes.ok) throw new Error("Could not create Screenshots folder");
	const created = await createRes.json();
	return created.item.id;
}

// Convert captureFrame()'s Blob to a canvas for region cropping
async function blobToCanvas(blob) {
	const url = URL.createObjectURL(blob);
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			const canvas = document.createElement("canvas");
			canvas.width = img.naturalWidth;
			canvas.height = img.naturalHeight;
			canvas.getContext("2d").drawImage(img, 0, 0);
			resolve(canvas);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error("Failed to decode captured image."));
		};
		img.src = url;
	});
}

// ── App ───────────────────────────────────────────────────────────────────────

export default function ScreenshotApp({ windowId, props }) {
	const [mode, setMode] = useState("fullscreen"); // fullscreen | window | region
	const [phase, setPhase] = useState("idle"); // idle | capturing | region-select | preview
	const [capturedBlob, setCapturedBlob] = useState(null);
	const [capturedUrl, setCapturedUrl] = useState(null);
	const [saving, setSaving] = useState(false);
	const [saveMsg, setSaveMsg] = useState(null);
	const [captureError, setCaptureError] = useState(null);

	// Region selection
	const [regionCanvas, setRegionCanvas] = useState(null);
	const [regionImgUrl, setRegionImgUrl] = useState(null);
	const [selFrac, setSelFrac] = useState(null); // { x, y, w, h } as fractions 0–1
	const dragStartRef = useRef(null);

	const available = !!navigator.mediaDevices?.getDisplayMedia;

	// ── Capture ───────────────────────────────────────────────────────────────

	async function handleCapture() {
		setCaptureError(null);
		setPhase("capturing");
		try {
			const blob = await captureFrame();

			if (mode === "region") {
				const canvas = await blobToCanvas(blob);
				const imgUrl = await new Promise((resolve, reject) => {
					canvas.toBlob(b => {
						if (b) resolve(URL.createObjectURL(b));
						else reject(new Error("Failed to create region preview."));
					}, "image/png");
				});
				setRegionCanvas(canvas);
				setRegionImgUrl(imgUrl);
				setSelFrac(null);
				setPhase("region-select");
			} else {
				const url = URL.createObjectURL(blob);
				setCapturedBlob(blob);
				setCapturedUrl(url);
				setPhase("preview");
			}
		} catch (err) {
			const msg =
				err.name === "NotAllowedError"
					? "Screen capture was cancelled or permission was denied."
					: err.message || "Capture failed.";
			setCaptureError(msg);
			setPhase("idle");
		}
	}

	// ── Region selection ──────────────────────────────────────────────────────

	function getImageFrac(e) {
		const rect = e.currentTarget.getBoundingClientRect();
		const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
		const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
		return { x, y };
	}

	function onPointerDown(e) {
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		const pt = getImageFrac(e);
		dragStartRef.current = pt;
		setSelFrac({ x: pt.x, y: pt.y, w: 0, h: 0 });
	}

	function onPointerMove(e) {
		if (!dragStartRef.current) return;
		const pt = getImageFrac(e);
		const start = dragStartRef.current;
		setSelFrac({
			x: Math.min(start.x, pt.x),
			y: Math.min(start.y, pt.y),
			w: Math.abs(pt.x - start.x),
			h: Math.abs(pt.y - start.y),
		});
	}

	function onPointerUp() {
		dragStartRef.current = null;
	}

	function confirmRegion() {
		if (!selFrac || !regionCanvas) return;
		const { x, y, w, h } = selFrac;
		const cx = Math.round(x * regionCanvas.width);
		const cy = Math.round(y * regionCanvas.height);
		const cw = Math.round(w * regionCanvas.width);
		const ch = Math.round(h * regionCanvas.height);
		if (cw < 2 || ch < 2) return;
		const out = document.createElement("canvas");
		out.width = cw;
		out.height = ch;
		out.getContext("2d").drawImage(regionCanvas, cx, cy, cw, ch, 0, 0, cw, ch);
		out.toBlob(blob => {
			if (!blob) return;
			if (regionImgUrl) URL.revokeObjectURL(regionImgUrl);
			const url = URL.createObjectURL(blob);
			setCapturedBlob(blob);
			setCapturedUrl(url);
			setRegionCanvas(null);
			setRegionImgUrl(null);
			setSelFrac(null);
			setPhase("preview");
		}, "image/png");
	}

	function cancelRegion() {
		if (regionImgUrl) URL.revokeObjectURL(regionImgUrl);
		setRegionCanvas(null);
		setRegionImgUrl(null);
		setSelFrac(null);
		setPhase("idle");
	}

	// ── Save / Download ───────────────────────────────────────────────────────

	async function handleSave() {
		if (!capturedBlob) return;
		setSaving(true);
		setSaveMsg(null);
		try {
			const folderId = await findOrCreateScreenshotsFolder();
			const filename = dateFilename();
			const uploadUrl =
				"/api/files/upload" +
				"?parent=" + encodeURIComponent(folderId) +
				"&name=" + encodeURIComponent(filename);
			const res = await fetch(uploadUrl, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "image/png" },
				body: capturedBlob,
			});
			if (!res.ok) {
				let msg = "Upload failed";
				try {
					const j = await res.json();
					if (j.error) msg = j.error;
				} catch {
					try { msg = await res.text() || msg; } catch { /* ignore */ }
				}
				throw new Error(msg);
			}
			setSaveMsg("Saved to Screenshots folder");
		} catch (err) {
			setSaveMsg("Error: " + err.message);
		} finally {
			setSaving(false);
		}
	}

	function handleDownload() {
		if (!capturedBlob) return;
		const tempUrl = URL.createObjectURL(capturedBlob);
		const a = document.createElement("a");
		a.href = tempUrl;
		a.download = dateFilename();
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		setTimeout(() => URL.revokeObjectURL(tempUrl), 2000);
	}

	function reset() {
		if (capturedUrl) URL.revokeObjectURL(capturedUrl);
		setCapturedBlob(null);
		setCapturedUrl(null);
		setSaveMsg(null);
		setCaptureError(null);
		setPhase("idle");
	}

	// ── Render: not available ─────────────────────────────────────────────────

	if (!available) {
		return (
			<div className="os-screenshot-status">
				<span className="os-screenshot-status-icon" aria-hidden="true">🖥️</span>
				<p className="os-screenshot-status-title">Screen capture not available</p>
				<p className="os-screenshot-status-hint">
					Your browser does not support screen capture. Try a modern desktop browser such as Chrome or Firefox.
				</p>
			</div>
		);
	}

	// ── Render: region selection ──────────────────────────────────────────────

	if (phase === "region-select" && regionImgUrl) {
		return (
			<div className="os-screenshot-root">
				<p className="os-screenshot-region-hint">Drag to select a region, then click Crop</p>
				<div
					className="os-screenshot-region-wrap"
				>
					<div
						className="os-screenshot-region-overlay"
						onPointerDown={onPointerDown}
						onPointerMove={onPointerMove}
						onPointerUp={onPointerUp}
						style={{ touchAction: "none", userSelect: "none" }}
					>
						<img
							className="os-screenshot-region-img"
							src={regionImgUrl}
							alt="Captured frame — drag to select a region"
							draggable={false}
						/>
						{selFrac && selFrac.w > 0 && selFrac.h > 0 && (
							<div
								className="os-screenshot-region-sel"
								style={{
									left: (selFrac.x * 100) + "%",
									top: (selFrac.y * 100) + "%",
									width: (selFrac.w * 100) + "%",
									height: (selFrac.h * 100) + "%",
								}}
								aria-hidden="true"
							/>
						)}
					</div>
				</div>
				<div className="os-screenshot-actions">
					<button
						className="os-screenshot-btn os-screenshot-btn-primary"
						onClick={confirmRegion}
						disabled={!selFrac || selFrac.w < 0.005 || selFrac.h < 0.005}
					>
						Crop
					</button>
					<button className="os-screenshot-btn" onClick={cancelRegion}>
						Cancel
					</button>
				</div>
			</div>
		);
	}

	// ── Render: preview ───────────────────────────────────────────────────────

	if (phase === "preview" && capturedBlob && capturedUrl) {
		return (
			<div className="os-screenshot-root">
				<div className="os-screenshot-preview-wrap">
					<img
						className="os-screenshot-preview-img"
						src={capturedUrl}
						alt="Screenshot preview"
					/>
				</div>
				<div className="os-screenshot-actions">
					{saveMsg && (
						<p className="os-screenshot-save-msg">{saveMsg}</p>
					)}
					<button
						className="os-screenshot-btn os-screenshot-btn-primary"
						onClick={handleSave}
						disabled={saving}
					>
						{saving ? "Saving…" : "Save"}
					</button>
					<button className="os-screenshot-btn" onClick={handleDownload}>
						Download
					</button>
					<button className="os-screenshot-btn" onClick={reset}>
						New Screenshot
					</button>
				</div>
			</div>
		);
	}

	// ── Render: idle / mode selector ──────────────────────────────────────────

	return (
		<div className="os-screenshot-root">
			<div className="os-screenshot-mode-group" role="group" aria-label="Capture mode">
				{[
					{ id: "fullscreen", label: "Full Screen" },
					{ id: "window",     label: "Window" },
					{ id: "region",     label: "Region" },
				].map(m => (
					<button
						key={m.id}
						className={"os-screenshot-mode-btn" + (mode === m.id ? " os-screenshot-mode-active" : "")}
						onClick={() => setMode(m.id)}
						aria-pressed={mode === m.id}
					>
						{m.label}
					</button>
				))}
			</div>
			{mode === "window" && (
				<p className="os-screenshot-mode-hint">
					Your browser will show a prompt — pick the window to capture.
				</p>
			)}
			{mode === "region" && (
				<p className="os-screenshot-mode-hint">
					A preview of the capture will appear; drag to crop the area you want.
				</p>
			)}
			{captureError && (
				<p className="os-screenshot-error" role="alert">{captureError}</p>
			)}
			<button
				className="os-screenshot-capture-btn"
				onClick={handleCapture}
				disabled={phase === "capturing"}
			>
				{phase === "capturing" ? "Capturing…" : "Take Screenshot"}
			</button>
		</div>
	);
}
