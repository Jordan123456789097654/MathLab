import { useState, useRef, useEffect } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function timeStr(ts) {
	if (!ts) return "";
	return new Date(ts).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function ChatSearch({ onClose, onJumpToMessage, channels, currentChannelId }) {
	const [query, setQuery] = useState("");
	const [channelFilter, setChannelFilter] = useState(currentChannelId || "");
	const [results, setResults] = useState(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const inputRef = useRef(null);
	const debounceRef = useRef(null);
	const reqSeqRef = useRef(0);

	useEffect(() => {
		inputRef.current?.focus();
		return () => {
			if (debounceRef.current) clearTimeout(debounceRef.current);
		};
	}, []);

	const doSearch = (q, ch) => {
		if (debounceRef.current) clearTimeout(debounceRef.current);
		if (!q.trim() || q.length > 200) {
			setResults(null);
			setLoading(false);
			return;
		}
		const seq = ++reqSeqRef.current;
		debounceRef.current = setTimeout(async () => {
			setLoading(true);
			setError("");
			try {
				const params = new URLSearchParams({ q: q.trim(), limit: 50 });
				if (ch) params.set("channel", ch);
				const data = await api("GET", `${BASE}/search?${params}`);
				if (seq !== reqSeqRef.current) return;
				setResults(data.results || []);
			} catch (e) {
				if (seq !== reqSeqRef.current) return;
				setError(e.message);
				setResults([]);
			} finally {
				if (seq === reqSeqRef.current) setLoading(false);
			}
		}, 350);
	};

	const handleQueryChange = (e) => {
		const v = e.target.value;
		setQuery(v);
		doSearch(v, channelFilter);
	};

	const handleChannelChange = (e) => {
		const v = e.target.value;
		setChannelFilter(v);
		doSearch(query, v);
	};

	const jumpToMessage = (msg) => {
		if (onJumpToMessage) {
			onJumpToMessage(msg);
		} else {
			onClose?.();
		}
	};

	return (
		<div className="c2-search-overlay">
			<div className="c2-search-input-row">
				<Icon name="search" size={18} />
				<input
					ref={inputRef}
					className="c2-search-input"
					placeholder="Search messages… (max 200 chars)"
					value={query}
					onChange={handleQueryChange}
					maxLength={200}
				/>
				{(channels?.length > 0) && (
					<select
						style={{
							background: "#40444b",
							border: "none",
							color: "#dcddde",
							padding: "8px 10px",
							borderRadius: 6,
							fontSize: 13,
							outline: "none",
						}}
						value={channelFilter}
						onChange={handleChannelChange}
					>
						<option value="">All channels</option>
						{channels.map((ch) => (
							<option key={ch.id} value={ch.id}>#{ch.name}</option>
						))}
					</select>
				)}
				<button className="c2-search-close" onClick={onClose} title="Close search">
					<Icon name="close" size={18} />
				</button>
			</div>

			{error && <div className="c2-banner error">{error}</div>}

			<div className="c2-search-results">
				{loading && (
					<div style={{ color: "#8e9297", fontSize: 13, textAlign: "center", padding: 16 }}>
						Searching…
					</div>
				)}
				{!loading && results !== null && results.length === 0 && (
					<div style={{ color: "#8e9297", fontSize: 13, textAlign: "center", padding: 16 }}>
						No results found.
					</div>
				)}
				{!loading && results !== null && results.map((msg) => (
					<div
						key={msg.id}
						className="c2-search-result"
						onClick={() => jumpToMessage(msg)}
					>
						<div className="c2-search-result-meta">
							<span style={{ color: colorFor(msg.author?.name || "?"), fontWeight: 700 }}>
								{msg.author?.displayName || msg.author?.name}
							</span>
							{" "}
							{msg.channelId
								? <span>in #{(channels || []).find((c) => c.id === msg.channelId)?.name || msg.channelId}</span>
								: <span>in DM</span>
							}
							{" · "}
							<span>{timeStr(msg.createdAt)}</span>
						</div>
						<div className="c2-search-result-text">
							{(msg.text || "").slice(0, 200)}
						</div>
					</div>
				))}
				{results === null && !loading && (
					<div style={{ color: "#8e9297", fontSize: 13, textAlign: "center", padding: 32 }}>
						Type to search messages.
					</div>
				)}
			</div>
		</div>
	);
}
