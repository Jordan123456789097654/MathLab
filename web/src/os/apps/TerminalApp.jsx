import { useState, useRef, useEffect, useCallback } from "react";
import { runCommand } from "./terminalCommands.js";
import "./terminal.css";

const INITIAL_STATE = {
	cwdStack: [{ name: "Files", id: "root" }],
};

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
					runCommand(cmd, cmdState),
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
