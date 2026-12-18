import { useState, useEffect, useRef } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import "./vsstudio.css";

const LANGUAGES = ["JavaScript", "HTML", "CSS", "Python"];
const MAX_MSG = 2000;

// Module-level Pyodide cache – survives component remounts.
let _pyodide = null;
let _pyodideLoading = false;

function escapeScriptClose(src) {
	// Prevent user code from prematurely closing a <script> element in the srcdoc.
	// <\/script is not recognised as an end tag by the HTML parser; inside JS string
	// literals the \/ escape equals /, so typical code is unaffected.
	return src.replace(/<\/script/gi, "<\\/script");
}

const CONSOLE_SHIM = `<script>(function(){` +
	`var _p=function(l,a){` +
		`var t=Array.prototype.slice.call(a)` +
			`.map(function(x){try{return typeof x==='object'?JSON.stringify(x):String(x);}catch(e){return String(x);}})` +
			`.join(' ').slice(0,${MAX_MSG});` +
		`parent.postMessage({type:'vsstudio-console',level:l,text:t},'*');` +
	`};` +
	`['log','info','warn','error','debug'].forEach(function(m){console[m]=function(){_p(m,arguments);};});` +
	`window.addEventListener('error',function(e){` +
		`parent.postMessage({type:'vsstudio-console',level:'error',text:String(e.message||e).slice(0,${MAX_MSG})},'*');` +
	`});` +
	`window.addEventListener('unhandledrejection',function(e){` +
		`parent.postMessage({type:'vsstudio-console',level:'error',text:String(e.reason||'Unhandled rejection').slice(0,${MAX_MSG})},'*');` +
	`});` +
`}());<\/script>`;

function buildSrcdoc(code, lang) {
	if (lang === "JavaScript") {
		const safe = escapeScriptClose(code);
		return (
			`<!doctype html><html><head></head><body>` +
			CONSOLE_SHIM +
			`<script>\n${safe}\n<\/script></body></html>`
		);
	}
	// HTML: inject shim near the top
	let doc = code;
	if (/<\/head>/i.test(doc)) {
		doc = doc.replace(/<\/head>/i, CONSOLE_SHIM + "</head>");
	} else if (/<body[^>]*>/i.test(doc)) {
		doc = doc.replace(/<body[^>]*>/i, (m) => m + CONSOLE_SHIM);
	} else {
		doc = `<!doctype html><html><head>${CONSOLE_SHIM}</head><body>${doc}</body></html>`;
	}
	return doc;
}

const EXT_MAP = { JavaScript: "js", HTML: "html", CSS: "css", Python: "py" };
const DEFAULT_NAMES = new Set(["untitled.js", "untitled.html", "untitled.css", "untitled.py"]);
const EXT_LANG = { js: "JavaScript", mjs: "JavaScript", jsx: "JavaScript", html: "HTML", htm: "HTML", css: "CSS", py: "Python" };

function defaultCode(lang) {
	switch (lang) {
		case "JavaScript": return `// JavaScript\nconsole.log("Hello, World!");`;
		case "HTML": return `<!doctype html>\n<html>\n<head>\n\t<title>My Page</title>\n</head>\n<body>\n\t<h1>Hello, World!</h1>\n</body>\n</html>`;
		case "CSS": return `/* CSS */\nbody {\n\tfont-family: sans-serif;\n\tbackground: #f0f4f8;\n}`;
		case "Python": return `# Python\nprint("Hello, World!")`;
		default: return "";
	}
}

