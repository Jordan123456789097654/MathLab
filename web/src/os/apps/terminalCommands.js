// terminalCommands.js
// Command implementations for TerminalApp.
// calc uses expression.js (written by a separate agent) via dynamic import –
// the terminal loads and works even when that file does not exist yet.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function apiFetch(path, options = {}) {
	const res = await fetch(path, { credentials: "include", ...options });
	if (!res.ok) {
		const text = await res.text().catch(() => "");
		throw new Error(text || `HTTP ${res.status}`);
	}
	return res;
}

async function apiJson(path, options = {}) {
	const res = await apiFetch(path, {
		headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
		...options,
	});
	return res.json();
}

function cwdId(state) {
	return state.cwdStack[state.cwdStack.length - 1]?.id ?? "root";
}

export function cwdPath(state) {
	return ["C:", ...state.cwdStack.map((s) => s.name)].join("\\");
}

async function listCurrentDir(state) {
	const data = await apiJson(`/api/files/list?folder=${encodeURIComponent(cwdId(state))}`);
	return data.items ?? [];
}

async function findItem(state, name) {
	const items = await listCurrentDir(state);
	return items.find((item) => item.name.toLowerCase() === name.toLowerCase()) ?? null;
}

// ---------------------------------------------------------------------------
// File commands
// ---------------------------------------------------------------------------

async function cmdLs(args, state) {
	const items = await listCurrentDir(state);
	if (items.length === 0) return { output: "    (empty)" };

	const header =
		"Mode      LastWriteTime         Length Name\n" +
		"----      -------------         ------ ----";

	const rows = items.map((item) => {
		const mode = item.type === "folder" ? "d----    " : "-a---    ";
		const dt = new Date(item.modifiedAt ?? item.createdAt ?? Date.now());
		const dateStr = dt.toLocaleDateString("en-US", { year: "numeric", month: "2-digit", day: "2-digit" });
		const timeStr = dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
		const dateCol = (dateStr + " " + timeStr).padEnd(22);
		const sizeCol =
			item.type === "folder" ? "".padStart(6) : String(item.size ?? 0).padStart(6);
		return `${mode}${dateCol}${sizeCol} ${item.name}`;
	});

	return { output: header + "\n" + rows.join("\n") };
}

async function cmdCd(args, state) {
	const raw = args[0] ?? "";
	if (!raw || raw === ".") return { output: "" };

	if (raw === "\\" || raw === "/" || raw === "~") {
		return {
			output: "",
			newState: { ...state, cwdStack: [{ name: "Files", id: "root" }] },
		};
	}

	const target = raw.replace(/[/\\]+$/, ""); // strip trailing slashes
	if (!target || target === ".") return { output: "" };

	if (target === "..") {
		if (state.cwdStack.length <= 1) return { output: "" };
		return { output: "", newState: { ...state, cwdStack: state.cwdStack.slice(0, -1) } };
	}

	const items = await listCurrentDir(state);
	const folder = items.find(
		(item) => item.type === "folder" && item.name.toLowerCase() === target.toLowerCase()
	);

	if (!folder) {
		return { output: `cd: cannot find path '${target}': No such directory.` };
	}

	return {
		output: "",
		newState: { ...state, cwdStack: [...state.cwdStack, { name: folder.name, id: folder.id }] },
	};
}

function cmdPwd(args, state) {
	return { output: cwdPath(state) };
}

async function cmdCat(args, state) {
	const name = args[0];
	if (!name) return { output: "Usage: cat <filename>" };

	const item = await findItem(state, name);
	if (!item) return { output: `cat: '${name}': No such file.` };
	if (item.type === "folder") return { output: `cat: '${name}': Is a directory.` };

	const res = await apiFetch(`/api/files/item/${encodeURIComponent(item.id)}`);
	const text = await res.text();
	const MAX = 10000;
	if (text.length > MAX) {
		return { output: text.slice(0, MAX) + "\n... (truncated at 10 000 characters)" };
	}
	return { output: text };
}

