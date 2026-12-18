// Built-in PDF & Markdown Reader for MathLabOS.
import { useEffect, useMemo, useRef, useState } from "react";

function isPdfFile(name = "", mime = "") {
	return mime === "application/pdf" || name.toLowerCase().endsWith(".pdf");
}

function isSafeHref(href) {
	if (!href) return false;
	const trimmed = href.trim();
	return trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/") || trimmed.startsWith("#");
}

function renderInline(text, keyPrefix) {
	const nodes = [];
	const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
	let lastIndex = 0;
	let match;
	let idx = 0;

	while ((match = pattern.exec(text)) !== null) {
		if (match.index > lastIndex) {
			nodes.push(text.slice(lastIndex, match.index));
		}
		const token = match[0];
		const key = `${keyPrefix}-${idx++}`;
		if (token.startsWith("`") && token.endsWith("`")) {
			nodes.push(
				<code key={key} style={{ background: "var(--os-surface2, rgba(128,128,128,0.16))", padding: "2px 6px", borderRadius: 5, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.9em" }}>
					{token.slice(1, -1)}
				</code>
			);
		} else if (token.startsWith("**") && token.endsWith("**")) {
			nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
		} else if (token.startsWith("*") && token.endsWith("*")) {
			nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
		} else if (token.startsWith("[")) {
			const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
			if (linkMatch && isSafeHref(linkMatch[2])) {
				nodes.push(
					<a
						key={key}
						href={linkMatch[2]}
						target="_blank"
						rel="noreferrer noopener"
						style={{ color: "var(--os-accent, #8ab4f8)", textDecoration: "underline" }}
					>
						{linkMatch[1]}
					</a>
				);
			} else {
				nodes.push(token);
			}
		}
		lastIndex = pattern.lastIndex;
	}
	if (lastIndex < text.length) {
		nodes.push(text.slice(lastIndex));
	}
	return nodes;
}

function MarkdownView({ source }) {
	const blocks = useMemo(() => {
		const lines = String(source || "").replace(/\r\n/g, "\n").split("\n");
		const out = [];
		let i = 0;

		while (i < lines.length) {
			const line = lines[i];

			// Fenced code block
			if (line.trim().startsWith("```")) {
				const lang = line.trim().slice(3).trim();
				const codeLines = [];
				i++;
				while (i < lines.length && !lines[i].trim().startsWith("```")) {
					codeLines.push(lines[i]);
					i++;
				}
				i++; // skip closing fence
				out.push({ type: "code", lang, text: codeLines.join("\n") });
				continue;
			}

			// Horizontal rule
			if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
				out.push({ type: "hr" });
				i++;
				continue;
			}

			// Headings
			const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
			if (headingMatch) {
				out.push({ type: "heading", level: headingMatch[1].length, text: headingMatch[2] });
				i++;
				continue;
			}

			// Blockquote
			if (line.trim().startsWith(">")) {
				const quoteLines = [];
				while (i < lines.length && lines[i].trim().startsWith(">")) {
					quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
					i++;
				}
				out.push({ type: "quote", text: quoteLines.join(" ") });
				continue;
			}

			// Unordered list
			if (/^\s*[-*+]\s+/.test(line)) {
				const items = [];
				while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
					items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
					i++;
				}
				out.push({ type: "ul", items });
				continue;
			}

			// Ordered list
			if (/^\s*\d+\.\s+/.test(line)) {
				const items = [];
				while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
					items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
					i++;
				}
				out.push({ type: "ol", items });
				continue;
			}

			// Blank line
			if (!line.trim()) {
				i++;
				continue;
			}

			// Paragraph
			const paraLines = [];
			while (
				i < lines.length &&
				lines[i].trim() &&
				!lines[i].trim().startsWith("```") &&
				!/^(#{1,6})\s+/.test(lines[i]) &&
				!lines[i].trim().startsWith(">") &&
				!/^\s*[-*+]\s+/.test(lines[i]) &&
				!/^\s*\d+\.\s+/.test(lines[i]) &&
				!/^\s*(?:---|\*\*\*|___)\s*$/.test(lines[i])
			) {
				paraLines.push(lines[i]);
				i++;
			}
			out.push({ type: "p", text: paraLines.join(" ") });
		}
		return out;
	}, [source]);

	return (
		<article className="os-reader-md" style={{ maxWidth: 760, margin: "0 auto", lineHeight: 1.65 }}>
			{blocks.map((b, idx) => {
				if (b.type === "hr") {
					return <hr key={idx} style={{ border: "none", borderTop: "1px solid var(--os-border, rgba(128,128,128,0.25))", margin: "20px 0" }} />;
				}
				if (b.type === "code") {
					return (
						<pre
							key={idx}
							style={{
								background: "var(--os-surface2, rgba(0,0,0,0.25))",
								border: "1px solid var(--os-border, rgba(128,128,128,0.2))",
								borderRadius: 10,
								padding: "12px 14px",
								overflowX: "auto",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
								fontSize: "0.88em",
								margin: "12px 0",
							}}
						>
							{b.lang && (
								<div style={{ fontSize: 10, textTransform: "uppercase", opacity: 0.6, marginBottom: 6 }}>
									{b.lang}
								</div>
							)}
							<code>{b.text}</code>
						</pre>
					);
				}
				if (b.type === "heading") {
					const Tag = `h${Math.min(6, b.level)}`;
					const sizes = { 1: "1.8em", 2: "1.45em", 3: "1.2em", 4: "1.05em", 5: "0.95em", 6: "0.9em" };
					return (
						<Tag
							key={idx}
							style={{
								fontSize: sizes[b.level] || "1.1em",
								margin: "18px 0 8px",
								paddingBottom: b.level <= 2 ? 6 : 0,
								borderBottom: b.level <= 2 ? "1px solid var(--os-border, rgba(128,128,128,0.2))" : "none",
							}}
						>
							{renderInline(b.text, `h-${idx}`)}
						</Tag>
					);
				}
				if (b.type === "quote") {
					return (
						<blockquote
							key={idx}
							style={{
								margin: "12px 0",
								padding: "8px 14px",
								borderLeft: "3px solid var(--os-accent, #8ab4f8)",
								background: "var(--os-surface2, rgba(128,128,128,0.1))",
								borderRadius: "0 8px 8px 0",
								color: "var(--os-text-muted, inherit)",
							}}
						>
							{renderInline(b.text, `q-${idx}`)}
						</blockquote>
					);
				}
				if (b.type === "ul") {
					return (
						<ul key={idx} style={{ paddingLeft: 22, margin: "10px 0" }}>
							{b.items.map((item, j) => (
								<li key={j} style={{ margin: "4px 0" }}>{renderInline(item, `ul-${idx}-${j}`)}</li>
							))}
						</ul>
					);
				}
				if (b.type === "ol") {
					return (
						<ol key={idx} style={{ paddingLeft: 22, margin: "10px 0" }}>
							{b.items.map((item, j) => (
								<li key={j} style={{ margin: "4px 0" }}>{renderInline(item, `ol-${idx}-${j}`)}</li>
							))}
						</ol>
					);
				}
				return <p key={idx} style={{ margin: "10px 0" }}>{renderInline(b.text, `p-${idx}`)}</p>;
			})}
		</article>
	);
}

