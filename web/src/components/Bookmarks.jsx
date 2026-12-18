import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icons.jsx";

// Reads a bookmarks file exported by a browser (the standard "Bookmarks" HTML format).
export function parseBookmarksHtml(text) {
	const doc = new DOMParser().parseFromString(text, "text/html");
	const found = [];
	const seen = new Set();

	function walk(list, folder) {
		for (const child of Array.from(list.children)) {
			if (child.tagName === "DT") {
				const heading = child.querySelector(":scope > h3");
				const anchor = child.querySelector(":scope > a");
				if (heading) {
					const sub = child.querySelector(":scope > dl");
					if (sub) walk(sub, heading.textContent.trim() || folder);
				} else if (anchor && /^https?:/i.test(anchor.getAttribute("href") || "")) {
					const url = anchor.getAttribute("href");
					if (!seen.has(url)) {
						seen.add(url);
						found.push({ title: anchor.textContent.trim() || url, url, folder });
					}
				}
			} else if (child.tagName === "DL") {
				walk(child, folder);
			}
		}
	}

	const root = doc.querySelector("dl");
	if (root) walk(root, "");
	return found;
}

// Bookmark manager: folders, drag to reorder, rename, open, and import.
export function BookmarkManager({ state, onChange, setStatus, onOpen }) {
	const [dragIndex, setDragIndex] = useState(null);
	const [newFolder, setNewFolder] = useState("");
	const [editing, setEditing] = useState(null); // index of bookmark being renamed, or null
	const [editTitle, setEditTitle] = useState("");
	const folders = [...new Set(state.bookmarks.map((b) => b.folder || "").filter(Boolean))].sort();

	function move(from, to) {
		if (from === null || from === to) return;
		onChange((draft) => {
			const [item] = draft.bookmarks.splice(from, 1);
			draft.bookmarks.splice(to, 0, item);
		});
	}

	function importFile(event) {
		const file = event.target.files[0];
		event.target.value = "";
		if (!file) return;
		file.text().then((text) => {
			const found = parseBookmarksHtml(text);
			if (found.length === 0) {
				setStatus("No bookmarks found in that file.");
				return;
			}
			const known = new Set(state.bookmarks.map((b) => b.url));
			const toAdd = found.filter((item) => {
				if (known.has(item.url)) return false;
				known.add(item.url);
				return true;
			});
			if (toAdd.length > 0) {
				onChange((draft) => {
					const draftKnown = new Set(draft.bookmarks.map((b) => b.url));
					for (const item of toAdd) if (!draftKnown.has(item.url)) draft.bookmarks.push(item);
				});
			}
			setStatus(toAdd.length ? `Imported ${toAdd.length} bookmark${toAdd.length === 1 ? "" : "s"}.` : "All bookmarks in that file were already saved.");
		});
	}

	return (
		<div>
			<div className="bookmark-tools">
				<input className="search-field" type="text" placeholder="New folder name" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} />
				<label className="button file-button">
					Import bookmarks (.html)
					<input type="file" accept=".html,.htm,text/html" onChange={importFile} hidden />
				</label>
			</div>

			{state.bookmarks.length === 0 && <p className="empty-note">No bookmarks yet. Click the star in the address bar, or import a file.</p>}

			{state.bookmarks.map((b, index) => (
				<div
					key={b.url + index}
					className={"list-row bookmark-row" + (dragIndex === index ? " dragging" : "")}
					draggable
					onDragStart={() => setDragIndex(index)}
					onDragOver={(e) => e.preventDefault()}
					onDrop={(e) => {
						e.preventDefault();
						move(dragIndex, index);
						setDragIndex(null);
					}}
					onDragEnd={() => setDragIndex(null)}
				>
					<span className="drag-handle" title="Drag to reorder">⋮⋮</span>
					{editing === index ? (
						<span className="what bookmark-rename-form">
							<input
								autoFocus
								value={editTitle}
								onChange={(e) => setEditTitle(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										onChange((draft) => (draft.bookmarks[index].title = editTitle.trim() || b.url));
										setEditing(null);
									} else if (e.key === "Escape") {
										setEditing(null);
									}
								}}
								aria-label="Rename bookmark"
							/>
							<button
								className="button"
								onClick={() => {
									onChange((draft) => (draft.bookmarks[index].title = editTitle.trim() || b.url));
									setEditing(null);
								}}
							>
								Save
							</button>
							<button className="button" onClick={() => setEditing(null)}>Cancel</button>
						</span>
					) : (
						<span className="what">
							<span>{b.title || b.url}</span>
							<small>{b.url}</small>
						</span>
					)}
					<span className="row-actions">
						{onOpen && (
							<button className="icon-btn" title="Open bookmark" onClick={() => onOpen(b.url)}>
								<Icon name="forward" size={16} />
							</button>
						)}
						<button
							className="icon-btn"
							title="Rename"
							onClick={() => {
								setEditing(editing === index ? null : index);
								setEditTitle(b.title || "");
							}}
						><Icon name="pencil" size={14} /></button>
						<select
							value={b.folder || ""}
							onChange={(e) => onChange((draft) => (draft.bookmarks[index].folder = e.target.value))}
							aria-label="Folder"
						>
							<option value="">No folder</option>
							{[...folders, ...(newFolder.trim() && !folders.includes(newFolder.trim()) ? [newFolder.trim()] : [])].map((f) => (
								<option key={f} value={f}>
									{f}
								</option>
							))}
						</select>
						<button className="icon-btn" title="Remove bookmark" onClick={() => onChange((draft) => draft.bookmarks.splice(index, 1))}>
							<Icon name="trash" size={16} />
						</button>
					</span>
				</div>
			))}
		</div>
	);
}

