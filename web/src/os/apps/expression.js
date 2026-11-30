// expression.js — hand-written tokenizer + recursive-descent evaluator.
// Supports: + - * / ^ ( )  unary minus/plus
// Functions: sin cos tan asin acos atan log(base-10) ln sqrt abs
// Constants: pi  e
// Never uses eval or new Function.
// Also exports convertUnit and UNIT_GROUPS for the Calculator's unit-converter tab.

// ── Constants & function table ────────────────────────────────────────────────

const CONSTS = {
	pi: Math.PI,
	e: Math.E,
};

const FUNCS = {
	sin:  (x) => Math.sin(x),
	cos:  (x) => Math.cos(x),
	tan:  (x) => Math.tan(x),
	asin: (x) => Math.asin(x),
	acos: (x) => Math.acos(x),
	atan: (x) => Math.atan(x),
	log:  (x) => Math.log10(x),
	ln:   (x) => Math.log(x),
	sqrt: (x) => Math.sqrt(x),
	abs:  (x) => Math.abs(x),
};

// ── Tokenizer ─────────────────────────────────────────────────────────────────

// Token: { type: "num"|"ident"|"op"|"lparen"|"rparen"|"eof", val? }
function tokenize(src) {
	const tokens = [];
	let i = 0;
	const s = src.trim();

	while (i < s.length) {
		const ch = s[i];

		// whitespace
		if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
			i++;
			continue;
		}

		// number  (integer, decimal, scientific notation  e.g. 1.5e-3)
		if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(s[i + 1] ?? ""))) {
			let j = i;
			while (j < s.length && /[0-9.]/.test(s[j])) j++;
			// optional scientific exponent
			if (j < s.length && (s[j] === "e" || s[j] === "E")) {
				const ej = j;
				j++;
				if (j < s.length && (s[j] === "+" || s[j] === "-")) j++;
				const afterSign = j;
				while (j < s.length && /[0-9]/.test(s[j])) j++;
				// only treat as exponent when there is at least one digit after e[±]
				if (j === afterSign) j = ej; // roll back
			}
			const numVal = parseFloat(s.slice(i, j));
			if (isNaN(numVal)) throw new Error(`Invalid number: ${s.slice(i, j)}`);
			tokens.push({ type: "num", val: numVal });
			i = j;
			continue;
		}

		// identifier  (function name or constant)
		if (/[a-zA-Z_]/.test(ch)) {
			let j = i;
			while (j < s.length && /[a-zA-Z_0-9]/.test(s[j])) j++;
			tokens.push({ type: "ident", val: s.slice(i, j) });
			i = j;
			continue;
		}

		if (ch === "(") { tokens.push({ type: "lparen" }); i++; continue; }
		if (ch === ")") { tokens.push({ type: "rparen" }); i++; continue; }

		if ("+-*/^".includes(ch)) {
			tokens.push({ type: "op", val: ch });
			i++;
			continue;
		}

		// commas are silently ignored (useful when pasting expressions)
		if (ch === ",") { i++; continue; }

		throw new Error(`Unexpected character: "${ch}"`);
	}

	tokens.push({ type: "eof" });
	return tokens;
}

// ── Recursive-descent parser ──────────────────────────────────────────────────

class Parser {
	constructor(tokens) {
		this._t = tokens;
		this._i = 0;
	}

	_peek() { return this._t[this._i]; }
	_consume() { return this._t[this._i++]; }
	_expect(type) {
		const t = this._consume();
		if (t.type !== type) throw new Error(`Expected ${type} but got ${t.type}`);
		return t;
	}

	// entry point
	parse() {
		const v = this._additive();
		const tail = this._peek();
		if (tail.type !== "eof") throw new Error(`Unexpected token after expression`);
		return v;
	}

	// expr  := additive
	// additive := multiplicative ( ('+' | '-') multiplicative )*
	_additive() {
		let left = this._multiplicative();
		for (;;) {
			const t = this._peek();
			if (t.type !== "op" || (t.val !== "+" && t.val !== "-")) break;
			this._consume();
			const right = this._multiplicative();
			left = t.val === "+" ? left + right : left - right;
		}
		return left;
	}

	// multiplicative := power ( ('*' | '/') power )*
	_multiplicative() {
		let left = this._power();
		for (;;) {
			const t = this._peek();
			if (t.type !== "op" || (t.val !== "*" && t.val !== "/")) break;
			this._consume();
			const right = this._power();
			if (t.val === "/") {
				if (right === 0) throw new Error("Division by zero");
				left = left / right;
			} else {
				left = left * right;
			}
		}
		return left;
	}

