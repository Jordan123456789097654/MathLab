import { useState, useRef } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/todo.css";

const STORAGE_KEY = "mathlabos-todo-v1";

function load() {
	try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"); } catch { return []; }
}

function save(data) {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function uid() {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

function formatDate(dateStr) {
	if (!dateStr) return null;
	const [y, m, d] = dateStr.split("-").map(Number);
	return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function isOverdue(dateStr) {
	if (!dateStr) return false;
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	const [y, m, d] = dateStr.split("-").map(Number);
	return new Date(y, m - 1, d) < today;
}

export default function TodoApp({ windowId, props }) {
	const [items, setItems] = useState(load);
	const [text, setText] = useState("");
	const [due, setDue] = useState("");
	const [filter, setFilter] = useState("all");
	const [editId, setEditId] = useState(null);
	const [editText, setEditText] = useState("");
	const inputRef = useRef(null);

	const persist = (next) => { setItems(next); save(next); };

	const add = () => {
		const trimmed = text.trim();
		if (!trimmed) return;
		persist([
			...items,
			{ id: uid(), text: trimmed, done: false, due, created: Date.now() },
		]);
		setText("");
		setDue("");
		inputRef.current?.focus();
	};

	const toggle = (id) => persist(items.map(i => i.id === id ? { ...i, done: !i.done } : i));
	const remove = (id) => persist(items.filter(i => i.id !== id));

	const startEdit = (item) => {
		setEditId(item.id);
		setEditText(item.text);
	};

	const commitEdit = () => {
		if (!editId) return;
		const trimmed = editText.trim();
		if (trimmed) {
			persist(items.map(i => i.id === editId ? { ...i, text: trimmed } : i));
		}
		setEditId(null);
		setEditText("");
	};

	const cancelEdit = () => { setEditId(null); setEditText(""); };

	const counts = {
		all: items.length,
		active: items.filter(i => !i.done).length,
		done: items.filter(i => i.done).length,
	};

	const visible = items.filter(i => {
		if (filter === "active") return !i.done;
		if (filter === "done") return i.done;
		return true;
	});

	const emptyMessages = {
		all: "No tasks yet — add one above",
		active: "All caught up!",
		done: "Nothing completed yet",
	};

	return (
		<div className="todo-root">
			{/* ── Header ── */}
			<header className="todo-header">
				<Icon name="todo" size={20} className="todo-header-icon" />
				<h1 className="todo-header-title">To-Do</h1>
				<span className="todo-header-badge" aria-label={counts.active + " tasks remaining"}>
					{counts.active > 0 ? counts.active : ""}
				</span>
			</header>

			{/* ── Add row ── */}
			<div className="todo-add-row">
				<input
					ref={inputRef}
					className="todo-input todo-input-task"
					placeholder="Add a task…"
					value={text}
					maxLength={200}
					onChange={e => setText(e.target.value)}
					onKeyDown={e => { if (e.key === "Enter") add(); }}
					aria-label="New task"
				/>
				<input
					className="todo-input todo-input-date"
					type="date"
					value={due}
					onChange={e => setDue(e.target.value)}
					aria-label="Due date"
				/>
				<button
					className="todo-add-btn"
					onClick={add}
					disabled={!text.trim()}
					aria-label="Add task"
				>
					<span className="todo-add-plus" aria-hidden="true">+</span>
					Add
				</button>
			</div>

			{/* ── Filters ── */}
			<div className="todo-filters" role="group" aria-label="Filter tasks">
				{["all", "active", "done"].map(f => (
					<button
						key={f}
						className={"todo-filter-btn" + (filter === f ? " todo-filter-active" : "")}
						onClick={() => setFilter(f)}
						aria-pressed={filter === f}
					>
						{f.charAt(0).toUpperCase() + f.slice(1)}
						<span className="todo-filter-count" aria-hidden="true">{counts[f]}</span>
					</button>
				))}
				<span className="todo-tasks-left" aria-live="polite">
					{counts.active} task{counts.active !== 1 ? "s" : ""} left
				</span>
			</div>

			{/* ── Task list ── */}
			<ul className="todo-list" role="list">
				{visible.length === 0 && (
					<li className="todo-empty" role="listitem">
						<svg className="todo-empty-icon" viewBox="0 0 48 48" fill="none" aria-hidden="true" width="44" height="44">
							{filter === "done" ? (
								<>
									<rect x="6" y="6" width="36" height="36" rx="6" stroke="currentColor" strokeWidth="2.5"/>
									<path d="M15 24l7 7 11-14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
								</>
							) : (
								<>
									<rect x="6" y="6" width="36" height="36" rx="6" stroke="currentColor" strokeWidth="2.5"/>
									<path d="M18 24h12M24 18v12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
								</>
							)}
						</svg>
						<span className="todo-empty-text">{emptyMessages[filter]}</span>
					</li>
				)}

				{visible.map(item => (
					<li
						key={item.id}
						className={"todo-item" + (item.done ? " todo-item-done" : "")}
					>
						{/* Checkbox */}
						<button
							className={"todo-check" + (item.done ? " todo-check-done" : "")}
							onClick={() => toggle(item.id)}
							aria-label={item.done ? "Mark incomplete" : "Mark complete"}
							title={item.done ? "Mark incomplete" : "Mark complete"}
						>
							<svg viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
								<path
									className="todo-check-mark"
									d="M2.5 7L5.5 10L11.5 4"
									stroke="currentColor"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</button>

						{/* Body */}
						<div
							className="todo-item-body"
							onDoubleClick={() => !item.done && startEdit(item)}
							title={!item.done ? "Double-click to edit" : undefined}
						>
							{editId === item.id ? (
								<input
									className="todo-edit-input"
									value={editText}
									autoFocus
									onChange={e => setEditText(e.target.value)}
									onBlur={commitEdit}
									onKeyDown={e => {
										if (e.key === "Enter") commitEdit();
										if (e.key === "Escape") cancelEdit();
									}}
									maxLength={200}
									aria-label="Edit task"
								/>
							) : (
								<span className="todo-item-text">{item.text}</span>
							)}
							{item.due && editId !== item.id && (
								<span className={"todo-due-chip" + (!item.done && isOverdue(item.due) ? " todo-due-overdue" : "")}>
									{formatDate(item.due)}
								</span>
							)}
						</div>

						{/* Actions */}
						<div className="todo-item-actions">
							{!item.done && editId !== item.id && (
								<button
									className="todo-action-btn"
									onClick={() => startEdit(item)}
									aria-label={"Edit: " + item.text}
									title="Edit"
								>
									<svg viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="13" height="13">
										<path d="M9.5 2L12 4.5l-7 7H2.5V9L9.5 2z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
									</svg>
								</button>
							)}
							<button
								className="todo-action-btn todo-action-delete"
								onClick={() => remove(item.id)}
								aria-label={"Delete: " + item.text}
								title="Delete"
							>
								<svg viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="13" height="13">
									<path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
								</svg>
							</button>
						</div>
					</li>
				))}
			</ul>

			{/* ── Footer ── */}
			{counts.done > 0 && (
				<div className="todo-footer">
					<button
						className="todo-clear-btn"
						onClick={() => persist(items.filter(i => !i.done))}
					>
						Clear completed ({counts.done})
					</button>
				</div>
			)}
		</div>
	);
}