const WELCOME_MD = `# MathLabOS Reader

Open any **.md** or **.pdf** file from **Files** using *Open in Reader*, or click **Open file** above to view a local document.

## Supported Features
- Clean Markdown formatting (headings, lists, code blocks, blockquotes, links)
- Built-in PDF viewer with zoom & print controls
- Keyboard & toolbar zoom (\`50%\` – \`200%\`)

> Tip: Right-click any \`.md\` or \`.pdf\` file in **Files** and choose **Open in Reader**.
`;

export default function ReaderApp({ props }) {
	const itemId = props?.itemId ?? props?.item?.id ?? null;
	const initialName = props?.fileName ?? props?.item?.name ?? "";
	const initialMime = props?.mime ?? props?.item?.mime ?? "";
	const initialUrl = props?.url ?? null;
	const initialContent = props?.content ?? null;

	const [fileName, setFileName] = useState(initialName || (initialContent ? "Document.md" : "Reader"));
	const [mime, setMime] = useState(initialMime);
	const [mdText, setMdText] = useState(initialContent ?? (!itemId && !initialUrl ? WELCOME_MD : ""));
	const [pdfUrl, setPdfUrl] = useState(initialUrl || (itemId && isPdfFile(initialName, initialMime) ? `/api/files/item/${itemId}/content` : null));
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [zoom, setZoom] = useState(100);

	const fileInputRef = useRef(null);
	const iframeRef = useRef(null);
	const objectUrlRef = useRef(null);

	useEffect(() => {
		return () => {
			if (objectUrlRef.current) {
				URL.revokeObjectURL(objectUrlRef.current);
				objectUrlRef.current = null;
			}
		};
	}, []);

	useEffect(() => {
		if (!itemId) return;
		const pdf = isPdfFile(initialName, initialMime);
		setFileName(initialName || "Document");
		setMime(initialMime);
		if (pdf) {
			setPdfUrl(`/api/files/item/${itemId}/content`);
			setMdText("");
			setError("");
			return;
		}
		let alive = true;
		setLoading(true);
		setError("");
		setPdfUrl(null);
		fetch(`/api/files/item/${itemId}/content`)
			.then((res) => (res.ok ? res : fetch(`/api/files/item/${itemId}`)))
			.then((res) => {
				if (!res.ok) throw new Error(`Failed to load file (${res.status})`);
				return res.text();
			})
			.then((text) => {
				if (alive) {
					setMdText(text);
					setLoading(false);
				}
			})
			.catch((err) => {
				if (alive) {
					setError(err.message);
					setLoading(false);
				}
			});
		return () => { alive = false; };
	}, [itemId, initialName, initialMime]);

	function handleOpenLocal(e) {
		const file = e.target.files?.[0];
		if (!file) return;
		e.target.value = "";
		if (objectUrlRef.current) {
			URL.revokeObjectURL(objectUrlRef.current);
			objectUrlRef.current = null;
		}
		setFileName(file.name);
		setMime(file.type);
		setError("");
		if (isPdfFile(file.name, file.type)) {
			const u = URL.createObjectURL(file);
			objectUrlRef.current = u;
			setPdfUrl(u);
			setMdText("");
		} else {
			setPdfUrl(null);
			file.text().then((txt) => setMdText(txt)).catch((err) => setError(err.message));
		}
	}

	function handlePrint() {
		if (pdfUrl && iframeRef.current?.contentWindow) {
			try {
				iframeRef.current.contentWindow.focus();
				iframeRef.current.contentWindow.print();
				return;
			} catch {}
		}
		window.print();
	}

	const btnStyle = {
		padding: "5px 10px",
		borderRadius: 8,
		border: "1px solid var(--os-border, rgba(128,128,128,0.28))",
		background: "var(--os-surface2, rgba(128,128,128,0.12))",
		color: "var(--os-text, inherit)",
		fontSize: 12,
		cursor: "pointer",
	};

	const isPdf = Boolean(pdfUrl) || isPdfFile(fileName, mime);

	return (
		<div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--os-surface)", color: "var(--os-text)" }}>
			<header
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 10,
					padding: "8px 14px",
					borderBottom: "1px solid var(--os-border, rgba(128,128,128,0.2))",
					background: "var(--os-surface2, rgba(128,128,128,0.06))",
					flexWrap: "wrap",
				}}
			>
				<div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
					<strong style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileName}</strong>
					<span style={{ fontSize: 11, opacity: 0.7, padding: "1px 7px", borderRadius: 999, border: "1px solid var(--os-border)" }}>
						{isPdf ? "PDF" : "Markdown"}
					</span>
				</div>

				<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
					<button type="button" style={btnStyle} onClick={() => setZoom((z) => Math.max(50, z - 10))} title="Zoom out">−</button>
					<button type="button" style={btnStyle} onClick={() => setZoom(100)} title="Reset zoom">{zoom}%</button>
					<button type="button" style={btnStyle} onClick={() => setZoom((z) => Math.min(200, z + 10))} title="Zoom in">+</button>
					<button type="button" style={btnStyle} onClick={handlePrint}>Print</button>
					<button
						type="button"
						style={{ ...btnStyle, background: "var(--os-accent, #4285f4)", color: "#fff", borderColor: "transparent" }}
						onClick={() => fileInputRef.current?.click()}
					>
						Open file
					</button>
					<input
						ref={fileInputRef}
						type="file"
						accept=".md,.markdown,.txt,.pdf,application/pdf,text/markdown"
						style={{ display: "none" }}
						onChange={handleOpenLocal}
					/>
				</div>
			</header>

			<div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: isPdf ? 0 : 24 }}>
				{loading && <div style={{ opacity: 0.7, textAlign: "center", padding: 32 }}>Loading document…</div>}
				{error && <div style={{ color: "var(--os-danger, #f28b82)", padding: 16 }}>{error}</div>}
				{!loading && !error && isPdf && pdfUrl && (
					<div style={{ width: "100%", height: "100%", overflow: "auto" }}>
						<iframe
							ref={iframeRef}
							src={pdfUrl}
							title={fileName}
							style={{
								width: `${100 * (100 / zoom)}%`,
								height: `${100 * (100 / zoom)}%`,
								transform: `scale(${zoom / 100})`,
								transformOrigin: "top left",
								border: "none",
								background: "#fff",
							}}
						/>
					</div>
				)}
				{!loading && !error && !isPdf && (
					<div style={{ fontSize: `${(15 * zoom) / 100}px` }}>
						<MarkdownView source={mdText} />
					</div>
				)}
			</div>
		</div>
	);
}
