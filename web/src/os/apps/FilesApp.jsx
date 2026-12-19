import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons/OsIcon.jsx";
import { useWindows } from "../windows/WindowManager.jsx";
import "./files.css";

// ---- Helpers ----------------------------------------------------------------

function formatBytes(n) {
	if (n == null) return "—";
	if (n < 1024) return n + " B";
	if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
	if (n < 1073741824) return (n / 1048576).toFixed(1) + " MB";
	return (n / 1073741824).toFixed(2) + " GB";
}

function formatDate(ts) {
	if (!ts) return "—";
	return new Date(ts).toLocaleString();
}

function isReaderFile(item) {
	if (!item || item.type === "folder") return false;
	const name = (item.name || "").toLowerCase();
	const mime = (item.mime || "").toLowerCase();
	return (
		name.endsWith(".md") ||
		name.endsWith(".markdown") ||
		name.endsWith(".pdf") ||
		mime === "application/pdf" ||
		mime === "text/markdown"
	);
}

function fileIcon(item) {
	if (item.type === "folder") return <Icon name="folder" size={20} />;
	const m = item.mime ?? "";
	if (m.startsWith("image/")) return <Icon name="image" size={20} />;
	if (m.startsWith("video/")) return <Icon name="video" size={20} />;
	if (m.startsWith("audio/")) return <Icon name="music" size={20} />;
	if (m === "application/pdf") return <Icon name="file" size={20} />;
	if (m.startsWith("text/") || m === "application/json" || m === "application/javascript") return <Icon name="fileText" size={20} />;
	return <Icon name="attach" size={20} />;
}

function sortItems(items, sortBy, sortDir) {
	const arr = [...items];
	arr.sort((a, b) => {
		if (a.type === "folder" && b.type !== "folder") return -1;
		if (a.type !== "folder" && b.type === "folder") return 1;
		let cmp = 0;
		if (sortBy === "name") cmp = a.name.localeCompare(b.name);
		else if (sortBy === "date") cmp = (a.modifiedAt ?? 0) - (b.modifiedAt ?? 0);
		else if (sortBy === "size") cmp = (a.size ?? 0) - (b.size ?? 0);
		return sortDir === "asc" ? cmp : -cmp;
	});
	return arr;
}

async function apiFetch(path, opts) {
	const res = await fetch(path, opts);
	if (res.status === 507) {
		const err = new Error("Storage full — empty the trash or delete files to free up space.");
		err.code = 507;
		throw err;
	}
	if (!res.ok) {
		let msg = "Request failed (" + res.status + ")";
		try {
			const j = await res.json();
			if (j.error) msg = j.error;
		} catch {}
		throw new Error(msg);
	}
	return res;
}

async function apiJson(path, opts) {
	const res = await apiFetch(path, opts);
	return res.json();
}

// ---- Dialog -----------------------------------------------------------------

function Dialog({ title, onClose, children }) {
	return (
		<div
			className="os-files-dialog-overlay"
			onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
		>
			<div className="os-files-dialog" role="dialog" aria-modal="true" aria-label={title}>
				<div className="os-files-dialog-header">
					<span className="os-files-dialog-title">{title}</span>
					<button className="os-files-dialog-close" onClick={onClose} aria-label="Close"><Icon name="close" size={16} /></button>
				</div>
				<div className="os-files-dialog-body">{children}</div>
			</div>
		</div>
	);
}

// ---- File preview -----------------------------------------------------------