// The bar under the address bar: bookmarks (when shown), and the chat button, always.
export function BookmarkBar({ bookmarks, showBookmarks, onOpen, chatUnread, chatActive, onChat }) {
	const [openFolder, setOpenFolder] = useState(null);
	const loose = bookmarks.filter((b) => !b.folder);
	const folders = [...new Set(bookmarks.map((b) => b.folder).filter(Boolean))];

	useEffect(() => {
		if (!openFolder) return;
		const close = () => setOpenFolder(null);
		window.addEventListener("click", close);
		window.addEventListener("resize", close);
		return () => {
			window.removeEventListener("click", close);
			window.removeEventListener("resize", close);
		};
	}, [openFolder]);

	return (
		<div id="bookmarks">
			{showBookmarks && loose.map((b) => (
				<button key={b.url} className="bookmark" title={b.url} onClick={() => onOpen(b.url)}>
					{b.title || b.url}
				</button>
			))}
			{showBookmarks && folders.map((folder) => (
				<div key={folder} className="bookmark-folder">
					<button
						className="bookmark"
						onClick={(e) => {
							e.stopPropagation();
							if (openFolder?.name === folder) {
								setOpenFolder(null);
							} else {
								const rect = e.currentTarget.getBoundingClientRect();
								setOpenFolder({
									name: folder,
									left: Math.min(rect.left, window.innerWidth - 220),
									top: rect.bottom + 4,
								});
							}
						}}
					>
						<Icon name="folder" size={16} /> {folder}
					</button>
				</div>
			))}
			{openFolder &&
				createPortal(
					<div
						className="bookmark-menu"
						style={{ position: "fixed", left: openFolder.left, top: openFolder.top }}
						onClick={(e) => e.stopPropagation()}
						onMouseLeave={() => setOpenFolder(null)}
					>
						{bookmarks
							.filter((b) => b.folder === openFolder.name)
							.map((b) => (
								<button
									key={b.url}
									onClick={() => {
										setOpenFolder(null);
										onOpen(b.url);
									}}
								>
									{b.title || b.url}
								</button>
							))}
					</div>,
					document.body
				)}
			<button className={"bookmark-chat" + (chatActive ? " active" : "")} title="Global chat" onClick={onChat}>
				<Icon name="chat" size={16} />
				<span>Chat</span>
				{chatUnread > 0 && <span className="chat-badge">{chatUnread > 99 ? "99+" : chatUnread}</span>}
			</button>
		</div>
	);
}