async function cmdMkdir(args, state) {
	const name = args[0];
	if (!name) return { output: "Usage: mkdir <name>" };
	if (/[/\\:*?"<>|]/.test(name)) return { output: "mkdir: Name contains invalid characters." };
	if (name.length > 255) return { output: "mkdir: Name too long." };

	const data = await apiJson("/api/files/folder", {
		method: "POST",
		body: JSON.stringify({ name, parent: cwdId(state) }),
	});
	return { output: `Directory created: ${data.item?.name ?? name}` };
}

async function cmdRm(args, state) {
	const name = args[0];
	if (!name) return { output: "Usage: rm <name>" };

	const item = await findItem(state, name);
	if (!item) return { output: `rm: '${name}': No such file or directory.` };

	await apiFetch(`/api/files/item/${encodeURIComponent(item.id)}`, { method: "DELETE" });
	return { output: `'${item.name}' moved to Trash.` };
}

// ---------------------------------------------------------------------------
// Echo
// ---------------------------------------------------------------------------

function cmdEcho(args) {
	return { output: args.join(" ") };
}

// ---------------------------------------------------------------------------
// calc  –  delegates to expression.js via dynamic import
// ---------------------------------------------------------------------------

async function cmdCalc(args) {
	const expr = args.join(" ").trim();
	if (!expr) return { output: "Usage: calc <expression>" };

	// expression.js is authored by a separate agent. Dynamic import lets the
	// terminal keep working until that file lands; once it lands Vite caches it.
	let evaluate;
	try {
		const mod = await import("./expression.js");
		evaluate = mod.evaluate ?? mod.default;
	} catch {
		return { output: "Error: expression evaluator not available yet (expression.js is missing)." };
	}

	try {
		const result = evaluate(expr);
		return { output: String(result) };
	} catch (err) {
		return { output: `calc: ${err.message}` };
	}
}

// ---------------------------------------------------------------------------
// units
// ---------------------------------------------------------------------------

const LENGTH = { m: 1, km: 1e3, cm: 1e-2, mm: 1e-3, nm: 1e-9, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };
const WEIGHT = { kg: 1, g: 1e-3, mg: 1e-6, t: 1e3, lb: 0.453592, lbs: 0.453592, oz: 0.0283495 };
const TIME   = { ms: 1e-3, s: 1, sec: 1, min: 60, h: 3600, hr: 3600, d: 86400, day: 86400, week: 604800 };
const TEMP_NORM = { c: "c", celsius: "c", f: "f", fahrenheit: "f", k: "k", kelvin: "k" };

function findUnit(raw) {
	const n = raw.toLowerCase();
	if (n in LENGTH) return { table: LENGTH, cat: "length" };
	if (n in WEIGHT) return { table: WEIGHT, cat: "weight" };
	if (n in TIME)   return { table: TIME,   cat: "time"   };
	if (n in TEMP_NORM) return { table: null, cat: "temperature", norm: TEMP_NORM[n] };
	return null;
}

function convertTemp(value, from, to) {
	const toCelsius = from === "f" ? (v) => (v - 32) * 5 / 9
		: from === "k" ? (v) => v - 273.15
		: (v) => v;
	const fromCelsius = to === "f" ? (c) => c * 9 / 5 + 32
		: to === "k" ? (c) => c + 273.15
		: (c) => c;
	return fromCelsius(toCelsius(value));
}

function formatResult(n) {
	if (!isFinite(n)) return String(n);
	if (Number.isInteger(n)) return String(n);
	if (Math.abs(n) >= 1e-4 && Math.abs(n) < 1e10) {
		return String(parseFloat(n.toFixed(6)));
	}
	return n.toPrecision(6);
}

const UNITS_HELP =
	"Usage: units <value> <from-unit> to <to-unit>\n" +
	"Example: units 5 kg to lbs\n\n" +
	"Supported categories:\n" +
	"  Length : m  km  cm  mm  in  ft  yd  mi\n" +
	"  Weight : kg  g  mg  t  lb  oz\n" +
	"  Time   : ms  s  min  h  d  week\n" +
	"  Temp   : c (Celsius)  f (Fahrenheit)  k (Kelvin)";

function cmdUnits(args) {
	if (args.length === 0) return { output: UNITS_HELP };

	const toIdx = args.findIndex((a) => a.toLowerCase() === "to" || a.toLowerCase() === "in");
	if (args.length < 3 || toIdx < 2) return { output: UNITS_HELP };

	const valueStr = args[0];
	const fromStr  = args.slice(1, toIdx).join(" ");
	const toStr    = args.slice(toIdx + 1).join(" ");

	const value = parseFloat(valueStr);
	if (isNaN(value)) return { output: `units: '${valueStr}' is not a number.` };

	const fromInfo = findUnit(fromStr);
	const toInfo   = findUnit(toStr);
	if (!fromInfo) return { output: `units: unknown unit '${fromStr}'.` };
	if (!toInfo)   return { output: `units: unknown unit '${toStr}'.` };
	if (fromInfo.cat !== toInfo.cat) {
		return { output: `units: cannot convert ${fromInfo.cat} to ${toInfo.cat}.` };
	}

	let result;
	if (fromInfo.cat === "temperature") {
		result = convertTemp(value, fromInfo.norm, toInfo.norm);
	} else {
		const fFactor = fromInfo.table[fromStr.toLowerCase()];
		const tFactor = toInfo.table[toStr.toLowerCase()];
		result = (value * fFactor) / tFactor;
	}

	return { output: `${value} ${fromStr} = ${formatResult(result)} ${toStr}` };
}

// ---------------------------------------------------------------------------
// help
// ---------------------------------------------------------------------------

function cmdHelp() {
	return {
		output:
			"Available commands:\n" +
			"  ls                     List files in the current directory\n" +
			"  cd <dir>               Change directory  (cd .. goes up)\n" +
			"  pwd                    Print working directory\n" +
			"  cat <file>             Show file contents\n" +
			"  echo <text ...>        Print text\n" +
			"  mkdir <name>           Create a directory\n" +
			"  rm <name>              Move a file or folder to Trash\n" +
			"  calc <expression>      Evaluate a maths expression\n" +
			"  units <v> <f> to <t>   Convert between units (run 'units' for list)\n" +
			"  help                   Show this help\n" +
			"  clear                  Clear the terminal",
	};
}

// ---------------------------------------------------------------------------
// Command table and router
// ---------------------------------------------------------------------------

const COMMANDS = {
	ls:    cmdLs,
	dir:   cmdLs,    // alias
	cd:    cmdCd,
	pwd:   cmdPwd,
	cat:   cmdCat,
	type:  cmdCat,   // PowerShell alias
	echo:  cmdEcho,
	mkdir: cmdMkdir,
	md:    cmdMkdir, // PowerShell alias
	rm:    cmdRm,
	del:   cmdRm,    // PowerShell alias
	calc:  cmdCalc,
	units: cmdUnits,
	help:  cmdHelp,
	"?":   cmdHelp,
};

/**
 * Very small command-line parser: splits on whitespace, respects "quoted strings".
 */
function parseCmdLine(line) {
	const parts = [];
	let current = "";
	let inQuote = false;
	let quoteChar = "";

	for (const ch of line) {
		if (inQuote) {
			if (ch === quoteChar) inQuote = false;
			else current += ch;
		} else if (ch === '"' || ch === "'") {
			inQuote = true;
			quoteChar = ch;
		} else if (ch === " " || ch === "\t") {
			if (current) { parts.push(current); current = ""; }
		} else {
			current += ch;
		}
	}
	if (current) parts.push(current);

	const name = (parts[0] ?? "").toLowerCase();
	const args = parts.slice(1);
	return { name, args };
}

/**
 * Run a command line.
 * Returns { output: string, newState?: object }.
 * The 2-second timeout is enforced by TerminalApp.
 * "clear" is handled by TerminalApp and never reaches here.
 */
export async function runCommand(cmdLine, state) {
	const { name, args } = parseCmdLine(cmdLine);
	if (!name) return { output: "" };

	const handler = COMMANDS[name];
	if (!handler) {
		return {
			output: `'${name}' is not recognized as a command. Type 'help' for a list of commands.`,
		};
	}

	const result = await handler(args, state);
	return { output: result.output ?? "", newState: result.newState };
}
