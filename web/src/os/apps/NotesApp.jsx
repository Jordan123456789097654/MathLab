import { useState, useEffect, useRef, useCallback } from "react";
import "./notes.css";

// ---------------------------------------------------------------------------
// Inline Markdown parser — returns an array of React elements / strings.
// All text is passed as children (text nodes); never innerHTML.
// Supported: **bold**, *italic*, [text](http/https url)
// ---------------------------------------------------------------------------
function parseInline(text, baseKey) {
	const parts = [];
	let i = 0;
	let k = 0;

	while (i < text.length) {
		// Bold **...**
		if (text[i] === '*' && text[i + 1] === '*') {
			const end = text.indexOf('**', i + 2);
			if (end !== -1) {
				parts.push(<strong key={`${baseKey}-b${k++}`}>{text.slice(i + 2, end)}</strong>);
				i = end + 2;
				continue;
			}
		}
		// Italic *...*
		if (text[i] === '*') {
			const end = text.indexOf('*', i + 1);
			if (end !== -1) {
				parts.push(<em key={`${baseKey}-i${k++}`}>{text.slice(i + 1, end)}</em>);
				i = end + 1;
				continue;
			}
		}
		// Link [text](url) — http/https only
		if (text[i] === '[') {
			const cb = text.indexOf(']', i + 1);
			if (cb !== -1 && text[cb + 1] === '(') {
				const cp = text.indexOf(')', cb + 2);
				if (cp !== -1) {
					const lt = text.slice(i + 1, cb);
					const href = text.slice(cb + 2, cp);
					if (/^https?:\/\//.test(href)) {
						parts.push(
							<a key={`${baseKey}-a${k++}`} href={href} target="_blank" rel="noopener noreferrer">
								{lt}
							</a>
						);
						i = cp + 1;
						continue;
					}
				}
			}
		}
		// Plain text: accumulate until the next potential inline marker
		let j = i + 1;
		while (j < text.length && text[j] !== '*' && text[j] !== '[') j++;
		parts.push(text.slice(i, j));
		i = j;
	}

	return parts;
}