	// power := unary ( '^' power )?   right-associative
	_power() {
		const base = this._unary();
		if (this._peek().type === "op" && this._peek().val === "^") {
			this._consume();
			return Math.pow(base, this._power());
		}
		return base;
	}

	// unary := ('-' | '+') unary | primary
	_unary() {
		const t = this._peek();
		if (t.type === "op" && t.val === "-") {
			this._consume();
			return -this._unary();
		}
		if (t.type === "op" && t.val === "+") {
			this._consume();
			return this._unary();
		}
		return this._primary();
	}

	// primary := num | constant | func '(' additive ')' | '(' additive ')'
	_primary() {
		const t = this._peek();

		if (t.type === "num") {
			this._consume();
			return t.val;
		}

		if (t.type === "ident") {
			this._consume();
			const name = t.val.toLowerCase();

			// function call
			if (this._peek().type === "lparen") {
				this._consume(); // consume '('
				const arg = this._additive();
				this._expect("rparen");
				const fn = FUNCS[name];
				if (!fn) throw new Error(`Unknown function: ${name}`);
				const result = fn(arg);
				if (!isFinite(result)) throw new Error(`${name}(${arg}) is not finite`);
				return result;
			}

			// constant
			if (Object.prototype.hasOwnProperty.call(CONSTS, name)) return CONSTS[name];
			throw new Error(`Unknown identifier: ${name}`);
		}

		if (t.type === "lparen") {
			this._consume();
			const val = this._additive();
			this._expect("rparen");
			return val;
		}

		throw new Error(`Unexpected token: ${t.type}${t.val != null ? ` (${t.val})` : ""}`);
	}
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Evaluate a math expression string and return a number.
 * Throws on syntax errors, unknown identifiers, division by zero, etc.
 * @param {string} src
 * @returns {number}
 */
export function evaluate(src) {
	if (typeof src !== "string" || src.trim() === "") throw new Error("Empty expression");
	const tokens = tokenize(src);
	const result = new Parser(tokens).parse();
	if (!isFinite(result)) throw new Error("Result is not finite");
	return result;
}

// ── Unit conversion ───────────────────────────────────────────────────────────

// All length units stored as metres-per-unit
const LENGTH_TO_M = {
	m:  1,
	km: 1000,
	cm: 0.01,
	mm: 0.001,
	mi: 1609.344,
	ft: 0.3048,
	in: 0.0254,
	yd: 0.9144,
};

// All weight units stored as kg-per-unit
const WEIGHT_TO_KG = {
	kg: 1,
	g:  0.001,
	lb: 0.45359237,
	oz: 0.028349523125,
};

/**
 * Convert a numeric value from one unit to another.
 * Supported domains: length, weight, temperature (C/F/K, case-insensitive).
 * @param {number} value
 * @param {string} fromUnit
 * @param {string} toUnit
 * @returns {number}
 */
export function convertUnit(value, fromUnit, toUnit) {
	if (fromUnit === toUnit) return value;
	const f = fromUnit.toLowerCase();
	const t = toUnit.toLowerCase();

	// length
	if (Object.prototype.hasOwnProperty.call(LENGTH_TO_M, f) &&
	    Object.prototype.hasOwnProperty.call(LENGTH_TO_M, t)) {
		return value * LENGTH_TO_M[f] / LENGTH_TO_M[t];
	}

	// weight
	if (Object.prototype.hasOwnProperty.call(WEIGHT_TO_KG, f) &&
	    Object.prototype.hasOwnProperty.call(WEIGHT_TO_KG, t)) {
		return value * WEIGHT_TO_KG[f] / WEIGHT_TO_KG[t];
	}

	// temperature
	const TEMPS = new Set(["c", "f", "k"]);
	if (TEMPS.has(f) && TEMPS.has(t)) {
		// step 1: to Kelvin
		let k;
		if (f === "c") k = value + 273.15;
		else if (f === "f") k = (value - 32) * 5 / 9 + 273.15;
		else k = value;
		// step 2: from Kelvin to target
		if (t === "c") return k - 273.15;
		if (t === "f") return (k - 273.15) * 9 / 5 + 32;
		return k; // t === "k"
	}

	throw new Error(`Cannot convert from "${fromUnit}" to "${toUnit}"`);
}

export const UNIT_GROUPS = {
	length:      ["m", "km", "cm", "mm", "mi", "ft", "in", "yd"],
	weight:      ["kg", "g", "lb", "oz"],
	temperature: ["C", "F", "K"],
};
