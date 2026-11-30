import { useState } from "react";
import "../library-productivity.css";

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

export default function TodoApp({ windowId, props }) {
	const [items, setItems] = useState(load);
	const [text, setText] = useState("");
	const [due, setDue] = useState("");
	const [filter, setFilter] = useState("all");

	const persist = (next) => { setItems(next); save(next); };

	const add = () => {
		const trimmed = text.trim();
		if (!trimmed) return;
		persist([
			...items,
			{
				id: uid(),
				text: trimmed,
				done: false,
				due,
				created: Date.now(),
			},
		]);
		setText("");
		setDue("");
	};

	const toggle = (id) => persist(items.map(i => i.id === id ? { ...i, done: !i.done } : i));
	const remove = (id) => persist(items.filter(i => i.id !== id));

	const visible = items.filter(i => {
		if (filter === "active") return !i.done;
		if (filter === "done") return i.done;
		return true;
	});

	const activeCount = items.filter(i => !i.done).length;

	return (
		<div className="os-prod-todo">
			<div className="os-prod-todo-add">
				<input
					className="os-prod-input os-prod-flex1"
					placeholder="Add a task…"
					value={text}
					maxLength={200}
					onChange={e => setText(e.target.value)}
					onKeyDown={e => { if (e.key === "Enter") add(); }}
				/>
				<input
					className="os-prod-input"
					type="date"
					value={due}
					onChange={e => setDue(e.target.value)}
					aria-label="Due date"
					style={{ width: "140px" }}
				/>
				<button className="os-prod-btn os-prod-btn-primary" onClick={add}>Add</button>
			</div>

			<div className="os-prod-todo-filters">
				{["all", "active", "done"].map(f => (
					<button
						key={f}
						className={"os-prod-filter-btn" + (filter === f ? " os-prod-active" : "")}
						onClick={() => setFilter(f)}
					>
						{f.charAt(0).toUpperCase() + f.slice(1)}
					</button>
				))}
				<span className="os-prod-muted" style={{ marginLeft: "auto" }}>
					{activeCount} left
				</span>
			</div>

			<ul className="os-prod-todo-list" role="list">
				{visible.length === 0 && (
					<li className="os-prod-muted os-prod-todo-empty">Nothing here</li>
				)}
				{visible.map(item => (
					<li
						key={item.id}
						className={"os-prod-todo-item" + (item.done ? " os-prod-done" : "")}
					>
						<button
							className="os-prod-todo-check"
							role="checkbox"
							aria-checked={item.done}
							onClick={() => toggle(item.id)}
							aria-label={item.done ? "Mark incomplete" : "Mark complete"}
						>
							{item.done ? "✓" : ""}
						</button>
						<div className="os-prod-todo-text">
							<span>{item.text}</span>
							{item.due && <span className="os-prod-todo-due">{item.due}</span>}
						</div>
						<button
							className="os-prod-btn-icon os-prod-btn-danger"
							onClick={() => remove(item.id)}
							aria-label={"Delete task: " + item.text}
						>
							&#10005;
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}
