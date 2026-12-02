import { useState, useEffect, useRef, useCallback } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/stickies.css";

const STORAGE_KEY = "mathlabos-stickies-v1";
const MAX_NOTES = 30;

const COLORS = [
	{ bg: "#fef08a", name: "Yellow" },
	{ bg: "#bbf7d0", name: "Green" },
	{ bg: "#bfdbfe", name: "Blue" },
	{ bg: "#fecaca", name: "Pink" },
	{ bg: "#e9d5ff", name: "Purple" },
	{ bg: "#fed7aa", name: "Orange" },
	{ bg: "#f9fafb", name: "White" },
];

function load() {
	try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"); } catch { return []; }
}

function save(data) {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function uid() {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Pin icon SVG (inline, no dependency on OsIcon registration)
function PinIcon({ size = 12, filled = false }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"}
			stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
			aria-hidden="true">
			<line x1="12" y1="17" x2="12" y2="22" />
			<path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
		</svg>
	);
}

function CloseIcon({ size = 11 }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill="none"
			stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
			aria-hidden="true">
			<line x1="18" y1="6" x2="6" y2="18" />
			<line x1="6" y1="6" x2="18" y2="18" />
		</svg>
	);
}

// ── StickyNote component ──────────────────────────────────────────────────────

function StickyNote({ note, zIndex, autoFocus, onUpdate, onDelete, onBringToFront, onMouseDown }) {
	const textareaRef = useRef(null);

	// Focus textarea when this note was just created
	useEffect(() => {
		if (autoFocus && textareaRef.current) {
			textareaRef.current.focus();
		}
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const handleDelete = useCallback((e) => {
		e.stopPropagation();
		onDelete(note.id);
	}, [note.id, onDelete]);

	const handlePin = useCallback((e) => {
		e.stopPropagation();
		onUpdate(note.id, { pinned: !note.pinned });
	}, [note.id, note.pinned, onUpdate]);

	const handleColorPick = useCallback((e, color) => {
		e.stopPropagation();
		onUpdate(note.id, { color });
	}, [note.id, onUpdate]);

	const remaining = 500 - note.text.length;

	return (
		<div
			className={`sticky-note${note.pinned ? " sticky-note-pinned" : ""}`}
			style={{ left: note.x, top: note.y, zIndex, "--note-bg": note.color }}
			onMouseDown={e => onMouseDown(e, note.id)}
			onFocus={() => onBringToFront(note.id)}
			tabIndex={0}
			role="article"
			aria-label="Sticky note"
		>
			<div className="sticky-note-header">
				<span className="sticky-drag-dots" />

				<div className="sticky-swatches" role="group" aria-label="Note colour">
					{COLORS.map(c => (
						<button
							key={c.bg}
							className={`sticky-swatch${note.color === c.bg ? " sticky-swatch-active" : ""}`}
							style={{ "--sc": c.bg }}
							onClick={e => handleColorPick(e, c.bg)}
							aria-label={c.name}
							aria-pressed={note.color === c.bg}
						/>
					))}
				</div>

				<button
					className={`sticky-pin-btn${note.pinned ? " sticky-pin-on" : ""}`}
					onClick={handlePin}
					aria-label={note.pinned ? "Unpin note" : "Pin note"}
					aria-pressed={!!note.pinned}
					title={note.pinned ? "Pinned — click to unpin" : "Pin note"}
				>
					<PinIcon size={12} filled={!!note.pinned} />
				</button>

				<button
					className="sticky-del-btn"
					onClick={handleDelete}
					aria-label="Delete note"
					title="Delete"
				>
					<CloseIcon size={11} />
				</button>
			</div>

			<textarea
				ref={textareaRef}
				className="sticky-note-textarea"
				value={note.text}
				maxLength={500}
				onChange={e => onUpdate(note.id, { text: e.target.value })}
				placeholder="Type here…"
				aria-label="Sticky note text"
				onMouseDown={e => e.stopPropagation()}
			/>

			{remaining <= 50 && (
				<div className="sticky-note-remaining" aria-live="polite">
					{remaining} left
				</div>
			)}
		</div>
	);
}

// ── StickiesApp — default export ──────────────────────────────────────────────

export default function StickiesApp({ windowId, props }) {
	const [notes, setNotes] = useState(load);
	const [lastAddedId, setLastAddedId] = useState(null);
	const dragRef = useRef(null);
	const boardRef = useRef(null);
	const notesRef = useRef(notes);

	// Keep notesRef in sync for drag handler
	useEffect(() => { notesRef.current = notes; }, [notes]);

	const addNote = useCallback(() => {
		setNotes(prev => {
			if (prev.length >= MAX_NOTES) return prev;
			const colorIdx = prev.length % COLORS.length;
			const offset = (prev.length * 24) % 100;
			const newNote = {
				id: uid(),
				text: "",
				color: COLORS[colorIdx].bg,
				x: 20 + offset,
				y: 20 + offset,
				pinned: false,
			};
			const next = [...prev, newNote];
			save(next);
			setLastAddedId(newNote.id);
			return next;
		});
	}, []);

	const updateNote = useCallback((id, patch) => {
		setNotes(prev => {
			const next = prev.map(n => n.id === id ? { ...n, ...patch } : n);
			save(next);
			return next;
		});
	}, []);

	const deleteNote = useCallback((id) => {
		setNotes(prev => {
			const next = prev.filter(n => n.id !== id);
			save(next);
			return next;
		});
		setLastAddedId(cur => cur === id ? null : cur);
	}, []);

	const bringToFront = useCallback((id) => {
		setNotes(prev => {
			const idx = prev.findIndex(n => n.id === id);
			if (idx < 0 || idx === prev.length - 1) return prev;
			const note = prev[idx];
			const next = [...prev.filter(n => n.id !== id), note];
			save(next);
			return next;
		});
	}, []);

	const onNoteMouseDown = useCallback((e, noteId) => {
		const tag = e.target.tagName;
		if (tag === "TEXTAREA" || tag === "BUTTON" || tag === "INPUT") return;
		e.preventDefault();
		bringToFront(noteId);
		const note = notesRef.current.find(n => n.id === noteId);
		if (note) {
			dragRef.current = {
				noteId,
				startX: e.clientX,
				startY: e.clientY,
				origX: note.x,
				origY: note.y,
			};
		}
	}, [bringToFront]);

	useEffect(() => {
		const onMouseMove = (e) => {
			if (!dragRef.current) return;
			const { noteId, startX, startY, origX, origY } = dragRef.current;
			const board = boardRef.current;
			const bw = board ? board.clientWidth : 800;
			const bh = board ? board.clientHeight : 600;
			const nx = Math.max(0, Math.min(bw - 60, origX + (e.clientX - startX)));
			const ny = Math.max(0, Math.min(bh - 40, origY + (e.clientY - startY)));
			updateNote(noteId, { x: nx, y: ny });
		};
		const onMouseUp = () => { dragRef.current = null; };
		window.addEventListener("mousemove", onMouseMove);
		window.addEventListener("mouseup", onMouseUp);
		return () => {
			window.removeEventListener("mousemove", onMouseMove);
			window.removeEventListener("mouseup", onMouseUp);
		};
	}, [updateNote]);

	return (
		<div className="sticky-root">
			<div className="sticky-toolbar">
				<div className="sticky-toolbar-brand">
					<Icon name="stickies" size={16} />
					<span className="sticky-toolbar-title">Stickies</span>
				</div>
				<div className="sticky-toolbar-end">
					<span className="sticky-toolbar-count">{notes.length}/{MAX_NOTES}</span>
					<button
						className="sticky-add-btn"
						onClick={addNote}
						disabled={notes.length >= MAX_NOTES}
						aria-label="Add new sticky note"
					>
						<span className="sticky-add-btn-icon" aria-hidden="true">+</span>
						New Note
					</button>
				</div>
			</div>

			<div className="sticky-board" ref={boardRef}>
				{notes.length === 0 && (
					<div className="sticky-empty" aria-label="No notes yet">
						<span className="sticky-empty-icon"><Icon name="stickies" size={38} /></span>
						<span className="sticky-empty-title">No sticky notes yet</span>
						<span className="sticky-empty-hint">Click "New Note" to get started</span>
					</div>
				)}

				{notes.map((note, idx) => (
					<StickyNote
						key={note.id}
						note={note}
						zIndex={idx + 1}
						autoFocus={note.id === lastAddedId}
						onUpdate={updateNote}
						onDelete={deleteNote}
						onBringToFront={bringToFront}
						onMouseDown={onNoteMouseDown}
					/>
				))}
			</div>
		</div>
	);
}
