import { useState } from "react";
import "../library-productivity.css";

const STORAGE_KEY = "mathlabos-calendar-v1";

function loadEvents() {
	try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"); } catch { return {}; }
}

function saveEvents(data) {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function dateKey(year, month, day) {
	return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function daysInMonth(year, month) {
	return new Date(year, month + 1, 0).getDate();
}

function firstDayOfMonth(year, month) {
	return new Date(year, month, 1).getDay();
}

const MONTH_NAMES = [
	"January","February","March","April","May","June",
	"July","August","September","October","November","December",
];
const DAY_NAMES = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function uid() {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export default function CalendarApp({ windowId, props }) {
	const today = new Date();
	const [year, setYear] = useState(today.getFullYear());
	const [month, setMonth] = useState(today.getMonth());
	const [events, setEvents] = useState(loadEvents);
	const [selectedDay, setSelectedDay] = useState(null);
	const [editingEvent, setEditingEvent] = useState(null);
	const [form, setForm] = useState({ title: "", time: "", note: "" });

	const prevMonth = () => {
		if (month === 0) { setYear(y => y - 1); setMonth(11); }
		else setMonth(m => m - 1);
	};

	const nextMonth = () => {
		if (month === 11) { setYear(y => y + 1); setMonth(0); }
		else setMonth(m => m + 1);
	};

	const openDay = (day) => {
		setSelectedDay(day);
		setEditingEvent(null);
		setForm({ title: "", time: "", note: "" });
	};

	const startAdd = () => {
		setEditingEvent({ id: null });
		setForm({ title: "", time: "", note: "" });
	};

	const startEdit = (evt) => {
		setEditingEvent(evt);
		setForm({ title: evt.title, time: evt.time, note: evt.note });
	};

	const cancelEdit = () => {
		setEditingEvent(null);
		setForm({ title: "", time: "", note: "" });
	};

	const saveEvent = () => {
		if (!form.title.trim()) return;
		const key = dateKey(year, month, selectedDay);
		const list = events[key] ?? [];
		let next;
		if (editingEvent?.id) {
			next = list.map(e => e.id === editingEvent.id ? { ...e, ...form } : e);
		} else {
			next = [...list, { id: uid(), title: form.title.trim(), time: form.time, note: form.note }];
		}
		const updated = { ...events, [key]: next };
		setEvents(updated);
		saveEvents(updated);
		setEditingEvent(null);
		setForm({ title: "", time: "", note: "" });
	};

	const deleteEvent = (evtId) => {
		const key = dateKey(year, month, selectedDay);
		const list = (events[key] ?? []).filter(e => e.id !== evtId);
		const updated = { ...events, [key]: list };
		setEvents(updated);
		saveEvents(updated);
		if (editingEvent?.id === evtId) cancelEdit();
	};

	const days = daysInMonth(year, month);
	const firstDay = firstDayOfMonth(year, month);
	const cells = [];
	for (let i = 0; i < firstDay; i++) cells.push(null);
	for (let d = 1; d <= days; d++) cells.push(d);

	const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
	const selectedKey = selectedDay ? dateKey(year, month, selectedDay) : null;
	const selectedEvents = selectedKey ? (events[selectedKey] ?? []) : [];

	return (
		<div className="os-prod-cal">
			<div className="os-prod-cal-main">
				<div className="os-prod-cal-header">
					<button className="os-prod-btn-icon" onClick={prevMonth} aria-label="Previous month">&#8249;</button>
					<span className="os-prod-cal-title">{MONTH_NAMES[month]} {year}</span>
					<button className="os-prod-btn-icon" onClick={nextMonth} aria-label="Next month">&#8250;</button>
				</div>
				<div className="os-prod-cal-grid">
					{DAY_NAMES.map(d => (
						<div key={d} className="os-prod-cal-dayname">{d}</div>
					))}
					{cells.map((d, i) => {
						if (d === null) return <div key={"e" + i} />;
						const key = dateKey(year, month, d);
						const isToday = key === todayKey;
						const hasEvents = (events[key]?.length ?? 0) > 0;
						const isSelected = d === selectedDay;
						let cls = "os-prod-cal-day";
						if (isToday) cls += " os-prod-today";
						if (isSelected) cls += " os-prod-selected";
						return (
							<button
								key={d}
								className={cls}
								onClick={() => openDay(d)}
								aria-label={MONTH_NAMES[month] + " " + d}
								aria-current={isToday ? "date" : undefined}
							>
								{d}
								{hasEvents && <span className="os-prod-event-dot" aria-hidden="true" />}
							</button>
						);
					})}
				</div>
			</div>

			{selectedDay !== null && (
				<div className="os-prod-cal-panel">
					<div className="os-prod-cal-panel-header">
						<span>{MONTH_NAMES[month]} {selectedDay}</span>
						<button className="os-prod-btn-icon" onClick={() => setSelectedDay(null)} aria-label="Close panel">&#10005;</button>
					</div>

					{editingEvent ? (
						<div className="os-prod-cal-form">
							<input
								className="os-prod-input"
								placeholder="Title *"
								value={form.title}
								maxLength={80}
								autoFocus
								onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
								onKeyDown={e => { if (e.key === "Enter") saveEvent(); if (e.key === "Escape") cancelEdit(); }}
							/>
							<input
								className="os-prod-input"
								type="time"
								value={form.time}
								onChange={e => setForm(f => ({ ...f, time: e.target.value }))}
								aria-label="Event time"
							/>
							<textarea
								className="os-prod-input os-prod-textarea"
								placeholder="Note (optional)"
								value={form.note}
								maxLength={500}
								onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
							/>
							<div className="os-prod-row">
								<button className="os-prod-btn os-prod-btn-primary" onClick={saveEvent}>Save</button>
								<button className="os-prod-btn" onClick={cancelEdit}>Cancel</button>
							</div>
						</div>
					) : (
						<>
							<button className="os-prod-btn os-prod-btn-primary os-prod-w100" onClick={startAdd}>
								+ Add event
							</button>
							<div className="os-prod-event-list">
								{selectedEvents.length === 0 && (
									<p className="os-prod-muted" style={{ margin: 0, padding: "4px 0" }}>No events</p>
								)}
								{selectedEvents.map(evt => (
									<div key={evt.id} className="os-prod-event-item">
										<div className="os-prod-event-info">
											{evt.time && <span className="os-prod-event-time">{evt.time}</span>}
											<span className="os-prod-event-title">{evt.title}</span>
											{evt.note && <p className="os-prod-event-note">{evt.note}</p>}
										</div>
										<div className="os-prod-row">
											<button className="os-prod-btn os-prod-btn-sm" onClick={() => startEdit(evt)}>Edit</button>
											<button
												className="os-prod-btn os-prod-btn-sm os-prod-btn-danger"
												onClick={() => deleteEvent(evt.id)}
											>
												Del
											</button>
										</div>
									</div>
								))}
							</div>
						</>
					)}
				</div>
			)}
		</div>
	);
}
