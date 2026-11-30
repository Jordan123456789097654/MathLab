import { useState, useEffect, useRef, useCallback } from "react";
import "./camera.css";

// ── Constants ────────────────────────────────────────────────────────────────

const FILTERS = [
	{ id: "none",      label: "Normal",  css: "none" },
	{ id: "bw",        label: "B&W",     css: "grayscale(1)" },
	{ id: "sepia",     label: "Sepia",   css: "sepia(0.85)" },
	{ id: "vivid",     label: "Vivid",   css: "saturate(2.2) contrast(1.1)" },
	{ id: "cool",      label: "Cool",    css: "hue-rotate(30deg) saturate(1.3)" },
	{ id: "warm",      label: "Warm",    css: "sepia(0.3) saturate(1.6) hue-rotate(-20deg)" },
	{ id: "fade",      label: "Fade",    css: "contrast(0.75) brightness(1.1) saturate(0.6)" },
	{ id: "invert",    label: "Invert",  css: "invert(1)" },
];

const VIDEO_MIME =
	typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.("video/mp4")
		? "video/mp4"
		: "video/webm";
const VIDEO_EXT = VIDEO_MIME === "video/mp4" ? "mp4" : "webm";
const MAX_RECORD_SECS = 120;

// ── Helpers ──────────────────────────────────────────────────────────────────

