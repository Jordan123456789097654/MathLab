import { useState, useCallback } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/calendar.css";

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
const DAY_SHORT = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function uid() {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function formatTime(t) {
	if (!t) return null;
	const [h, m] = t.split(":").map(Number);
	const ampm = h >= 12 ? "PM" : "AM";
	const hh = h % 12 || 12;
	return `${hh}:${String(m).padStart(2, "0")} ${ampm}`;
}

const EMPTY_FORM = { title: "", time: "", note: "" };

export default function CalendarApp({ windowId, props }) {
	const today = new Date();
	const [year, setYear] = useState(today.getFullYear());
	const [month, setMonth] = useState(today.getMonth());
	const [events, setEvents] = useState(loadEvents);
	const [selectedDay, setSelectedDay] = useState(null);
	const [editingEvent, setEditingEvent] = useState(null); // null | { id: string|null }
	const [form, setForm] = useState(EMPTY_FORM);
	const [titleError, setTitleError] = useState(false);

	const prevMonth = useCallback(() => {
		setMonth(m => {
			if (m === 0) { setYear(y => y - 1); return 11; }
			return m - 1;
		});
	}, []);

	const nextMonth = useCallback(() => {
		setMonth(m => {
			if (m === 11) { setYear(y => y + 1); return 0; }
			return m + 1;
		});
	}, []);

	const openDay = useCallback((day) => {
		setSelectedDay(day);
		setEditingEvent(null);
		setForm(EMPTY_FORM);
		setTitleError(false);
	}, []);

	const startAdd = useCallback(() => {
		setEditingEvent({ id: null });
		setForm(EMPTY_FORM);
		setTitleError(false);
	}, []);

	const startEdit = useCallback((evt) => {
		setEditingEvent(evt);
		setForm({ title: evt.title, time: evt.time ?? "", note: evt.note ?? "" });
		setTitleError(false);
	}, []);

	const cancelEdit = useCallback(() => {
		setEditingEvent(null);
		setForm(EMPTY_FORM);
		setTitleError(false);
	}, []);

	const saveEvent = useCallback(() => {
		if (!form.title.trim()) {
			setTitleError(true);
			return;
		}
		const key = dateKey(year, month, selectedDay);
		const list = events[key] ?? [];
		let next;
		if (editingEvent?.id) {
			next = list.map(e => e.id === editingEvent.id
				? { ...e, title: form.title.trim(), time: form.time, note: form.note }
				: e
			);
		} else {
			next = [...list, { id: uid(), title: form.title.trim(), time: form.time, note: form.note }];
		}
		const updated = { ...events, [key]: next };
		setEvents(updated);
		saveEvents(updated);
		setEditingEvent(null);
		setForm(EMPTY_FORM);
		setTitleError(false);
	}, [form, year, month, selectedDay, events, editingEvent]);

	const deleteEvent = useCallback((evtId) => {
		const key = dateKey(year, month, selectedDay);
		const list = (events[key] ?? []).filter(e => e.id !== evtId);
		const updated = { ...events, [key]: list };
		setEvents(updated);
		saveEvents(updated);
		if (editingEvent?.id === evtId) cancelEdit();
	}, [year, month, selectedDay, events, editingEvent, cancelEdit]);

	const handleFormKey = useCallback((e) => {
		if (e.key === "Enter" && !e.shiftKey && e.target.tagName !== "TEXTAREA") saveEvent();
		if (e.key === "Escape") cancelEdit();
	}, [saveEvent, cancelEdit]);

	// Build calendar cells
	const days = daysInMonth(year, month);
	const firstDay = firstDayOfMonth(year, month);
	const cells = [];
	for (let i = 0; i < firstDay; i++) cells.push(null);
	for (let d = 1; d <= days; d++) cells.push(d);

	const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
	const selectedKey = selectedDay != null ? dateKey(year, month, selectedDay) : null;
	const selectedEvents = selectedKey ? (events[selectedKey] ?? []) : [];

	// Format selected date for panel header
	const selectedDateLabel = selectedDay != null
		? `${DAY_SHORT[new Date(year, month, selectedDay).getDay()]}, ${MONTH_NAMES[month].slice(0, 3)} ${selectedDay}`
		: "";

	return (
		<div className="cal-root">
			{/* App header */}
			<div className="cal-app-header">
				<Icon name="calendar" size={16} />
				<span className="cal-app-title">Calendar</span>
			</div>

			{/* Body */}
			<div className="cal-body">
				{/* Left: month grid */}
				<div className="cal-main">
					{/* Month navigation */}
					<div className="cal-nav">
						<button
							className="cal-nav-btn"
							onClick={prevMonth}
							aria-label="Previous month"
						>
							&#8249;
						</button>
						<span className="cal-month-label">{MONTH_NAMES[month]} {year}</span>
						<button
							className="cal-nav-btn"
							onClick={nextMonth}
							aria-label="Next month"
						>
							&#8250;
						</button>
					</div>

					{/* Day-of-week labels */}
					<div className="cal-dow-row" aria-hidden="true">
						{["S","M","T","W","T","F","S"].map((d, i) => (
							<div key={i} className="cal-dow">{d}</div>
						))}
					</div>

					{/* Calendar grid */}
					<div className="cal-grid" role="grid" aria-label={`${MONTH_NAMES[month]} ${year}`}>
						{cells.map((d, i) => {
							if (d === null) {
								return <div key={"e" + i} role="gridcell" aria-hidden="true" />;
							}
							const key = dateKey(year, month, d);
							const isToday = key === todayKey;
							const hasEvents = (events[key]?.length ?? 0) > 0;
							const isSelected = d === selectedDay;
							const eventCount = events[key]?.length ?? 0;

							let cls = "cal-cell";
							if (isToday) cls += " cal-cell--today";
							if (isSelected) cls += " cal-cell--selected";

							return (
								<button
									key={d}
									role="gridcell"
									className={cls}
									onClick={() => openDay(d)}
									aria-label={`${MONTH_NAMES[month]} ${d}${hasEvents ? `, ${eventCount} event${eventCount !== 1 ? "s" : ""}` : ""}`}
									aria-current={isToday ? "date" : undefined}
									aria-pressed={isSelected}
								>
									<span>{d}</span>
									{hasEvents && (
										<div className="cal-dot" aria-hidden="true">
											<span className="cal-dot-pip" />
											{eventCount > 1 && <span className="cal-dot-pip" />}
										</div>
									)}
								</button>
							);
						})}
					</div>
				</div>

				{/* Right: event panel (shown when a day is selected) */}
				{selectedDay != null && (
					<div className="cal-panel" aria-label="Events panel">
						{/* Panel header */}
						<div className="cal-panel-header">
							<span className="cal-panel-date">{selectedDateLabel}</span>
							<button
								className="cal-panel-close"
								onClick={() => { setSelectedDay(null); setEditingEvent(null); }}
								aria-label="Close panel"
							>
								&#10005;
							</button>
						</div>

						{/* Panel body */}
						<div className="cal-panel-body">
							{editingEvent ? (
								/* Add / Edit form */
								<div className="cal-form" onKeyDown={handleFormKey}>
									<div>
										<div className="cal-form-label" style={{ marginBottom: 4 }}>
											{editingEvent.id ? "Edit event" : "New event"}
										</div>
										<input
											className={`cal-input${titleError ? " cal-input--error" : ""}`}
											placeholder="Title *"
											value={form.title}
											maxLength={80}
											autoFocus
											onChange={e => { setForm(f => ({ ...f, title: e.target.value })); setTitleError(false); }}
											aria-label="Event title"
											aria-required="true"
											style={titleError ? { borderColor: "var(--os-danger)" } : undefined}
										/>
										{titleError && (
											<div style={{ fontSize: "0.72rem", color: "var(--os-danger)", marginTop: 3 }}>
												Title is required
											</div>
										)}
									</div>
									<input
										className="cal-input"
										type="time"
										value={form.time}
										onChange={e => setForm(f => ({ ...f, time: e.target.value }))}
										aria-label="Event time"
									/>
									<textarea
										className="cal-input cal-textarea"
										placeholder="Note (optional)"
										value={form.note}
										maxLength={500}
										onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
										aria-label="Event note"
									/>
									<div className="cal-form-actions">
										<button className="cal-btn" onClick={cancelEdit}>
											Cancel
										</button>
										<button className="cal-btn cal-btn--primary" onClick={saveEvent}>
											{editingEvent.id ? "Save" : "Add"}
										</button>
									</div>
								</div>
							) : (
								<>
									{/* Add button */}
									<button className="cal-add-btn" onClick={startAdd}>
										<svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
											<path d="M6.5 1v11M1 6.5h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
										</svg>
										Add event
									</button>

									{/* Event list */}
									<div className="cal-event-list">
										{selectedEvents.length === 0 ? (
											<div className="cal-empty-state">
												<span className="cal-empty-icon" aria-hidden="true">📅</span>
												No events yet
											</div>
										) : (
											selectedEvents.map(evt => (
												<div key={evt.id} className="cal-event-card">
													<div className="cal-event-card-body">
														{evt.time && (
															<div className="cal-event-card-time">
																<svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
																	<circle cx="5" cy="5" r="4.25" stroke="currentColor" strokeWidth="1.5" />
																	<path d="M5 2.5V5l1.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
																</svg>
																{formatTime(evt.time)}
															</div>
														)}
														<div className="cal-event-card-title">{evt.title}</div>
														{evt.note && (
															<p className="cal-event-card-note">{evt.note}</p>
														)}
													</div>
													<div className="cal-event-card-actions">
														<button
															className="cal-event-action-btn"
															onClick={() => startEdit(evt)}
															aria-label={`Edit "${evt.title}"`}
														>
															<svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
																<path d="M7.5 1.5L8.5 2.5l-5 5H2.5v-1l5-5z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
															</svg>
															Edit
														</button>
														<button
															className="cal-event-action-btn cal-event-action-btn--danger"
															onClick={() => deleteEvent(evt.id)}
															aria-label={`Delete "${evt.title}"`}
														>
															<svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
																<path d="M2 3h6M4 3V2h2v1M4.5 4.5v3M5.5 4.5v3M3 3l.5 5h3L7 3H3z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
															</svg>
															Delete
														</button>
													</div>
												</div>
											))
										)}
									</div>
								</>
							)}
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
