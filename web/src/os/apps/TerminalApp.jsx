import { useState, useRef, useEffect, useCallback } from "react";
import { runCommand } from "./terminalCommands.js";
import "./terminal.css";

const INITIAL_STATE = {
	cwdStack: [{ name: "Files", id: "root" }],
};

const MACROS_KEY = "mathlabos-terminal-macros-v1";

function loadMacros() {
	try {
		const raw = localStorage.getItem(MACROS_KEY);
		const parsed = raw ? JSON.parse(raw) : {};
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
}

function saveMacros(macros) {
	try {
		localStorage.setItem(MACROS_KEY, JSON.stringify(macros));
	} catch {}
}

function evalScriptExpr(expr) {
	const trimmed = expr.trim();
	if (!trimmed) return "Usage: run <expr/js>";
	const fn = new Function("Math", "Date", "JSON", `"use strict"; return (${trimmed});`);
	const val = fn(Math, Date, JSON);
	if (val === undefined) return "undefined";
	if (typeof val === "object" && val !== null) {
		try {
			return JSON.stringify(val, null, 2);
		} catch {
			return String(val);
		}
	}
	return String(val);
}

async function runWithMacros(cmd, cmdState) {
	const lower = cmd.toLowerCase();
	if (lower === "run" || lower.startsWith("run ")) {
		const expr = cmd.slice(3).trim();
		return { output: evalScriptExpr(expr) };
	}

	if (lower === "macro" || lower.startsWith("macro ")) {
		const rest = cmd.slice(5).trim();
		const parts = rest.split(/\s+/);
		const sub = (parts[0] || "").toLowerCase();

		if (sub === "list") {
			const macros = loadMacros();
			const entries = Object.entries(macros);
			if (entries.length === 0) return { output: "No saved macros. Use: macro save <name> <cmd>" };
			return {
				output: entries.map(([name, body]) => `${name.padEnd(14)} -> ${body}`).join("\n"),
			};
		}

		if (sub === "save") {
			const name = parts[1];
			const body = rest.replace(/^save\s+\S+\s*/i, "").trim();
			if (!name || !body) return { output: "Usage: macro save <name> <cmd>" };
			const macros = loadMacros();
			macros[name] = body;
			saveMacros(macros);
			return { output: `Saved macro '${name}' -> ${body}` };
		}

		if (sub === "run") {
			const name = parts[1];
			if (!name) return { output: "Usage: macro run <name>" };
			const macros = loadMacros();
			const body = macros[name];
			if (!body) return { output: `macro: '${name}' not found. Use 'macro list'.` };
			if (body.toLowerCase().startsWith("macro run ")) {
				return { output: "macro: recursive macro calls are not allowed." };
			}
			return runWithMacros(body, cmdState);
		}

		if (sub === "delete" || sub === "rm") {
			const name = parts[1];
			if (!name) return { output: "Usage: macro delete <name>" };
			const macros = loadMacros();
			if (!(name in macros)) return { output: `macro: '${name}' not found.` };
			delete macros[name];
			saveMacros(macros);
			return { output: `Deleted macro '${name}'.` };
		}

		return {
			output: [
				"Macro & Script Runner:",
				"  run <expr/js>            Evaluate JS/math expression",
				"  macro save <name> <cmd>  Save a command macro",
				"  macro run <name>         Run a saved macro",
				"  macro list               List saved macros",
				"  macro delete <name>      Delete a saved macro",
			].join("\n"),
		};
	}

	const result = await runCommand(cmd, cmdState);
	if (lower === "help" && result?.output) {
		return {
			...result,
			output: result.output + "\n  run <expr/js>         Evaluate a JS/math expression\n  macro <save|run|list> Manage and run command macros",
		};
	}
	return result;
}

function buildPath(cwdStack) {
	return ["C:", ...cwdStack.map((s) => s.name)].join("\\");
}

export default function TerminalApp({ windowId, props }) {
	const [lines, setLines] = useState([
		{ type: "output", text: "MathLabOS Terminal" },
		{ type: "output", text: 'Type "help" for a list of commands.' },
		{ type: "output", text: "" },
	]);
	const [input, setInput] = useState("");
	const [cmdHistory, setCmdHistory] = useState([]);
	const [histIdx, setHistIdx] = useState(-1);
	const [cmdState, setCmdState] = useState(INITIAL_STATE);
	const [busy, setBusy] = useState(false);

	const inputRef = useRef(null);
	const bottomRef = useRef(null);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	useEffect(() => {
		bottomRef.current?.scrollIntoView({ behavior: "auto" });
	}, [lines]);

	const focusInput = useCallback(() => {
		inputRef.current?.focus();
	}, []);

	useEffect(() => {
		focusInput();
	}, [focusInput]);

	useEffect(() => {
		if (!busy) focusInput();
	}, [busy, focusInput]);

	const prompt = `PS ${buildPath(cmdState.cwdStack)}>`;

	const submitLine = useCallback(
		async (rawInput) => {
			const cmd = rawInput.trim();
			setInput("");
			setHistIdx(-1);

			if (!cmd) {
				setLines((l) => [...l, { type: "prompt", text: prompt }, { type: "output", text: "" }]);
				return;
			}

			// Add to history, avoid consecutive duplicates, cap at 100
			setCmdHistory((h) => (h[0] === cmd ? h : [cmd, ...h].slice(0, 100)));

			// clear is handled before echoing the command
			if (cmd.toLowerCase() === "clear") {
				setLines([]);
				return;
			}

			// Echo the submitted line
			setLines((l) => [...l, { type: "prompt", text: `${prompt} ${cmd}` }]);
			setBusy(true);

			let timerId;
			try {
				const result = await Promise.race([
					runWithMacros(cmd, cmdState),
					new Promise((_, reject) => {
						timerId = setTimeout(() => reject(new Error("Command timed out (2 s)")), 2000);
					}),
				]);

				if (!mountedRef.current) return;

				if (result.newState) setCmdState(result.newState);

				const text = result.output ?? "";
				if (text) {
					setLines((l) => [
						...l,
						...text.split("\n").map((t) => ({ type: "output", text: t })),
					]);
				}
			} catch (err) {
				if (!mountedRef.current) return;
				setLines((l) => [...l, { type: "error", text: err.message }]);
			} finally {
				clearTimeout(timerId);
				if (mountedRef.current) setBusy(false);
			}
		},
		[prompt, cmdState]
	);

	const handleSubmit = useCallback(
		(e) => {
			e.preventDefault();
			submitLine(input);
		},
		[input, submitLine]
	);

	const handleKeyDown = useCallback(
		(e) => {
			if (e.key === "ArrowUp") {
				e.preventDefault();
				if (cmdHistory.length === 0) return;
				const idx = Math.min(histIdx + 1, cmdHistory.length - 1);
				setHistIdx(idx);
				setInput(cmdHistory[idx] ?? "");
			} else if (e.key === "ArrowDown") {
				e.preventDefault();
				if (histIdx === -1) return;
				const idx = Math.max(histIdx - 1, -1);
				setHistIdx(idx);
				setInput(idx === -1 ? "" : (cmdHistory[idx] ?? ""));
			}
		},
		[cmdHistory, histIdx]
	);

	const handleContainerClick = useCallback(() => {
		if (window.getSelection()?.toString()) return;
		focusInput();
	}, [focusInput]);

	const handleChange = useCallback((e) => {
		const val = e.target.value;
		if (val.length <= 200) setInput(val);
	}, []);

	return (
		<div className="os-terminal" onClick={handleContainerClick}>
			<div
				className="os-terminal-output"
				role="log"
				aria-live="polite"
				aria-label="Terminal output"
			>
				{lines.map((line, i) => (
					<div key={i} className={`os-terminal-line os-terminal-line--${line.type}`}>
						{line.text}
					</div>
				))}
				<div ref={bottomRef} aria-hidden="true" />
			</div>
			<form className="os-terminal-input-row" onSubmit={handleSubmit}>
				<span className="os-terminal-prompt" aria-hidden="true">
					{prompt}
				</span>
				<input
					ref={inputRef}
					className="os-terminal-input"
					type="text"
					value={input}
					onChange={handleChange}
					onKeyDown={handleKeyDown}
					disabled={busy}
					autoComplete="off"
					autoCorrect="off"
					autoCapitalize="off"
					spellCheck={false}
					maxLength={200}
					aria-label={`Terminal input, current directory: ${buildPath(cmdState.cwdStack)}`}
				/>
			</form>
		</div>
	);
}