function dateFilename(ext) {
	const now = new Date();
	const p = n => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}.${p(now.getMinutes())}.${ext}`;
}

function fmtTime(secs) {
	const m = Math.floor(secs / 60);
	const s = secs % 60;
	return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ── App ──────────────────────────────────────────────────────────────────────

export default function CameraApp({ windowId, props }) {
	// camera state
	const [permission, setPermission] = useState("unknown"); // unknown | requesting | granted | denied | unsupported
	const [mode, setMode] = useState("photo"); // photo | video
	const [filter, setFilter] = useState("none");
	const [showGrid, setShowGrid] = useState(false);
	const [timer, setTimer] = useState(0); // 0 | 3 | 10
	const [countdown, setCountdown] = useState(0);

	// recording state
	const [recording, setRecording] = useState(false);
	const [recordSecs, setRecordSecs] = useState(0);

	// capture/preview state
	const [capturedBlob, setCapturedBlob] = useState(null);
	const [capturedUrl, setCapturedUrl] = useState(null);
	const [capturedType, setCapturedType] = useState(null); // "photo" | "video"

	// save state
	const [saving, setSaving] = useState(false);
	const [saveMsg, setSaveMsg] = useState(null); // null | string

	// refs
	const videoRef = useRef(null);
	const streamRef = useRef(null);
	const recorderRef = useRef(null);
	const chunksRef = useRef([]);
	const countdownHandleRef = useRef(null);
	const recordIntervalRef = useRef(null);
	// track whether we are in preview so mode-change effect doesn't restart camera
	const inPreviewRef = useRef(false);

	// ── Stream lifecycle ─────────────────────────────────────────────────────

	const stopStream = useCallback(() => {
		if (streamRef.current) {
			streamRef.current.getTracks().forEach(t => t.stop());
			streamRef.current = null;
		}
	}, []);

	const startStream = useCallback(async (requestedMode) => {
		if (!navigator.mediaDevices?.getUserMedia) {
			setPermission("unsupported");
			return;
		}
		setPermission("requesting");
		try {
			const constraints = {
				video: { facingMode: "user" },
				audio: requestedMode === "video",
			};
			const stream = await navigator.mediaDevices.getUserMedia(constraints);
			streamRef.current = stream;
			if (videoRef.current) {
				videoRef.current.srcObject = stream;
			}
			setPermission("granted");
		} catch (err) {
			// NotAllowedError, PermissionDeniedError, NotFoundError, etc.
			if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
				setPermission("unsupported");
			} else {
				setPermission("denied");
			}
		}
	}, []);

	// Start stream on mount; clean up on unmount
	useEffect(() => {
		startStream("photo");
		return () => {
			stopStream();
			clearTimeout(countdownHandleRef.current);
			clearInterval(recordIntervalRef.current);
		};
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	// When stream starts, attach to the video element
	useEffect(() => {
		if (permission === "granted" && streamRef.current && videoRef.current) {
			videoRef.current.srcObject = streamRef.current;
		}
	}, [permission]);

	// When mode changes restart the stream with the right audio track (unless in preview)
	useEffect(() => {
		if (inPreviewRef.current) return;
		if (permission === "granted" || permission === "requesting") {
			stopStream();
			startStream(mode);
		}
	}, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

	// ── Capture logic ────────────────────────────────────────────────────────

	function enterPreview(blob, url, type) {
		inPreviewRef.current = true;
		stopStream();
		setCapturedBlob(blob);
		setCapturedUrl(url);
		setCapturedType(type);
	}

	function capturePhoto() {
		const video = videoRef.current;
		if (!video) return;
		const w = video.videoWidth || 1280;
		const h = video.videoHeight || 720;
		const canvas = document.createElement("canvas");
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext("2d");
		const filterCss = FILTERS.find(f => f.id === filter)?.css ?? "none";
		if (filterCss !== "none") {
			ctx.filter = filterCss;
		}
		ctx.drawImage(video, 0, 0, w, h);
		canvas.toBlob(blob => {
			if (!blob) return;
			const url = URL.createObjectURL(blob);
			enterPreview(blob, url, "photo");
		}, "image/jpeg", 0.92);
	}

	function startRecording() {
		if (!streamRef.current) return;
		chunksRef.current = [];
		let recorder;
		try {
			recorder = new MediaRecorder(streamRef.current, { mimeType: VIDEO_MIME });
		} catch {
			recorder = new MediaRecorder(streamRef.current);
		}
		recorderRef.current = recorder;
		recorder.ondataavailable = e => {
			if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
		};
		recorder.onstop = () => {
			const blob = new Blob(chunksRef.current, { type: VIDEO_MIME });
			const url = URL.createObjectURL(blob);
			enterPreview(blob, url, "video");
			setRecording(false);
			setRecordSecs(0);
		};
		recorder.start(100);
		setRecording(true);
		setRecordSecs(0);
		let elapsed = 0;
		recordIntervalRef.current = setInterval(() => {
			elapsed++;
			setRecordSecs(elapsed);
			if (elapsed >= MAX_RECORD_SECS) {
				stopRecording();
			}
		}, 1000);
	}

	function stopRecording() {
		clearInterval(recordIntervalRef.current);
		if (recorderRef.current && recorderRef.current.state !== "inactive") {
			recorderRef.current.stop();
		}
	}

	function doCapture() {
		if (mode === "photo") {
			capturePhoto();
		} else if (recording) {
			stopRecording();
		} else {
			startRecording();
		}
	}

	function triggerCapture() {
		if (countdown > 0) {
			// cancel running countdown
			clearTimeout(countdownHandleRef.current);
			setCountdown(0);
			return;
		}
		if (timer > 0 && !recording) {
			let n = timer;
			setCountdown(n);
			const tick = () => {
				n--;
				if (n <= 0) {
					setCountdown(0);
					doCapture();
				} else {
					setCountdown(n);
					countdownHandleRef.current = setTimeout(tick, 1000);
				}
			};
			countdownHandleRef.current = setTimeout(tick, 1000);
		} else {
			doCapture();
		}
	}

	// ── Save / Download / Discard ────────────────────────────────────────────

	async function findOrCreateCameraFolder() {
		const listRes = await fetch("/api/files/list?folder=root", { credentials: "include" });
		if (!listRes.ok) throw new Error("Could not list files");
		const data = await listRes.json();
		const folder = (data.items ?? []).find(it => it.type === "folder" && it.name === "Camera");
		if (folder) return folder.id;
		const createRes = await fetch("/api/files/folder", {
			method: "POST",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "Camera", parent: null }),
		});
		if (!createRes.ok) throw new Error("Could not create Camera folder");
		const created = await createRes.json();
		return created.item.id;
	}

	async function handleSave() {
		if (!capturedBlob) return;
		setSaving(true);
		setSaveMsg(null);
		try {
			const folderId = await findOrCreateCameraFolder();
			const ext = capturedType === "photo" ? "jpg" : VIDEO_EXT;
			const filename = dateFilename(ext);
			const mime = capturedType === "photo" ? "image/jpeg" : VIDEO_MIME;
			const uploadUrl =
				"/api/files/upload" +
				"?parent=" + encodeURIComponent(folderId) +
				"&name=" + encodeURIComponent(filename);
			const res = await fetch(uploadUrl, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": mime },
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
			setSaveMsg("Saved to Camera folder");
		} catch (err) {
			setSaveMsg("Error: " + err.message);
		} finally {
			setSaving(false);
		}
	}

	function handleDownload() {
		if (!capturedBlob) return;
		// Create a fresh object URL for the download so we can revoke it independently
		const tempUrl = URL.createObjectURL(capturedBlob);
		const ext = capturedType === "photo" ? "jpg" : VIDEO_EXT;
		const a = document.createElement("a");
		a.href = tempUrl;
		a.download = dateFilename(ext);
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		// Revoke after a brief delay to let the browser initiate the download
		setTimeout(() => URL.revokeObjectURL(tempUrl), 2000);
	}

	function handleDiscard() {
		if (capturedUrl) URL.revokeObjectURL(capturedUrl);
		setCapturedBlob(null);
		setCapturedUrl(null);
		setCapturedType(null);
		setSaveMsg(null);
		setRecordSecs(0);
		setRecording(false);
		inPreviewRef.current = false;
		startStream(mode);
	}

	// ── Derived values ───────────────────────────────────────────────────────

	const filterCss = FILTERS.find(f => f.id === filter)?.css ?? "none";
	// Camera/mic is active when stream is live (not in preview, permission granted)
	const streamActive = permission === "granted" && !capturedBlob;

	// ── Render: unsupported ──────────────────────────────────────────────────

	if (permission === "unsupported") {
		return (
			<div className="os-camera-status-screen">
				<span className="os-camera-status-icon" aria-hidden="true">📷</span>
				<p className="os-camera-status-title">Camera not available</p>
				<p className="os-camera-status-hint">
					This browser or device does not support camera access.
				</p>
			</div>
		);
	}

	// ── Render: denied ───────────────────────────────────────────────────────

	if (permission === "denied") {
		return (
			<div className="os-camera-status-screen">
				<span className="os-camera-status-icon" aria-hidden="true">🚫</span>
				<p className="os-camera-status-title">Camera permission denied</p>
				<p className="os-camera-status-hint">
					Allow camera access in your browser settings, then try again.
				</p>
				<button className="os-camera-btn" onClick={() => startStream(mode)}>
					Try again
				</button>
			</div>
		);
	}

	// ── Render: captured preview ─────────────────────────────────────────────

	if (capturedBlob && capturedUrl) {
		return (
			<div className="os-camera-root">
				<div className="os-camera-preview-wrap">
					{capturedType === "photo" ? (
						<img
							className="os-camera-preview-media"
							src={capturedUrl}
							alt="Captured photo"
							style={{ filter: filterCss }}
						/>
					) : (
						<video
							className="os-camera-preview-media"
							src={capturedUrl}
							controls
							playsInline
						/>
					)}
				</div>
				<div className="os-camera-preview-actions">
					{saveMsg && (
						<p className="os-camera-save-msg">{saveMsg}</p>
					)}
					<button
						className="os-camera-btn os-camera-btn-primary"
						onClick={handleSave}
						disabled={saving}
					>
						{saving ? "Saving…" : "Save"}
					</button>
					<button className="os-camera-btn" onClick={handleDownload}>
						Download
					</button>
					<button className="os-camera-btn os-camera-btn-danger" onClick={handleDiscard}>
						Discard
					</button>
				</div>
			</div>
		);
	}

	// ── Render: live viewfinder ──────────────────────────────────────────────

	return (
		<div className="os-camera-root">
			{/* Viewfinder area */}
			<div className="os-camera-viewfinder">
				{permission === "requesting" && (
					<div className="os-camera-requesting">
						Requesting camera access…
					</div>
				)}
				<video
					ref={videoRef}
					className="os-camera-video"
					autoPlay
					playsInline
					muted
					style={{ filter: filterCss }}
				/>
				{showGrid && (
					<div className="os-camera-grid" aria-hidden="true">
						<div className="os-camera-grid-h" style={{ top: "33.33%" }} />
						<div className="os-camera-grid-h" style={{ top: "66.66%" }} />
						<div className="os-camera-grid-v" style={{ left: "33.33%" }} />
						<div className="os-camera-grid-v" style={{ left: "66.66%" }} />
					</div>
				)}
				{countdown > 0 && (
					<div className="os-camera-countdown" aria-live="polite">
						{countdown}
					</div>
				)}
				{recording && (
					<div className="os-camera-rec-badge">
						<span className="os-camera-rec-dot" aria-hidden="true" />
						{fmtTime(recordSecs)} / {fmtTime(MAX_RECORD_SECS)}
					</div>
				)}
				{/* Red active indicator shown in the top-right of the viewfinder,
				    indicating the camera/mic is live (serves as the "window title" indicator
				    since no setTitle API is available yet). */}
				{streamActive && (
					<div className="os-camera-live-badge" title={mode === "video" ? "Camera and microphone active" : "Camera active"}>
						<span className="os-camera-live-dot" aria-hidden="true" />
						<span>{mode === "video" ? "CAM + MIC" : "CAM"}</span>
					</div>
				)}
			</div>

			{/* Controls */}
			<div className="os-camera-controls">
				{/* Mode toggle */}
				<div className="os-camera-mode-row">
					<button
						className={"os-camera-mode-btn" + (mode === "photo" ? " os-camera-mode-active" : "")}
						onClick={() => !recording && setMode("photo")}
						disabled={recording}
						aria-pressed={mode === "photo"}
					>
						Photo
					</button>
					<button
						className={"os-camera-mode-btn" + (mode === "video" ? " os-camera-mode-active" : "")}
						onClick={() => !recording && setMode("video")}
						disabled={recording}
						aria-pressed={mode === "video"}
					>
						Video
					</button>
				</div>

				{/* Options: timer + grid */}
				<div className="os-camera-options-row">
					<div className="os-camera-option-group">
						<span className="os-camera-option-label">Timer</span>
						{[0, 3, 10].map(t => (
							<button
								key={t}
								className={"os-camera-opt-btn" + (timer === t ? " os-camera-opt-active" : "")}
								onClick={() => setTimer(t)}
								disabled={recording}
								aria-pressed={timer === t}
							>
								{t === 0 ? "Off" : `${t}s`}
							</button>
						))}
					</div>
					<div className="os-camera-option-group">
						<button
							className={"os-camera-opt-btn" + (showGrid ? " os-camera-opt-active" : "")}
							onClick={() => setShowGrid(g => !g)}
							aria-pressed={showGrid}
						>
							Grid
						</button>
					</div>
				</div>

				{/* Colour filters */}
				<div className="os-camera-filters-row" role="group" aria-label="Colour filters">
					{FILTERS.map(f => (
						<button
							key={f.id}
							className={"os-camera-filter-btn" + (filter === f.id ? " os-camera-filter-active" : "")}
							onClick={() => setFilter(f.id)}
							aria-pressed={filter === f.id}
							title={f.label}
						>
							<span
								className="os-camera-filter-swatch"
								style={{ filter: f.css === "none" ? undefined : f.css }}
								aria-hidden="true"
							/>
							<span className="os-camera-filter-label">{f.label}</span>
						</button>
					))}
				</div>

				{/* Capture button */}
				<div className="os-camera-capture-row">
					{countdown > 0 ? (
						<button
							className="os-camera-btn os-camera-cancel-btn"
							onClick={triggerCapture}
						>
							Cancel ({countdown})
						</button>
					) : (
						<button
							className={
								"os-camera-shutter" +
								(recording ? " os-camera-shutter-stop" : "") +
								(mode === "video" && !recording ? " os-camera-shutter-rec" : "")
							}
							onClick={triggerCapture}
							disabled={permission !== "granted"}
							aria-label={
								mode === "photo"
									? "Take photo"
									: recording
										? "Stop recording"
										: "Start recording"
							}
						>
							{mode === "photo" ? (
								<span className="os-camera-shutter-inner" aria-hidden="true" />
							) : recording ? (
								<span className="os-camera-stop-inner" aria-hidden="true" />
							) : (
								<span className="os-camera-rec-inner" aria-hidden="true" />
							)}
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
