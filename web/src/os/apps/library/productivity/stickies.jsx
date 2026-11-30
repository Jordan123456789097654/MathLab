import { useState, useEffect, useRef, useCallback } from "react";
import "../library-productivity.css";

const STORAGE_KEY = "mathlabos-stickies-v1";
const MAX_NOTES = 30;
const COLORS = [
	"#fef08a",
	"#bbf7d0",
	"#bfdbfe",
	"#fecaca",
	"#e9d5ff",
	"#fed7aa",
	"#f0fdf4",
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

export default function StickiesApp({ windowId, props }) {
	const [notes, setNotes] = useState(load);
	const dragRef = useRef(null);
	const boardRef = useRef(null);

	const persist = (next) => { setNotes(next); save(next); };

	const addNote = () => {
		if (notes.length >= MAX_NOTES) return;
		const color = COLORS[notes.length % COLORS.length];
		const offset = (notes.length * 22) % 120;
		persist([
			...notes,
			{ id: uid(), text: "", color, x: 20 + offset, y: 20 + offset },
		]);
	};

	const updateNote = useCallback((id, patch) => {
		setNotes(prev => {
			const next = prev.map(n => n.id === id ? { ...n, ...patch } : n);
			save(next);
			return next;
		});
	}, []);

	const deleteNote = (id) => persist(notes.filter(n => n.id !== id));

	const onHeaderMouseDown = (e, noteId) => {
		const tag = e.target.tagName;
		if (tag === "TEXTAREA" || tag === "BUTTON") return;
		e.preventDefault();
		const note = notes.find(n => n.id === noteId);
		if (!note) return;
		dragRef.current = { noteId, startX: e.clientX, startY: e.clientY, origX: note.x, origY: note.y };
	};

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
		<div className="os-prod-stickies-wrap">
			<div className="os-prod-stickies-toolbar">
				<button
					className="os-prod-btn os-prod-btn-primary"
					onClick={addNote}
					disabled={notes.length >= MAX_NOTES}
				>
					+ Note
				</button>
				<span className="os-prod-muted">{notes.length}/{MAX_NOTES}</span>
			</div>
			<div className="os-prod-stickies-board" ref={boardRef}>
				{notes.length === 0 && (
					<div className="os-prod-stickies-empty">
						Click "+ Note" to add a sticky note
					</div>
				)}
				{notes.map(note => (
					<div
						key={note.id}
						className="os-prod-sticky"
						style={{ left: note.x, top: note.y, background: note.color }}
						onMouseDown={e => onHeaderMouseDown(e, note.id)}
					>
						<div className="os-prod-sticky-header">
							<div className="os-prod-sticky-swatches" role="group" aria-label="Note colour">
								{COLORS.map(c => (
									<button
										key={c}
										className={"os-prod-sticky-swatch" + (note.color === c ? " os-prod-active" : "")}
										style={{ background: c }}
										onClick={() => updateNote(note.id, { color: c })}
										aria-label={"Set colour " + c}
										aria-pressed={note.color === c}
									/>
								))}
							</div>
							<button
								className="os-prod-btn-icon"
								style={{ color: "rgba(0,0,0,0.5)" }}
								onClick={() => deleteNote(note.id)}
								aria-label="Delete note"
							>
								&#10005;
							</button>
						</div>
						<textarea
							className="os-prod-sticky-text"
							value={note.text}
							maxLength={500}
							onChange={e => updateNote(note.id, { text: e.target.value })}
							placeholder="Type here…"
							aria-label="Sticky note text"
						/>
					</div>
				))}
			</div>
		</div>
	);
}
