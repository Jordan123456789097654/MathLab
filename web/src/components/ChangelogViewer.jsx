import { useMemo, useState } from "react";
import { CHANGELOG } from "../changelog.js";
import "./changelogViewer.css";

const FILTERS = [
	{ id: "all", label: "All" },
	{ id: "browser", label: "Browser & Proxy" },
	{ id: "chat", label: "Chat & Voice" },
	{ id: "desktop", label: "Desktop & UI" },
	{ id: "security", label: "Security & Admin" },
	{ id: "apps", label: "Apps & Games" },
];

function classifyTag(prefix) {
	const p = prefix.toLowerCase();
	if (p.includes("browser") || p.includes("proxy") || p.includes("cloak") || p.includes("adblock") || p.includes("extension")) {
		return "browser";
	}
	if (p.includes("chat") || p.includes("voice") || p.includes("gif") || p.includes("klipy") || p.includes("dm") || p.includes("flair") || p.includes("profile") || p.includes("event") || p.includes("lobby")) {
		return "chat";
	}
	if (p.includes("security") || p.includes("auth") || p.includes("admin") || p.includes("safety") || p.includes("account") || p.includes("privacy") || p.includes("anti-") || p.includes("impersonation") || p.includes("harassment")) {
		return "security";
	}
	if (p.includes("desktop") || p.includes("shelf") || p.includes("wallpaper") || p.includes("bell") || p.includes("verse") || p.includes("window") || p.includes("lock") || p.includes("display") || p.includes("startup") || p.includes("quick settings") || p.includes("notification") || p.includes("settings")) {
		return "desktop";
	}
	return "apps";
}

function parseChange(raw) {
	const idx = raw.indexOf(":");
	if (idx > 0 && idx < 42) {
		const prefix = raw.slice(0, idx).trim();
		const body = raw.slice(idx + 1).trim();
		return { prefix, body, bucket: classifyTag(prefix) };
	}
	return { prefix: "Update", body: raw, bucket: classifyTag(raw) };
}

function renderInlineCode(text) {
	const parts = String(text).split(/(`[^`]+`)/g);
	return parts.map((part, i) => {
		if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
			return <code key={i}>{part.slice(1, -1)}</code>;
		}
		return <span key={i}>{part}</span>;
	});
}

export default function ChangelogViewer({ maxReleases = null }) {
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all");
	const [expanded, setExpanded] = useState(() => ({
		[CHANGELOG[0]?.version]: true,
	}));

	const sourceReleases = useMemo(
		() => (maxReleases ? CHANGELOG.slice(0, maxReleases) : CHANGELOG),
		[maxReleases]
	);

	const filteredReleases = useMemo(() => {
		const q = query.trim().toLowerCase();
		return sourceReleases
			.map((rel, idx) => {
				const parsed = rel.changes.map(parseChange).filter((item) => {
					if (filter !== "all" && item.bucket !== filter) return false;
					if (!q) return true;
					return (
						rel.version.toLowerCase().includes(q) ||
						rel.date.toLowerCase().includes(q) ||
						item.prefix.toLowerCase().includes(q) ||
						item.body.toLowerCase().includes(q)
					);
				});
				return { ...rel, isLatest: idx === 0, items: parsed };
			})
			.filter((rel) => rel.items.length > 0);
	}, [sourceReleases, query, filter]);

	const hasActiveFilter = Boolean(query.trim()) || filter !== "all";
	const allOpen = filteredReleases.length > 0 && filteredReleases.every((r) => expanded[r.version]);

	const toggleRelease = (ver) => {
		setExpanded((prev) => ({ ...prev, [ver]: !prev[ver] }));
	};

	const toggleAll = () => {
		if (allOpen) {
			setExpanded({ [CHANGELOG[0]?.version]: true });
		} else {
			const next = {};
			for (const r of filteredReleases) next[r.version] = true;
			setExpanded(next);
		}
	};

	return (
		<div className="clv-wrap">
			<div className="clv-toolbar">
				<div className="clv-search-row">
					<div className="clv-search-box">
						<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
							<circle cx="11" cy="11" r="7" />
							<path d="m20 20-3.5-3.5" />
						</svg>
						<input
							type="search"
							className="clv-search-input"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Search updates, features, fixes..."
							aria-label="Search changelog"
						/>
						{query && (
							<button type="button" className="clv-clear-btn" onClick={() => setQuery("")}>
								Clear
							</button>
						)}
					</div>
					<button type="button" className="clv-toggle-all" onClick={toggleAll}>
						{allOpen ? "Collapse old" : "Expand all"}
					</button>
				</div>

				<div className="clv-pills" role="tablist" aria-label="Filter changelog by category">
					{FILTERS.map((f) => (
						<button
							key={f.id}
							type="button"
							role="tab"
							aria-selected={filter === f.id}
							className={"clv-pill" + (filter === f.id ? " is-active" : "")}
							onClick={() => setFilter(f.id)}
						>
							{f.label}
						</button>
					))}
				</div>
			</div>

			{filteredReleases.length === 0 ? (
				<div className="clv-empty">No changelog entries match your filter.</div>
			) : (
				<div className="clv-releases">
					{filteredReleases.map((rel) => {
						const isOpen = hasActiveFilter || Boolean(expanded[rel.version]);
						return (
							<section
								key={rel.version}
								className={"clv-card" + (rel.isLatest ? " is-latest" : "") + (isOpen ? " is-open" : "")}
							>
								<button
									type="button"
									className="clv-card-head"
									aria-expanded={isOpen}
									onClick={() => toggleRelease(rel.version)}
								>
									<span className="clv-card-left">
										<span className="clv-ver">Version {rel.version}</span>
										{rel.isLatest && <span className="clv-badge-latest">Latest</span>}
										<span className="clv-date">{rel.date}</span>
									</span>
									<span className="clv-card-right">
										<span className="clv-count">
											{rel.items.length} {rel.items.length === 1 ? "update" : "updates"}
										</span>
										<span className="clv-chevron" aria-hidden="true">
											<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
												<path d="m6 9 6 6 6-6" />
											</svg>
										</span>
									</span>
								</button>

								{isOpen && (
									<ul className="clv-list">
										{rel.items.map((item, idx) => (
											<li key={`${rel.version}-${idx}`} className="clv-item">
												<span className={`clv-tag clv-tag--${item.bucket}`}>{item.prefix}</span>
												<span className="clv-text">{renderInlineCode(item.body)}</span>
											</li>
										))}
									</ul>
								)}
							</section>
						);
					})}
				</div>
			)}
		</div>
	);
}