// ---------------------------------------------------------------------------
// Block Markdown renderer — returns React elements, never innerHTML.
// Supported: # h1, ## h2, ### h3, - list item, - [ ] checklist, - [x] done
// ---------------------------------------------------------------------------
function MarkdownView({ content, onToggle }) {
	const lines = content.split('\n');
	const elements = [];
	let liBuffer = [];
	let bufKey = 0;

	function flushList() {
		if (liBuffer.length) {
			elements.push(<ul key={`ul-${bufKey++}`} className="os-notes-ul">{liBuffer}</ul>);
			liBuffer = [];
		}
	}

	lines.forEach((line, idx) => {
		const h1m = line.match(/^# (.+)/);
		const h2m = line.match(/^## (.+)/);
		const h3m = line.match(/^### (.+)/);
		const ckOpen = line.match(/^- \[ \] (.*)/);
		const ckDone = line.match(/^- \[x\] (.*)/i);
		const liM = !ckOpen && !ckDone ? line.match(/^- (.*)/) : null;

		if (h3m) {
			flushList();
			elements.push(<h3 key={idx} className="os-notes-h3">{parseInline(h3m[1], String(idx))}</h3>);
		} else if (h2m) {
			flushList();
			elements.push(<h2 key={idx} className="os-notes-h2">{parseInline(h2m[1], String(idx))}</h2>);
		} else if (h1m) {
			flushList();
			elements.push(<h1 key={idx} className="os-notes-h1">{parseInline(h1m[1], String(idx))}</h1>);
		} else if (ckOpen || ckDone) {
			const checked = !!ckDone;
			const txt = (ckDone ?? ckOpen)[1];
			liBuffer.push(
				<li key={idx} className="os-notes-checklist-item">
					<input
						type="checkbox"
						checked={checked}
						className="os-notes-checkbox"
						onChange={() => onToggle(idx)}
					/>
					<span className={checked ? "os-notes-checked" : ""}>
						{parseInline(txt, String(idx))}
					</span>
				</li>
			);
		} else if (liM) {
			liBuffer.push(
				<li key={idx} className="os-notes-li-item">
					{parseInline(liM[1], String(idx))}
				</li>
			);
		} else {
			flushList();
			if (line.trim() === '') {
				elements.push(<div key={idx} className="os-notes-spacer" />);
			} else {
				elements.push(<p key={idx} className="os-notes-p">{parseInline(line, String(idx))}</p>);
			}
		}
	});

	flushList();
	return <div className="os-notes-preview">{elements}</div>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function displayName(name) {
	return name.replace(/\.note\.md$/, '');
}

const STATUS_LABEL = {
	idle: '',
	unsaved: 'Unsaved changes',
	saving: 'Saving…',
	saved: 'Saved',
	error: 'Save failed',
};

// ---------------------------------------------------------------------------
// NotesApp
// ---------------------------------------------------------------------------
export default function NotesApp({ windowId, props }) {
	const [folderId, setFolderId] = useState(null);
	const [notes, setNotes] = useState([]);
	const [selectedId, setSelectedId] = useState(null);
	const [content, setContent] = useState('');
	const [view, setView] = useState('edit');
	const [status, setStatus] = useState('idle');
	const [loading, setLoading] = useState(true);
	const [initError, setInitError] = useState('');
	const [renaming, setRenaming] = useState(null);
	const [renameValue, setRenameValue] = useState('');

	// Refs for values needed inside async callbacks / timers
	const saveTimer = useRef(null);
	const folderIdRef = useRef(null);
	const selectedIdRef = useRef(null);
	const contentRef = useRef('');

	useEffect(() => { folderIdRef.current = folderId; }, [folderId]);
	useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);

	// -------------------------------------------------------------------------
	// API helpers
	// -------------------------------------------------------------------------
	const loadNotesList = useCallback(async (fid) => {
		try {
			const res = await fetch(`/api/files/list?folder=${encodeURIComponent(fid)}`);
			if (!res.ok) return [];
			const data = await res.json();
			return (data.items ?? []).filter(
				i => i.type === 'file' && i.name.endsWith('.note.md')
			);
		} catch {
			return [];
		}
	}, []);

	const doSave = useCallback(async (id, text) => {
		setStatus('saving');
		try {
			const res = await fetch(`/api/files/item/${id}/content`, {
				method: 'PUT',
				headers: { 'Content-Type': 'text/markdown' },
				body: text,
			});
			setStatus(res.ok ? 'saved' : 'error');
		} catch {
			setStatus('error');
		}
	}, []);

	// -------------------------------------------------------------------------
	// Initialise: find or create Notes folder, then load the note list
	// -------------------------------------------------------------------------
	useEffect(() => {
		let cancelled = false;

		async function init() {
			try {
				const listRes = await fetch('/api/files/list?folder=root');
				if (!listRes.ok) {
					if (!cancelled) { setInitError('Could not load files.'); setLoading(false); }
					return;
				}
				const listData = await listRes.json();
				let folder = (listData.items ?? []).find(
					i => i.type === 'folder' && i.name === 'Notes'
				);

				if (!folder) {
					const cr = await fetch('/api/files/folder', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ name: 'Notes', parent: null }),
					});
					if (!cr.ok) {
						if (!cancelled) { setInitError('Could not create Notes folder.'); setLoading(false); }
						return;
					}
					folder = (await cr.json()).item;
				}

				if (cancelled) return;
				setFolderId(folder.id);
				folderIdRef.current = folder.id;

				const noteItems = await loadNotesList(folder.id);
				if (cancelled) return;
				setNotes(noteItems);

				if (noteItems.length > 0) {
					const first = noteItems[0];
					setSelectedId(first.id);
					selectedIdRef.current = first.id;
					const cr = await fetch(`/api/files/item/${first.id}`);
					if (!cancelled && cr.ok) {
						const txt = await cr.text();
						setContent(txt);
						contentRef.current = txt;
					}
				}
			} catch {
				if (!cancelled) setInitError('Failed to initialise Notes.');
			}
			if (!cancelled) setLoading(false);
		}

		init();
		return () => { cancelled = true; };
	}, [loadNotesList]);

	// Flush any pending save on unmount
	useEffect(() => {
		return () => {
			if (saveTimer.current) {
				clearTimeout(saveTimer.current);
				if (selectedIdRef.current) {
					fetch(`/api/files/item/${selectedIdRef.current}/content`, {
						method: 'PUT',
						headers: { 'Content-Type': 'text/markdown' },
						body: contentRef.current,
					}).catch(() => {});
				}
			}
		};
	}, []);

	// -------------------------------------------------------------------------
	// Autosave
	// -------------------------------------------------------------------------
	function scheduleAutosave(id, text) {
		if (saveTimer.current) clearTimeout(saveTimer.current);
		setStatus('unsaved');
		saveTimer.current = setTimeout(() => {
			saveTimer.current = null;
			doSave(id, text);
		}, 1000);
	}

	// -------------------------------------------------------------------------
	// Event handlers
	// -------------------------------------------------------------------------
	function handleContentChange(e) {
		const val = e.target.value;
		setContent(val);
		contentRef.current = val;
		if (selectedIdRef.current) scheduleAutosave(selectedIdRef.current, val);
	}

	function handleToggle(lineIdx) {
		setContent(prev => {
			const lines = prev.split('\n');
			const line = lines[lineIdx];
			if (/^- \[ \]/.test(line)) {
				lines[lineIdx] = line.replace(/^- \[ \]/, '- [x]');
			} else if (/^- \[x\]/i.test(line)) {
				lines[lineIdx] = line.replace(/^- \[x\]/i, '- [ ]');
			}
			const next = lines.join('\n');
			contentRef.current = next;
			if (selectedIdRef.current) scheduleAutosave(selectedIdRef.current, next);
			return next;
		});
	}

	async function selectNote(id) {
		if (id === selectedIdRef.current) return;
		// Flush pending save before switching
		if (saveTimer.current) {
			clearTimeout(saveTimer.current);
			saveTimer.current = null;
			if (selectedIdRef.current) await doSave(selectedIdRef.current, contentRef.current);
		}
		setSelectedId(id);
		selectedIdRef.current = id;
		setContent('');
		contentRef.current = '';
		setStatus('idle');
		const res = await fetch(`/api/files/item/${id}`);
		if (res.ok) {
			const txt = await res.text();
			// Guard: user may have switched again while this fetch was in flight
			if (selectedIdRef.current === id) {
				setContent(txt);
				contentRef.current = txt;
			}
		}
	}

	async function createNote() {
		const fid = folderIdRef.current;
		if (!fid) return;
		const baseName = 'New Note';
		let name = `${baseName}.note.md`;
		let n = 1;
		while (notes.some(i => i.name === name)) name = `${baseName} ${++n}.note.md`;

		const res = await fetch(
			`/api/files/upload?parent=${encodeURIComponent(fid)}&name=${encodeURIComponent(name)}`,
			{ method: 'POST', headers: { 'Content-Type': 'text/markdown' }, body: '' }
		);
		if (!res.ok) return;
		const data = await res.json();
		const noteItems = await loadNotesList(fid);
		setNotes(noteItems);
		setSelectedId(data.item.id);
		selectedIdRef.current = data.item.id;
		setContent('');
		contentRef.current = '';
		setStatus('idle');
	}

	function startRename(note) {
		setRenaming(note.id);
		setRenameValue(displayName(note.name));
	}

	async function commitRename(id) {
		const val = renameValue.trim();
		setRenaming(null);
		if (!val) return;
		await fetch(`/api/files/item/${id}`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ name: `${val}.note.md` }),
		});
		const fid = folderIdRef.current;
		if (fid) setNotes(await loadNotesList(fid));
	}

	async function deleteNote(id) {
		if (saveTimer.current && selectedIdRef.current === id) {
			clearTimeout(saveTimer.current);
			saveTimer.current = null;
		}
		await fetch(`/api/files/item/${id}`, { method: 'DELETE' });
		if (selectedIdRef.current === id) {
			setSelectedId(null);
			selectedIdRef.current = null;
			setContent('');
			contentRef.current = '';
			setStatus('idle');
		}
		const fid = folderIdRef.current;
		if (fid) setNotes(await loadNotesList(fid));
	}

	// -------------------------------------------------------------------------
	// Render
	// -------------------------------------------------------------------------
	if (loading) return <div className="os-notes-loading">Loading…</div>;
	if (initError) return <div className="os-notes-error">{initError}</div>;

	return (
		<div className="os-notes-root">
			{/* Sidebar — note list */}
			<aside className="os-notes-sidebar">
				<div className="os-notes-sidebar-hd">
					<span className="os-notes-sidebar-title">Notes</span>
					<button className="os-notes-new-btn" onClick={createNote} title="New note">+</button>
				</div>
				<ul className="os-notes-list">
					{notes.map(note => (
						<li
							key={note.id}
							className={"os-notes-li" + (selectedId === note.id ? " os-notes-li--sel" : "")}
						>
							{renaming === note.id ? (
								<input
									className="os-notes-rename-inp"
									value={renameValue}
									autoFocus
									onChange={e => setRenameValue(e.target.value)}
									onBlur={() => commitRename(note.id)}
									onKeyDown={e => {
										if (e.key === 'Enter') commitRename(note.id);
										if (e.key === 'Escape') setRenaming(null);
									}}
								/>
							) : (
								<>
									<span
										className="os-notes-li-name"
										onClick={() => selectNote(note.id)}
										onDoubleClick={() => startRename(note)}
										title={displayName(note.name)}
									>
										{displayName(note.name)}
									</span>
									<button
										className="os-notes-del-btn"
										onClick={e => { e.stopPropagation(); deleteNote(note.id); }}
										title="Move to trash"
									>
										&times;
									</button>
								</>
							)}
						</li>
					))}
				</ul>
			</aside>

			{/* Main editor / preview area */}
			<main className="os-notes-main">
				{selectedId ? (
					<>
						<div className="os-notes-toolbar">
							<button
								className={"os-notes-tab" + (view === 'edit' ? " os-notes-tab--on" : "")}
								onClick={() => setView('edit')}
							>
								Edit
							</button>
							<button
								className={"os-notes-tab" + (view === 'preview' ? " os-notes-tab--on" : "")}
								onClick={() => setView('preview')}
							>
								Preview
							</button>
						</div>
						{view === 'edit' ? (
							<textarea
								className="os-notes-editor"
								value={content}
								onChange={handleContentChange}
								spellCheck
								placeholder="Start writing…"
							/>
						) : (
							<div className="os-notes-preview-wrap">
								<MarkdownView content={content} onToggle={handleToggle} />
							</div>
						)}
					</>
				) : (
					<div className="os-notes-empty">
						{notes.length === 0
							? 'Create a note with the + button.'
							: 'Select a note to edit.'}
					</div>
				)}
				<div className="os-notes-statusbar">
					<span className={"os-notes-status os-notes-status--" + status}>
						{STATUS_LABEL[status] ?? ''}
					</span>
				</div>
			</main>
		</div>
	);
}
