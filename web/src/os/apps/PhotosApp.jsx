import { useState, useEffect, useRef } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import "./photos.css";

// ── Helpers ───────────────────────────────────────────────────────────────────

function isVideo(item) {
	return (
		(item.mime && item.mime.startsWith("video/")) ||
		/\.(mp4|webm|mov|avi|mkv)$/i.test(item.name)
	);
}

// ── App ───────────────────────────────────────────────────────────────────────

export default function PhotosApp({ windowId, props }) {
	// phase: loading | error | empty | gallery | viewer
	const [phase, setPhase] = useState("loading");
	const [items, setItems] = useState([]);
	const [loadError, setLoadError] = useState(null);
	const [viewIndex, setViewIndex] = useState(0);
	const [urls, setUrls] = useState({}); // id -> object URL
	const [deleting, setDeleting] = useState(false);

	// Keep a ref-mirror of urls so cleanup in useEffect can see the latest map
	const urlsRef = useRef({});

	// ── Load Camera folder ────────────────────────────────────────────────────

	useEffect(() => {
		let cancelled = false;

		async function load() {
			try {
				const listRes = await fetch("/api/files/list?folder=root", { credentials: "include" });
				if (!listRes.ok) throw new Error("Could not list folders");
				const rootData = await listRes.json();
				const cameraFolder = (rootData.items ?? []).find(
					it => it.type === "folder" && it.name === "Camera"
				);
				if (!cameraFolder) {
					if (!cancelled) setPhase("empty");
					return;
				}
				const folderRes = await fetch(
					"/api/files/list?folder=" + encodeURIComponent(cameraFolder.id),
					{ credentials: "include" }
				);
				if (!folderRes.ok) throw new Error("Could not list Camera folder");
				const folderData = await folderRes.json();
				const files = (folderData.items ?? []).filter(it => it.type === "file");
				if (!cancelled) {
					if (files.length === 0) {
						setPhase("empty");
					} else {
						setItems(files);
						setPhase("gallery");
					}
				}
			} catch (err) {
				if (!cancelled) {
					setLoadError(err.message);
					setPhase("error");
				}
			}
		}

		load();

		return () => {
			cancelled = true;
			// Revoke all object URLs on unmount
			Object.values(urlsRef.current).forEach(u => URL.revokeObjectURL(u));
			urlsRef.current = {};
		};
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	// ── Load item URLs ────────────────────────────────────────────────────────

	useEffect(() => {
		if (phase !== "gallery" && phase !== "viewer") return;
		let cancelled = false;

		for (const item of items) {
			if (urlsRef.current[item.id]) continue;
			const id = item.id;
			fetch("/api/files/item/" + encodeURIComponent(id), { credentials: "include" })
				.then(res => {
					if (!res.ok) throw new Error("Failed to load item");
					return res.blob();
				})
				.then(blob => {
					if (cancelled) return;
					const url = URL.createObjectURL(blob);
					urlsRef.current[id] = url;
					setUrls(prev => ({ ...prev, [id]: url }));
				})
				.catch(() => { /* skip failed items silently */ });
		}

		return () => {
			cancelled = true;
		};
	}, [phase, items]);

	// ── Actions ───────────────────────────────────────────────────────────────

	function openViewer(index) {
		setViewIndex(index);
		setPhase("viewer");
	}

	function closeViewer() {
		setPhase("gallery");
	}

	function prevItem() {
		setViewIndex(i => Math.max(0, i - 1));
	}

	function nextItem() {
		setViewIndex(i => Math.min(items.length - 1, i + 1));
	}

	function handleDownload() {
		const item = items[viewIndex];
		if (!item) return;
		const url = urlsRef.current[item.id];
		if (!url) return;
		const a = document.createElement("a");
		a.href = url;
		a.download = item.name;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
	}

	async function handleDelete() {
		if (deleting) return;
		const item = items[viewIndex];
		if (!item) return;
		setDeleting(true);
		try {
			const res = await fetch(
				"/api/files/item/" + encodeURIComponent(item.id),
				{ method: "DELETE", credentials: "include" }
			);
			if (!res.ok) throw new Error("Delete failed");

			// Revoke and remove the cached URL for this item
			const url = urlsRef.current[item.id];
			if (url) {
				URL.revokeObjectURL(url);
				delete urlsRef.current[item.id];
			}

			const newItems = items.filter((_, i) => i !== viewIndex);

			setUrls(prev => {
				const next = { ...prev };
				delete next[item.id];
				return next;
			});

			if (newItems.length === 0) {
				setItems([]);
				setPhase("empty");
			} else {
				setItems(newItems);
				setViewIndex(Math.min(viewIndex, newItems.length - 1));
			}
		} catch {
			// Ignore — UI stays open so user can try again
		} finally {
			setDeleting(false);
		}
	}

	// ── Renders ───────────────────────────────────────────────────────────────

	if (phase === "loading") {
		return (
			<div className="os-photos-status">
				<p className="os-photos-status-text">Loading…</p>
			</div>
		);
	}

	if (phase === "error") {
		return (
			<div className="os-photos-status">
				<p className="os-photos-status-text os-photos-status-error">{loadError}</p>
			</div>
		);
	}

	if (phase === "empty") {
		return (
			<div className="os-photos-status">
				<span className="os-photos-empty-icon" aria-hidden="true">📷</span>
				<p className="os-photos-empty-title">No photos yet</p>
				<p className="os-photos-empty-hint">
					Photos and videos captured in the Camera app will appear here.
				</p>
			</div>
		);
	}

	// ── Viewer ────────────────────────────────────────────────────────────────

	if (phase === "viewer") {
		const item = items[viewIndex];
		const url = item ? urls[item.id] : null;
		const video = item ? isVideo(item) : false;

		return (
			<div className="os-photos-root">
				<div className="os-photos-viewer-toolbar">
					<button
						className="os-photos-back-btn"
						onClick={closeViewer}
						aria-label="Back to gallery"
					>
						<Icon name="back" size={16} /> Gallery
					</button>
					<span className="os-photos-viewer-name">{item ? item.name : ""}</span>
					<div className="os-photos-viewer-btns">
						<button
							className="os-photos-btn"
							onClick={handleDownload}
							disabled={!url}
						>
							Download
						</button>
						<button
							className="os-photos-btn os-photos-btn-danger"
							onClick={handleDelete}
							disabled={deleting || !item}
						>
							{deleting ? "Deleting…" : "Delete"}
						</button>
					</div>
				</div>

				<div className="os-photos-viewer-media">
					{!url && (
						<p className="os-photos-viewer-loading">Loading…</p>
					)}
					{url && !video && (
						<img
							className="os-photos-viewer-img"
							src={url}
							alt={item ? item.name : "Photo"}
						/>
					)}
					{url && video && (
						<video
							className="os-photos-viewer-video"
							src={url}
							controls
							playsInline
						/>
					)}
				</div>

				<div className="os-photos-viewer-nav">
					<button
						className="os-photos-nav-btn"
						onClick={prevItem}
						disabled={viewIndex <= 0}
						aria-label="Previous photo"
					>
						‹
					</button>
					<span className="os-photos-nav-counter">
						{viewIndex + 1} / {items.length}
					</span>
					<button
						className="os-photos-nav-btn"
						onClick={nextItem}
						disabled={viewIndex >= items.length - 1}
						aria-label="Next photo"
					>
						›
					</button>
				</div>
			</div>
		);
	}

	// ── Gallery ───────────────────────────────────────────────────────────────

	return (
		<div className="os-photos-root">
			<div className="os-photos-grid">
				{items.map((item, index) => {
					const url = urls[item.id];
					const video = isVideo(item);
					return (
						<button
							key={item.id}
							className="os-photos-tile"
							onClick={() => openViewer(index)}
							aria-label={item.name}
						>
							<div className="os-photos-tile-media">
								{video ? (
									<>
										{url ? (
											<video
												className="os-photos-tile-video"
												src={url}
												muted
												playsInline
												aria-hidden="true"
											/>
										) : (
											<div className="os-photos-tile-placeholder" aria-hidden="true" />
										)}
										<span className="os-photos-tile-play" aria-hidden="true"><Icon name="play" size={20} /></span>
									</>
								) : (
									url ? (
										<img
											className="os-photos-tile-img"
											src={url}
											alt=""
											loading="lazy"
										/>
									) : (
										<div className="os-photos-tile-placeholder" aria-hidden="true" />
									)
								)}
							</div>
							<span className="os-photos-tile-name">{item.name}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}