function FilePreview({ item, onClose }) {
	const [url, setUrl] = useState(null);
	const [text, setText] = useState(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(null);
	const urlRef = useRef(null);

	useEffect(() => {
		let alive = true;
		setLoading(true);
		setError(null);
		setUrl(null);
		setText(null);

		const m = item.mime ?? "";
		const isText =
			m.startsWith("text/") ||
			m === "application/json" ||
			m === "application/javascript" ||
			m === "application/xml";

		fetch("/api/files/item/" + item.id)
			.then((res) => {
				if (!res.ok) throw new Error("Failed to load file (" + res.status + ")");
				if (isText) {
					return res.text().then((t) => {
						if (alive) { setText(t); setLoading(false); }
					});
				}
				return res.blob().then((b) => {
					if (!alive) return;
					const u = URL.createObjectURL(b);
					urlRef.current = u;
					setUrl(u);
					setLoading(false);
				});
			})
			.catch((e) => {
				if (alive) { setError(e.message); setLoading(false); }
			});

		return () => {
			alive = false;
			if (urlRef.current) {
				URL.revokeObjectURL(urlRef.current);
				urlRef.current = null;
			}
		};
	}, [item.id, item.mime]);

	const m = item.mime ?? "";
	const isImage = m.startsWith("image/");
	const isVideo = m.startsWith("video/");
	const isAudio = m.startsWith("audio/");
	const isPdf = m === "application/pdf";
	const isText =
		m.startsWith("text/") ||
		m === "application/json" ||
		m === "application/javascript" ||
		m === "application/xml";

	function handleDownload() {
		fetch("/api/files/item/" + item.id)
			.then((r) => {
				if (!r.ok) throw new Error("Download failed (" + r.status + ")");
				return r.blob();
			})
			.then((b) => {
				const u = URL.createObjectURL(b);
				const a = document.createElement("a");
				a.href = u;
				a.download = item.name;
				a.click();
				setTimeout(() => URL.revokeObjectURL(u), 10000);
			})
			.catch((e) => setError(e.message));
	}

	return (
		<Dialog title={item.name} onClose={onClose}>
			<div className="os-files-preview">
				{loading && <div className="os-files-preview-loading">Loading…</div>}
				{error && <div className="os-files-preview-error">{error}</div>}
				{!loading && !error && isImage && url && (
					<img src={url} alt={item.name} className="os-files-preview-image" />
				)}
				{!loading && !error && isVideo && url && (
					<video src={url} controls className="os-files-preview-video" />
				)}
				{!loading && !error && isAudio && url && (
					<audio src={url} controls className="os-files-preview-audio" />
				)}
				{!loading && !error && isPdf && url && (
					<embed src={url} type="application/pdf" className="os-files-preview-pdf" />
				)}
				{!loading && !error && isText && text !== null && (
					<pre className="os-files-preview-text">{text}</pre>
				)}
				{!loading && !error && !isImage && !isVideo && !isAudio && !isPdf && !isText && (
					<div className="os-files-preview-download">
						<div className="os-files-preview-download-icon">{fileIcon(item)}</div>
						<div className="os-files-preview-download-name">{item.name}</div>
						<button className="os-files-btn os-files-btn-primary" onClick={handleDownload}>
							Download
						</button>
					</div>
				)}
			</div>
		</Dialog>
	);
}

// ---- VersionHistory ---------------------------------------------------------

function VersionHistory({ item, onClose }) {
	const [versions, setVersions] = useState(null);
	const [error, setError] = useState(null);
	const [restoring, setRestoring] = useState(null);

	useEffect(() => {
		apiJson("/api/files/item/" + item.id + "/versions")
			.then((data) => setVersions(Array.isArray(data) ? data : []))
			.catch((e) => setError(e.message));
	}, [item.id]);

	async function restore(v) {
		setRestoring(v);
		setError(null);
		try {
			await apiJson("/api/files/item/" + item.id + "/versions/" + v + "/restore", {
				method: "POST",
			});
			onClose(true);
		} catch (e) {
			setError(e.message);
		} finally {
			setRestoring(null);
		}
	}

	return (
		<Dialog title={"Version history — " + item.name} onClose={() => onClose(false)}>
			{error && <div className="os-files-error">{error}</div>}
			{versions === null && !error && <div className="os-files-preview-loading">Loading…</div>}
			{versions && versions.length === 0 && (
				<div className="os-files-empty">No previous versions saved yet.</div>
			)}
			{versions && versions.length > 0 && (
				<table className="os-files-versions-table">
					<thead>
						<tr>
							<th>Version</th>
							<th>Date</th>
							<th>Size</th>
							<th></th>
						</tr>
					</thead>
					<tbody>
						{versions.map((v, i) => {
							const vNum = v.v ?? i + 1;
							return (
								<tr key={vNum}>
									<td>{"v" + vNum}</td>
									<td>{formatDate(v.createdAt)}</td>
									<td>{formatBytes(v.size)}</td>
									<td>
										<button
											className="os-files-btn os-files-btn-sm"
											disabled={restoring === vNum}
											onClick={() => restore(vNum)}
										>
											{restoring === vNum ? "Restoring…" : "Restore"}
										</button>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			)}
		</Dialog>
	);
}

// ---- ContextMenu ------------------------------------------------------------

function ContextMenu({ x, y, items, onClose }) {
	const ref = useRef(null);
	const [pos, setPos] = useState({ left: x, top: y });

	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const rect = el.getBoundingClientRect();
		const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
		const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
		setPos({ left, top });
	}, [x, y, items]);

	useEffect(() => {
		function handler(e) {
			if (ref.current && !ref.current.contains(e.target)) onClose();
		}
		document.addEventListener("mousedown", handler);
		return () => document.removeEventListener("mousedown", handler);
	}, [onClose]);

	return createPortal(
		<ul
			ref={ref}
			className="os-files-ctxmenu"
			style={{ left: pos.left, top: pos.top }}
			role="menu"
		>
			{items.map((item, i) =>
				item === "sep" ? (
					<li key={i} className="os-files-ctxmenu-sep" role="separator" />
				) : (
					<li
						key={i}
						className={"os-files-ctxmenu-item" + (item.danger ? " os-files-ctxmenu-danger" : "")}
						role="menuitem"
						tabIndex={0}
						onClick={() => { onClose(); item.action(); }}
						onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { onClose(); item.action(); } }}
					>
						{item.label}
					</li>
				)
			)}
		</ul>,
		document.body
	);
}

// ---- Main app ---------------------------------------------------------------

export default function FilesApp({ windowId, props }) {
	const { openApp } = useWindows();
	const [folder, setFolder] = useState("root");
	const [path, setPath] = useState([]); // array of { id, name }
	const [items, setItems] = useState([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState(null);
	const [view, setView] = useState("grid"); // "grid" | "list"
	const [sortBy, setSortBy] = useState("name");
	const [sortDir, setSortDir] = useState("asc");
	const [search, setSearch] = useState("");
	const [showTrash, setShowTrash] = useState(false);
	const [showShared, setShowShared] = useState(false);
	const [trashItems, setTrashItems] = useState([]);
	const [sharedItems, setSharedItems] = useState([]);
	const [usage, setUsage] = useState(null);
	const [dragging, setDragging] = useState(false);
	const [uploading, setUploading] = useState(false);
	const [busy, setBusy] = useState(false);

	// Dialogs
	const [newFolderOpen, setNewFolderOpen] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [renameTarget, setRenameTarget] = useState(null);
	const [renameName, setRenameName] = useState("");
	const [shareTarget, setShareTarget] = useState(null);
	const [shareUsername, setShareUsername] = useState("");
	const [shareStatus, setShareStatus] = useState("");
	const [linkTarget, setLinkTarget] = useState(null);
	const [linkUrl, setLinkUrl] = useState(null);
	const [linkCopied, setLinkCopied] = useState(false);
	const [linkLoading, setLinkLoading] = useState(false);
	const [moveTarget, setMoveTarget] = useState(null);
	const [moveFolder, setMoveFolder] = useState("root");
	const [previewItem, setPreviewItem] = useState(null);
	const [versionsItem, setVersionsItem] = useState(null);
	const [ctxMenu, setCtxMenu] = useState(null);
	const [emptyTrashConfirm, setEmptyTrashConfirm] = useState(false);
	const [deleteForeverTarget, setDeleteForeverTarget] = useState(null);

	const fileInputRef = useRef(null);
	const dropRef = useRef(null);

	// ---- Data loading ----

	const loadItems = useCallback(async (folderId) => {
		setLoading(true);
		setError(null);
		try {
			const data = await apiJson("/api/files/list?folder=" + (folderId ?? "root"));
			setItems(data.items ?? []);
		} catch (e) {
			setError(e.message);
		} finally {
			setLoading(false);
		}
	}, []);

	const loadUsage = useCallback(async () => {
		try {
			const data = await apiJson("/api/files/usage");
			setUsage(data);
		} catch {}
	}, []);

	const loadTrash = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const data = await apiJson("/api/files/trash");
			const arr = Array.isArray(data) ? data : (data.items ?? []);
			setTrashItems(arr);
		} catch (e) {
			setError(e.message);
		} finally {
			setLoading(false);
		}
	}, []);

	const loadSharedWithMe = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const data = await apiJson("/api/files/shared-with-me");
			const arr = Array.isArray(data) ? data : (data.items ?? []);
			setSharedItems(arr);
		} catch (e) {
			setError(e.message);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (showTrash) {
			loadTrash();
		} else if (showShared) {
			loadSharedWithMe();
		} else {
			loadItems(folder);
			// Keep trash count badge in sync
			apiJson("/api/files/trash")
				.then((d) => setTrashItems(Array.isArray(d) ? d : (d.items ?? [])))
				.catch(() => {});
		}
		loadUsage();
	}, [folder, showTrash, showShared, loadItems, loadTrash, loadSharedWithMe, loadUsage]);

	// ---- Navigation ----

	function navigate(item) {
		if (item.type !== "folder") return;
		setShowShared(false);
		setPath((p) => [...p, { id: item.id, name: item.name }]);
		setFolder(item.id);
		setSearch("");
	}

	function navigateTo(idx) {
		if (idx < 0) {
			setPath([]);
			setFolder("root");
		} else {
			const p = path.slice(0, idx + 1);
			setPath(p);
			setFolder(p[p.length - 1].id);
		}
		setSearch("");
	}

	// ---- Actions ----

	async function createFolder() {
		if (!newFolderName.trim()) return;
		setBusy(true);
		setError(null);
		try {
			await apiJson("/api/files/folder", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: newFolderName.trim(), parent: folder }),
			});
			setNewFolderOpen(false);
			setNewFolderName("");
			await loadItems(folder);
			await loadUsage();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	async function uploadFiles(files) {
		setUploading(true);
		setError(null);
		const errs = [];
		for (const f of files) {
			try {
				const params = new URLSearchParams({ parent: folder, name: f.name });
				await apiFetch("/api/files/upload?" + params.toString(), {
					method: "POST",
					headers: { "Content-Type": f.type || "application/octet-stream" },
					body: f,
				});
			} catch (e) {
				errs.push(`${f.name}: ${e.message}`);
			}
		}
		await loadItems(folder);
		await loadUsage();
		if (errs.length > 0) setError(errs.join(" • "));
		setUploading(false);
	}

	async function doRename() {
		if (!renameName.trim()) return;
		setBusy(true);
		setError(null);
		try {
			await apiJson("/api/files/item/" + renameTarget.id, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: renameName.trim() }),
			});
			setRenameTarget(null);
			await loadItems(folder);
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	async function doMove() {
		setBusy(true);
		setError(null);
		try {
			await apiJson("/api/files/item/" + moveTarget.id, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ parent: moveFolder }),
			});
			setMoveTarget(null);
			await loadItems(folder);
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	async function doTrash(item) {
		setError(null);
		try {
			await apiFetch("/api/files/item/" + item.id, { method: "DELETE" });
			await loadItems(folder);
			apiJson("/api/files/trash")
				.then((d) => setTrashItems(Array.isArray(d) ? d : (d.items ?? [])))
				.catch(() => {});
			await loadUsage();
		} catch (e) {
			setError(e.message);
		}
	}

	async function doRestore(item) {
		setError(null);
		try {
			try {
				await apiJson("/api/files/item/" + item.id + "/restore", { method: "POST" });
			} catch {
				await apiJson("/api/files/restore/" + item.id, { method: "POST" });
			}
			await loadTrash();
			await loadUsage();
		} catch (e) {
			setError(e.message);
		}
	}

	async function doDeleteForever(item) {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch("/api/files/trash/" + item.id, { method: "DELETE" });
			if (res.status === 404 || res.status === 405) {
				if (trashItems.length <= 1) {
					await apiJson("/api/files/trash/empty", { method: "POST" });
				} else {
					throw new Error("Single-item permanent delete is not supported by this server — use Empty trash.");
				}
			} else if (!res.ok) {
				let msg = "Delete failed (" + res.status + ")";
				try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
				throw new Error(msg);
			}
			setDeleteForeverTarget(null);
			await loadTrash();
			await loadUsage();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	async function doEmptyTrash() {
		setBusy(true);
		setError(null);
		try {
			await apiJson("/api/files/trash/empty", { method: "POST" });
			setEmptyTrashConfirm(false);
			await loadTrash();
			await loadUsage();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	function openShareModal(item) {
		setShareTarget(item);
		setShareUsername("");
		setShareStatus("");
		setLinkUrl(null);
		setLinkCopied(false);
	}

	async function doShare() {
		if (!shareUsername.trim()) return;
		setBusy(true);
		setError(null);
		setShareStatus("");
		try {
			await apiJson("/api/files/item/" + shareTarget.id + "/share", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: shareUsername.trim() }),
			});
			setShareStatus("Shared with " + shareUsername.trim());
			setShareUsername("");
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	async function generateShareLink(item) {
		setError(null);
		setLinkLoading(true);
		setLinkCopied(false);
		try {
			let data;
			try {
				data = await apiJson("/api/files/item/" + item.id + "/share-link", { method: "POST" });
			} catch {
				data = await apiJson("/api/files/item/" + item.id + "/link", { method: "POST" });
			}
			const rawUrl = data.url || data.shareUrl || (data.token ? `${window.location.origin}/share/${data.token}` : "");
			setLinkUrl(rawUrl);
		} catch (e) {
			setError(e.message);
		} finally {
			setLinkLoading(false);
		}
	}

	async function doCreateLink(item) {
		setLinkTarget(item);
		setLinkUrl(null);
		await generateShareLink(item);
	}

	function copyLink() {
		if (!linkUrl) return;
		navigator.clipboard.writeText(linkUrl).then(() => {
			setLinkCopied(true);
			setTimeout(() => setLinkCopied(false), 2000);
		}).catch(() => {});
	}

	// ---- Drag and drop ----

	function onDragOver(e) {
		if (showTrash) return;
		e.preventDefault();
		setDragging(true);
	}

	function onDragLeave(e) {
		if (showTrash) return;
		if (dropRef.current && !dropRef.current.contains(e.relatedTarget)) {
			setDragging(false);
		}
	}

	function onDrop(e) {
		if (showTrash) return;
		e.preventDefault();
		setDragging(false);
		const files = Array.from(e.dataTransfer.files);
		if (files.length > 0) uploadFiles(files);
	}

	// ---- Context menu ----

	function showCtxMenu(e, item) {
		e.preventDefault();
		e.stopPropagation();
		setCtxMenu({ x: e.clientX, y: e.clientY, item });
	}

	function buildCtxItems(item) {
		const isFolder = item.type === "folder";
		const list = [
			{
				label: isFolder ? "Open" : "Open / Preview",
				action: () => { isFolder ? navigate(item) : setPreviewItem(item); },
			},
			...(isReaderFile(item)
				? [{
					label: "Open in Reader",
					action: () => openApp("reader", { itemId: item.id, fileName: item.name, mime: item.mime }),
				}]
				: []),
			"sep",
			{
				label: "Rename",
				action: () => { setRenameTarget(item); setRenameName(item.name); },
			},
			{
				label: "Move…",
				action: () => { setMoveTarget(item); setMoveFolder("root"); },
			},
			"sep",
			{
				label: "Share…",
				action: () => openShareModal(item),
			},
			{
				label: "Create share link",
				action: () => doCreateLink(item),
			},
		];
		if (!isFolder) {
			list.push({
				label: "Version history",
				action: () => setVersionsItem(item),
			});
		}
		list.push("sep");
		list.push({
			label: "Move to trash",
			danger: true,
			action: () => doTrash(item),
		});
		return list;
	}

	// ---- Sort ----

	function toggleSort(col) {
		if (sortBy === col) {
			setSortDir((d) => d === "asc" ? "desc" : "asc");
		} else {
			setSortBy(col);
			setSortDir("asc");
		}
	}

	function sortArrow(col) {
		if (sortBy !== col) return null;
		return sortDir === "asc" ? <Icon name="arrowUp" size={12} /> : <Icon name="arrowDown" size={12} />;
	}

	// ---- Derived list ----

	const displayItems = (() => {
		let arr = showTrash ? trashItems : showShared ? sharedItems : items;
		if (search.trim()) {
			const q = search.trim().toLowerCase();
			arr = arr.filter((i) => i.name.toLowerCase().includes(q));
		}
		return sortItems(arr, sortBy, sortDir);
	})();

	// Folders in the current view, for the Move dropdown (non-trashed, excluding self)
	const foldersForMove = items.filter(
		(i) => i.type === "folder" && !i.trashedAt && (!moveTarget || (i.id !== moveTarget.id && i.parent !== moveTarget.id))
	);

	// ---- Usage ----

	const usagePct = usage && usage.pool > 0
		? Math.min(100, (usage.used / usage.pool) * 100)
		: 0;
	const usageFull = usage && usage.used >= usage.pool;
	const is507 = error && (error.includes("507") || error.includes("Storage full"));

	// ---- Render ----

	return (
		<div
			ref={dropRef}
			className={"os-files" + (dragging ? " os-files-dragging" : "")}
			onDragOver={onDragOver}
			onDragLeave={onDragLeave}
			onDrop={onDrop}
		>
			{/* Toolbar */}
			<div className="os-files-toolbar">
				<div className="os-files-breadcrumb">
					<button
						className="os-files-crumb os-files-crumb-root"
						onClick={() => { setShowTrash(false); setShowShared(false); navigateTo(-1); }}
					>
						Files
					</button>
					{!showShared && path.map((seg, idx) => (
						<span key={seg.id} className="os-files-crumb-segment">
							<span className="os-files-crumb-sep">/</span>
							<button
								className="os-files-crumb"
								onClick={() => { setShowTrash(false); setShowShared(false); navigateTo(idx); }}
							>
								{seg.name}
							</button>
						</span>
					))}
					{showShared && (
						<span className="os-files-crumb-segment">
							<span className="os-files-crumb-sep">/</span>
							<span className="os-files-crumb os-files-crumb-static">Shared with me</span>
						</span>
					)}
					{showTrash && (
						<span className="os-files-crumb-segment">
							<span className="os-files-crumb-sep">/</span>
							<span className="os-files-crumb os-files-crumb-static">Trash</span>
						</span>
					)}
				</div>

				<div className="os-files-toolbar-actions">
					<input
						type="search"
						className="os-files-search"
						placeholder="Search…"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						aria-label="Search files in this folder"
					/>
					{!showTrash && !showShared && (
						<>
							<button
								className="os-files-btn"
								onClick={() => { setNewFolderOpen(true); setNewFolderName(""); }}
								title="New folder"
							>
								+ Folder
							</button>
							<button
								className="os-files-btn"
								onClick={() => fileInputRef.current?.click()}
								disabled={uploading}
								title="Upload file(s)"
							>
								{uploading ? "Uploading…" : "↑ Upload"}
							</button>
						</>
					)}
					{showTrash && trashItems.length > 0 && (
						<button
							className="os-files-btn os-files-btn-danger"
							onClick={() => setEmptyTrashConfirm(true)}
						>
							Empty trash
						</button>
					)}
					<button
						className={"os-files-btn" + (showShared ? " os-files-btn-active" : "")}
						onClick={() => { setShowTrash(false); setShowShared((v) => !v); }}
						title={showShared ? "Back to files" : "Shared with me"}
					>
						Shared with me
					</button>
					<button
						className={"os-files-btn" + (showTrash ? " os-files-btn-active" : "")}
						onClick={() => { setShowShared(false); setShowTrash((v) => !v); }}
						title={showTrash ? "Back to files" : "Trash"}
						aria-label={showTrash ? "Back to files" : "Trash"}
					>
						<Icon name="trash" size={16} />
						<span>Trash</span>
						{trashItems.length > 0 && <span className="os-files-trash-badge">{trashItems.length}</span>}
					</button>
					<button
						className={"os-files-view-btn" + (view === "grid" ? " active" : "")}
						onClick={() => setView("grid")}
						title="Grid view"
						aria-label="Grid view"
					><Icon name="grid" size={16} /></button>
					<button
						className={"os-files-view-btn" + (view === "list" ? " active" : "")}
						onClick={() => setView("list")}
						title="List view"
						aria-label="List view"
					><Icon name="list" size={16} /></button>
				</div>
			</div>

			{/* Error / 507 banner */}
			{error && (
				<div
					className={"os-files-banner" + (is507 ? " os-files-banner-507" : " os-files-banner-error")}
					role="alert"
				>
					{is507 && <strong>Storage full — </strong>}
					{is507 ? "Empty the trash or delete files to free up space." : error}
					<button
						className="os-files-banner-close"
						onClick={() => setError(null)}
						aria-label="Dismiss error"
					><Icon name="close" size={16} /></button>
				</div>
			)}

			{/* Hidden file input */}
			<input
				ref={fileInputRef}
				type="file"
				multiple
				style={{ display: "none" }}
				onChange={(e) => {
					const files = Array.from(e.target.files);
					if (files.length > 0) uploadFiles(files);
					e.target.value = "";
				}}
			/>

			{/* Usage bar */}
			{usage && (
				<div className="os-files-usage">
					<div
						className="os-files-usage-bar-wrap"
						title={formatBytes(usage.used) + " of " + formatBytes(usage.pool) + " used"}
					>
						<div
							className={"os-files-usage-bar" + (usageFull ? " os-files-usage-bar-full" : "")}
							style={{ width: usagePct + "%" }}
						/>
					</div>
					<span className="os-files-usage-label">
						{formatBytes(usage.used)} / {formatBytes(usage.pool)}
					</span>
				</div>
			)}

			{/* Sort bar */}
			<div className="os-files-sort-bar">
				<span className="os-files-sort-label">Sort:</span>
				<button
					className={"os-files-sort-btn" + (sortBy === "name" ? " active" : "")}
					onClick={() => toggleSort("name")}
				>
					Name{sortArrow("name")}
				</button>
				<button
					className={"os-files-sort-btn" + (sortBy === "date" ? " active" : "")}
					onClick={() => toggleSort("date")}
				>
					Modified{sortArrow("date")}
				</button>
				<button
					className={"os-files-sort-btn" + (sortBy === "size" ? " active" : "")}
					onClick={() => toggleSort("size")}
				>
					Size{sortArrow("size")}
				</button>
			</div>

			{/* Drop overlay */}
			{dragging && (
				<div className="os-files-drop-overlay" aria-hidden="true">
					<div className="os-files-drop-label">Drop files to upload</div>
				</div>
			)}

			{/* 30-day Trash retention banner */}
			{showTrash && (
				<div className="os-files-trash-note" role="status">
					Items in Trash are kept for 30 days before being permanently deleted.
				</div>
			)}

			{/* Content */}
			<div className="os-files-content">
				{loading && <div className="os-files-loading">Loading…</div>}

				{!loading && displayItems.length === 0 && (
					<div className="os-files-empty">
						{showTrash
							? "Trash is empty."
							: showShared
							? "No files or folders have been shared with you yet."
							: search
							? "No files match your search."
							: "This folder is empty. Upload a file or create a folder to get started."}
					</div>
				)}

				{!loading && view === "grid" && displayItems.length > 0 && (
					<div className="os-files-grid">
						{displayItems.map((item) => (
							<div
								key={item.id}
								className="os-files-grid-item"
								tabIndex={0}
								title={item.name}
								onDoubleClick={() => {
									if (showTrash) return;
									item.type === "folder" ? navigate(item) : setPreviewItem(item);
								}}
								onContextMenu={(e) => !showTrash && showCtxMenu(e, item)}
								onKeyDown={(e) => {
									if (showTrash) return;
									if (e.key === "Enter") {
										item.type === "folder" ? navigate(item) : setPreviewItem(item);
									}
								}}
							>
								<div className="os-files-grid-icon">{fileIcon(item)}</div>
								<div className="os-files-grid-name">{item.name}</div>
								{showTrash && (
									<div className="os-files-grid-actions">
										<button
											className="os-files-btn os-files-btn-sm"
											onClick={(e) => { e.stopPropagation(); doRestore(item); }}
										>
											Restore
										</button>
										<button
											className="os-files-btn os-files-btn-sm os-files-btn-danger"
											onClick={(e) => { e.stopPropagation(); setDeleteForeverTarget(item); }}
										>
											Delete Forever
										</button>
									</div>
								)}
							</div>
						))}
					</div>
				)}

				{!loading && view === "list" && displayItems.length > 0 && (
					<table className="os-files-table">
						<thead>
							<tr>
								<th></th>
								<th>
									<button className="os-files-sort-btn" onClick={() => toggleSort("name")}>
										Name{sortArrow("name")}
									</button>
								</th>
								<th>
									<button className="os-files-sort-btn" onClick={() => toggleSort("date")}>
										Modified{sortArrow("date")}
									</button>
								</th>
								<th>
									<button className="os-files-sort-btn" onClick={() => toggleSort("size")}>
										Size{sortArrow("size")}
									</button>
								</th>
								<th>{showTrash ? "Trashed" : "Actions"}</th>
							</tr>
						</thead>
						<tbody>
							{displayItems.map((item) => (
								<tr
									key={item.id}
									className="os-files-table-row"
									onDoubleClick={() => {
										if (!showTrash) {
											item.type === "folder" ? navigate(item) : setPreviewItem(item);
										}
									}}
									onContextMenu={(e) => !showTrash && showCtxMenu(e, item)}
								>
									<td className="os-files-table-icon">{fileIcon(item)}</td>
									<td className="os-files-table-name">{item.name}</td>
									<td className="os-files-table-date">{formatDate(item.modifiedAt)}</td>
									<td className="os-files-table-size">
										{item.type === "folder" ? "—" : formatBytes(item.size)}
									</td>
									<td className="os-files-table-actions">
										{showTrash ? (
											<>
												<span className="os-files-table-trashed-at">
													{formatDate(item.trashedAt)}
												</span>
												<button
													className="os-files-btn os-files-btn-sm"
													onClick={() => doRestore(item)}
												>
													Restore
												</button>
												<button
													className="os-files-btn os-files-btn-sm os-files-btn-danger"
													onClick={() => setDeleteForeverTarget(item)}
												>
													Delete Forever
												</button>
											</>
										) : (
											<>
												{isReaderFile(item) && (
													<button
														className="os-files-btn os-files-btn-sm"
														onClick={() => openApp("reader", { itemId: item.id, fileName: item.name, mime: item.mime })}
													>
														Open in Reader
													</button>
												)}
												{!showShared && (
													<>
														<button
															className="os-files-btn os-files-btn-sm"
															onClick={() => openShareModal(item)}
														>
															Share
														</button>
														<button
															className="os-files-btn os-files-btn-sm"
															onClick={() => { setRenameTarget(item); setRenameName(item.name); }}
														>
															Rename
														</button>
														<button
															className="os-files-btn os-files-btn-sm"
															onClick={() => doTrash(item)}
														>
															Trash
														</button>
													</>
												)}
											</>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</div>

			{/* Context menu */}
			{ctxMenu && (
				<ContextMenu
					x={ctxMenu.x}
					y={ctxMenu.y}
					items={buildCtxItems(ctxMenu.item)}
					onClose={() => setCtxMenu(null)}
				/>
			)}

			{/* New folder dialog */}
			{newFolderOpen && (
				<Dialog title="New folder" onClose={() => setNewFolderOpen(false)}>
					<label className="os-files-label">
						Folder name
						<input
							className="os-files-input"
							type="text"
							value={newFolderName}
							onChange={(e) => setNewFolderName(e.target.value)}
							onKeyDown={(e) => { if (e.key === "Enter") createFolder(); }}
							autoFocus
							maxLength={255}
						/>
					</label>
					<div className="os-files-dialog-footer">
						<button className="os-files-btn" onClick={() => setNewFolderOpen(false)}>Cancel</button>
						<button
							className="os-files-btn os-files-btn-primary"
							onClick={createFolder}
							disabled={busy || !newFolderName.trim()}
						>
							Create
						</button>
					</div>
				</Dialog>
			)}

			{/* Rename dialog */}
			{renameTarget && (
				<Dialog title={"Rename — " + renameTarget.name} onClose={() => setRenameTarget(null)}>
					<label className="os-files-label">
						New name
						<input
							className="os-files-input"
							type="text"
							value={renameName}
							onChange={(e) => setRenameName(e.target.value)}
							onKeyDown={(e) => { if (e.key === "Enter") doRename(); }}
							autoFocus
							maxLength={255}
						/>
					</label>
					<div className="os-files-dialog-footer">
						<button className="os-files-btn" onClick={() => setRenameTarget(null)}>Cancel</button>
						<button
							className="os-files-btn os-files-btn-primary"
							onClick={doRename}
							disabled={busy || !renameName.trim()}
						>
							Rename
						</button>
					</div>
				</Dialog>
			)}

			{/* Move dialog */}
			{moveTarget && (
				<Dialog title={"Move — " + moveTarget.name} onClose={() => setMoveTarget(null)}>
					<label className="os-files-label">
						Move to folder
						<select
							className="os-files-input"
							value={moveFolder}
							onChange={(e) => setMoveFolder(e.target.value)}
						>
							<option value="root">/ Root</option>
							{foldersForMove.map((f) => (
								<option key={f.id} value={f.id}>{f.name}</option>
							))}
						</select>
					</label>
					<div className="os-files-dialog-footer">
						<button className="os-files-btn" onClick={() => setMoveTarget(null)}>Cancel</button>
						<button
							className="os-files-btn os-files-btn-primary"
							onClick={doMove}
							disabled={busy}
						>
							Move
						</button>
					</div>
				</Dialog>
			)}

			{/* Share dialog */}
			{shareTarget && (
				<Dialog title={"Share — " + shareTarget.name} onClose={() => setShareTarget(null)}>
					<label className="os-files-label">
						Share with username
						<div style={{ display: "flex", gap: 8, marginTop: 4 }}>
							<input
								className="os-files-input"
								type="text"
								placeholder="Enter username…"
								value={shareUsername}
								onChange={(e) => setShareUsername(e.target.value)}
								onKeyDown={(e) => { if (e.key === "Enter") doShare(); }}
								autoFocus
								maxLength={100}
							/>
							<button
								className="os-files-btn os-files-btn-primary"
								onClick={doShare}
								disabled={busy || !shareUsername.trim()}
							>
								Share
							</button>
						</div>
					</label>
					{shareStatus && (
						<p className="os-files-link-note" style={{ color: "#81c995", marginTop: 6 }}>{shareStatus}</p>
					)}
					<div style={{ borderTop: "1px solid var(--os-border, rgba(255,255,255,0.12))", margin: "14px 0", paddingTop: 12 }}>
						<div className="os-files-label" style={{ marginBottom: 6 }}>Share link</div>
						{!linkUrl ? (
							<button
								className="os-files-btn"
								onClick={() => generateShareLink(shareTarget)}
								disabled={linkLoading}
							>
								{linkLoading ? "Generating…" : "Create share link"}
							</button>
						) : (
							<div className="os-files-link-row">
								<input
									className="os-files-input os-files-link-input"
									type="text"
									readOnly
									value={linkUrl}
									onFocus={(e) => e.target.select()}
									aria-label="Share link"
								/>
								<button className="os-files-btn os-files-btn-primary" onClick={copyLink}>
									{linkCopied ? "Copied!" : "Copy"}
								</button>
							</div>
						)}
					</div>
					<div className="os-files-dialog-footer">
						<button className="os-files-btn" onClick={() => setShareTarget(null)}>Done</button>
					</div>
				</Dialog>
			)}

			{/* Link dialog */}
			{linkTarget && (
				<Dialog
					title={"Share link — " + linkTarget.name}
					onClose={() => { setLinkTarget(null); setLinkUrl(null); }}
				>
					{!linkUrl && <div className="os-files-preview-loading">Generating link…</div>}
					{linkUrl && (
						<>
							<div className="os-files-link-row">
								<input
									className="os-files-input os-files-link-input"
									type="text"
									readOnly
									value={linkUrl}
									onFocus={(e) => e.target.select()}
									aria-label="Share link"
								/>
								<button
									className="os-files-btn os-files-btn-primary"
									onClick={copyLink}
								>
									{linkCopied ? "Copied!" : "Copy"}
								</button>
							</div>
							<p className="os-files-link-note">
								This link expires in 7 days and requires sign-in.
							</p>
						</>
					)}
				</Dialog>
			)}

			{/* File preview */}
			{previewItem && (
				<FilePreview item={previewItem} onClose={() => setPreviewItem(null)} />
			)}

			{/* Delete forever confirmation dialog */}
			{deleteForeverTarget && (
				<Dialog title="Delete forever" onClose={() => setDeleteForeverTarget(null)}>
					<p className="os-files-label">
						Permanently delete <strong>{deleteForeverTarget.name}</strong>? This cannot be undone.
					</p>
					<div className="os-files-dialog-footer">
						<button className="os-files-btn" onClick={() => setDeleteForeverTarget(null)} disabled={busy}>
							Cancel
						</button>
						<button
							className="os-files-btn os-files-btn-danger"
							onClick={() => doDeleteForever(deleteForeverTarget)}
							disabled={busy}
						>
							{busy ? "Deleting…" : "Delete Forever"}
						</button>
					</div>
				</Dialog>
			)}

			{/* Empty trash confirmation dialog */}
			{emptyTrashConfirm && (
				<Dialog title="Empty trash" onClose={() => setEmptyTrashConfirm(false)}>
					<p className="os-files-label">
						Permanently delete all {trashItems.length} item{trashItems.length === 1 ? "" : "s"} in Trash? This cannot be undone.
					</p>
					<div className="os-files-dialog-footer">
						<button className="os-files-btn" onClick={() => setEmptyTrashConfirm(false)} disabled={busy}>
							Cancel
						</button>
						<button
							className="os-files-btn os-files-btn-danger"
							onClick={doEmptyTrash}
							disabled={busy}
						>
							{busy ? "Emptying…" : "Empty trash"}
						</button>
					</div>
				</Dialog>
			)}

			{/* Version history */}
			{versionsItem && (
				<VersionHistory
					item={versionsItem}
					onClose={(didRestore) => {
						setVersionsItem(null);
						if (didRestore) loadItems(folder);
					}}
				/>
			)}
		</div>
	);
}