export default function VsStudioApp({ windowId, props }) {
	const [code, setCode] = useState(() => defaultCode("JavaScript"));
	const [lang, setLang] = useState("JavaScript");
	const [fileName, setFileName] = useState("untitled.js");
	const [fileId, setFileId] = useState(null);

	const [srcdoc, setSrcdoc] = useState(null);	// non-null means iframe is live
	const [runSeq, setRunSeq] = useState(0);
	const [output, setOutput] = useState([]);
	const [outputOpen, setOutputOpen] = useState(false);

	const [pyNotice, setPyNotice] = useState(false);
	const [pyLoading, setPyLoading] = useState(false);
	const [pyReady, setPyReady] = useState(false);

	const [openDialog, setOpenDialog] = useState(false);
	const [fileList, setFileList] = useState([]);
	const [fileListLoading, setFileListLoading] = useState(false);
	const [statusMsg, setStatusMsg] = useState("");

	const iframeRef = useRef(null);
	const textareaRef = useRef(null);
	const gutterRef = useRef(null);
	const savedNameRef = useRef("untitled.js");
	const statusTimerRef = useRef(null);

	useEffect(() => {
		return () => clearTimeout(statusTimerRef.current);
	}, []);

	const lineCount = code.split("\n").length;

	// Sync gutter scroll to textarea scroll
	function syncScroll() {
		if (gutterRef.current && textareaRef.current) {
			gutterRef.current.scrollTop = textareaRef.current.scrollTop;
		}
	}

	// Listen for console messages from the sandboxed iframe
	useEffect(() => {
		function onMessage(e) {
			const frame = iframeRef.current;
			if (!frame) return;
			// Security: only accept messages from our own frame
			if (e.source !== frame.contentWindow) return;
			const msg = e.data;
			if (!msg || msg.type !== "vsstudio-console") return;
			const VALID_LEVELS = new Set(["log", "info", "warn", "error", "debug"]);
			const level = VALID_LEVELS.has(msg.level) ? msg.level : "log";
			const text = String(msg.text ?? "").slice(0, MAX_MSG);
			setOutput((prev) => [...prev.slice(-499), { level, text }]);
		}
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);

	function appendOutput(level, text) {
		setOutput((prev) => [...prev.slice(-499), { level, text: String(text).slice(0, MAX_MSG) }]);
	}

	// ----- Language change -----
	function handleLangChange(e) {
		const next = e.target.value;
		setLang(next);
		setPyNotice(false);
		setSrcdoc(null);
		if (DEFAULT_NAMES.has(fileName)) {
			setFileName("untitled." + EXT_MAP[next]);
		}
	}

	// ----- Run -----
	function handleRun() {
		setOutput([]);
		setOutputOpen(true);
		setSrcdoc(null);

		if (lang === "CSS") {
			appendOutput("info", "CSS cannot run on its own. Embed it in an HTML file to test it.");
			return;
		}
		if (lang === "Python") {
			if (_pyodide) {
				runPythonWith(_pyodide);
			} else {
				setPyNotice(true);
			}
			return;
		}
		// JS or HTML: sandboxed iframe
		setRunSeq((n) => n + 1);
		setSrcdoc(buildSrcdoc(code, lang));
	}

	function handleStop() {
		setSrcdoc(null);
	}

	// ----- Pyodide -----
	async function handleDownloadAndRun() {
		if (_pyodide) {
			setPyNotice(false);
			setOutput([]);
			setOutputOpen(true);
			await runPythonWith(_pyodide);
			return;
		}
		if (_pyodideLoading) return;
		_pyodideLoading = true;
		setPyLoading(true);
		setPyNotice(false);
		setOutput([]);
		setOutputOpen(true);
		appendOutput("info", "Downloading Pyodide (~10 MB) from cdn.jsdelivr.net…");

		try {
			await new Promise((resolve, reject) => {
				const existing = document.querySelector(
					'script[src="https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js"]'
				);
				if (existing) { resolve(); return; }
				const s = document.createElement("script");
				s.src = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js";
				s.onload = resolve;
				s.onerror = () => {
					s.remove();
					reject(new Error("Failed to load pyodide.js from CDN"));
				};
				document.head.appendChild(s);
			});

			const py = await window.loadPyodide({
				indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/",
			});
			_pyodide = py;
			_pyodideLoading = false;
			setPyReady(true);
			setPyLoading(false);
			appendOutput("info", "Pyodide ready. Running…");
			await runPythonWith(py);
		} catch (err) {
			_pyodideLoading = false;
			setPyLoading(false);
			appendOutput("error", "Failed to load Pyodide: " + String(err));
		}
	}

	async function runPythonWith(py) {
		const lines = [];
		py.setStdout({ batched: (t) => lines.push({ level: "log", text: t }) });
		py.setStderr({ batched: (t) => lines.push({ level: "error", text: t }) });
		try {
			await py.runPythonAsync(code);
			if (lines.length === 0) lines.push({ level: "info", text: "(no output)" });
			setOutput(lines);
		} catch (err) {
			setOutput([...lines, { level: "error", text: String(err) }]);
		}
	}

	// ----- Open -----
	async function handleOpen() {
		setOpenDialog(true);
		setFileListLoading(true);
		setFileList([]);
		try {
			const res = await fetch("/api/files/list?folder=root");
			if (!res.ok) throw new Error("HTTP " + res.status);
			const data = await res.json();
			setFileList((data.items ?? []).filter((f) => f.type === "file"));
		} catch (err) {
			setFileList([]);
		}
		setFileListLoading(false);
	}

	async function handlePickFile(item) {
		setOpenDialog(false);
		try {
			const res = await fetch("/api/files/item/" + item.id);
			if (!res.ok) throw new Error("HTTP " + res.status);
			const text = await res.text();
			setCode(text);
			setFileName(item.name);
			savedNameRef.current = item.name;
			setFileId(item.id);
			const ext = item.name.split(".").pop().toLowerCase();
			if (EXT_LANG[ext]) setLang(EXT_LANG[ext]);
			setSrcdoc(null);
			setOutput([]);
		} catch (err) {
			flashStatus("Open failed: " + err.message);
		}
	}

	// ----- Save -----
	async function handleSave() {
		flashStatus("Saving…");
		const trimmedName = fileName.trim() || "untitled." + EXT_MAP[lang];
		try {
			if (fileId) {
				if (trimmedName !== savedNameRef.current) {
					const renameRes = await fetch("/api/files/item/" + fileId, {
						method: "PUT",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ name: trimmedName }),
					});
					if (!renameRes.ok) throw new Error("HTTP " + renameRes.status);
					savedNameRef.current = trimmedName;
				}
				const res = await fetch("/api/files/item/" + fileId + "/content", {
					method: "PUT",
					headers: { "Content-Type": "text/plain; charset=utf-8" },
					body: code,
				});
				if (!res.ok) throw new Error("HTTP " + res.status);
			} else {
				const res = await fetch(
					"/api/files/upload?parent=root&name=" + encodeURIComponent(trimmedName),
					{
						method: "POST",
						headers: { "Content-Type": "text/plain; charset=utf-8" },
						body: code,
					}
				);
				if (!res.ok) throw new Error("HTTP " + res.status);
				const data = await res.json();
				if (data.item?.id) {
					setFileId(data.item.id);
					savedNameRef.current = trimmedName;
				}
			}
			flashStatus("Saved");
		} catch (err) {
			flashStatus("Save failed: " + err.message);
		}
	}

	function flashStatus(msg) {
		clearTimeout(statusTimerRef.current);
		setStatusMsg(msg);
		statusTimerRef.current = setTimeout(() => setStatusMsg(""), 3000);
	}

	// ----- Tab key in textarea -----
	function handleKeyDown(e) {
		if (e.key === "Tab") {
			e.preventDefault();
			const ta = e.currentTarget;
			const start = ta.selectionStart;
			const end = ta.selectionEnd;
			const next = code.slice(0, start) + "\t" + code.slice(end);
			setCode(next);
			requestAnimationFrame(() => {
				ta.selectionStart = ta.selectionEnd = start + 1;
			});
		}
	}

	const canRun = lang === "JavaScript" || lang === "HTML" || lang === "Python";
	const isRunning = srcdoc !== null;

	return (
		<div className="os-vsstudio">

			{/* ---- Toolbar ---- */}
			<div className="os-vsstudio-toolbar">
				<input
					className="os-vsstudio-filename"
					value={fileName}
					onChange={(e) => setFileName(e.target.value)}
					aria-label="File name"
				/>
				<select
					className="os-vsstudio-langpicker"
					value={lang}
					onChange={handleLangChange}
					aria-label="Language"
				>
					{LANGUAGES.map((l) => (
						<option key={l} value={l}>{l}</option>
					))}
				</select>
				<button className="os-vsstudio-btn" onClick={handleOpen}>Open</button>
				<button className="os-vsstudio-btn" onClick={handleSave}>Save</button>
				{canRun && !isRunning && (
					<button
						className="os-vsstudio-btn os-vsstudio-btn--run"
						onClick={handleRun}
						disabled={pyLoading}
					>
						{pyLoading ? "Loading…" : <><Icon name="play" size={14} /> Run</>}
					</button>
				)}
				{isRunning && (
					<button
						className="os-vsstudio-btn os-vsstudio-btn--stop"
						onClick={handleStop}
					>
						<Icon name="stop" size={14} /> Stop
					</button>
				)}
				{statusMsg && (
					<span className="os-vsstudio-status">{statusMsg}</span>
				)}
			</div>

			{/* ---- Python download notice ---- */}
			{pyNotice && (
				<div className="os-vsstudio-pynotice" role="alert">
					<span>
						Running Python requires downloading the Pyodide runtime (~10 MB)
						from cdn.jsdelivr.net.
					</span>
					<button
						className="os-vsstudio-btn os-vsstudio-btn--run"
						onClick={handleDownloadAndRun}
						disabled={pyLoading}
					>
						{pyLoading ? "Downloading…" : "Download & Run"}
					</button>
					<button className="os-vsstudio-btn" onClick={() => setPyNotice(false)}>
						Cancel
					</button>
				</div>
			)}

			{/* ---- Editor area ---- */}
			<div className="os-vsstudio-editor">
				<div
					className="os-vsstudio-gutter"
					ref={gutterRef}
					aria-hidden="true"
				>
					{Array.from({ length: lineCount }, (_, i) => (
						<div key={i} className="os-vsstudio-gutter-num">{i + 1}</div>
					))}
				</div>
				<textarea
					ref={textareaRef}
					className="os-vsstudio-code"
					value={code}
					onChange={(e) => setCode(e.target.value)}
					onScroll={syncScroll}
					onKeyDown={handleKeyDown}
					spellCheck={false}
					autoCapitalize="off"
					autoCorrect="off"
					autoComplete="off"
					aria-label="Code editor"
				/>
			</div>

			{/* ---- Output panel ---- */}
			<div className={`os-vsstudio-output${outputOpen ? " os-vsstudio-output--open" : ""}`}>
				<div
					className="os-vsstudio-output-bar"
					role="button"
					tabIndex={0}
					aria-expanded={outputOpen}
					onClick={() => setOutputOpen((v) => !v)}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === " ") setOutputOpen((v) => !v);
					}}
				>
					<span className="os-vsstudio-output-label">Output</span>
					{output.length > 0 && (
						<span className="os-vsstudio-output-badge">{output.length}</span>
					)}
					<span className="os-vsstudio-output-toggle">{outputOpen ? <Icon name="arrowDown" size={14} /> : <Icon name="arrowUp" size={14} />}</span>
					{outputOpen && output.length > 0 && (
						<button
							className="os-vsstudio-btn os-vsstudio-btn--clear"
							onClick={(e) => { e.stopPropagation(); setOutput([]); }}
						>
							Clear
						</button>
					)}
				</div>

				<div className="os-vsstudio-output-body">
					{/* Sandboxed iframe – runs JS/HTML user code, never allow-same-origin */}
					{isRunning && srcdoc !== null && (
						<iframe
							key={runSeq}
							ref={iframeRef}
							title="Run output"
							sandbox="allow-scripts"
							srcDoc={srcdoc}
							className={
								"os-vsstudio-frame" +
								(lang === "HTML" ? " os-vsstudio-frame--html" : " os-vsstudio-frame--js")
							}
						/>
					)}
					{output.length === 0 && !isRunning && (
						<div className="os-vsstudio-output-empty">
							No output yet. Click Run to execute.
						</div>
					)}
					{output.map((msg, i) => (
						<div
							key={i}
							className={"os-vsstudio-output-line os-vsstudio-output-line--" + msg.level}
						>
							{msg.text}
						</div>
					))}
				</div>
			</div>

			{/* ---- Open file dialog ---- */}
			{openDialog && (
				<div
					className="os-vsstudio-overlay"
					role="dialog"
					aria-modal="true"
					aria-label="Open file"
					onClick={() => setOpenDialog(false)}
				>
					<div
						className="os-vsstudio-dialog"
						onClick={(e) => e.stopPropagation()}
					>
						<div className="os-vsstudio-dialog-header">
							<span>Open File</span>
							<button
								className="os-vsstudio-btn"
								aria-label="Close"
								onClick={() => setOpenDialog(false)}
							><Icon name="close" size={14} /></button>
						</div>
						<div className="os-vsstudio-dialog-list">
							{fileListLoading && (
								<div className="os-vsstudio-output-empty">Loading…</div>
							)}
							{!fileListLoading && fileList.length === 0 && (
								<div className="os-vsstudio-output-empty">No files found.</div>
							)}
							{!fileListLoading && fileList.map((item) => (
								<button
									key={item.id}
									className="os-vsstudio-file-row"
									onClick={() => handlePickFile(item)}
								>
									<span className="os-vsstudio-file-name">{item.name}</span>
									{item.modifiedAt && (
										<span className="os-vsstudio-file-date">
											{new Date(item.modifiedAt).toLocaleDateString()}
										</span>
									)}
								</button>
							))}
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
