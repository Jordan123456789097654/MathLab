import { useState, useRef, useEffect, useMemo } from "react";

// ── Symbol & template definitions ────────────────────────────────────────────

const TOOLBAR_GROUPS = [
	{
		label: "Structures",
		items: [
			{ label: "a/b", title: "Fraction", insert: "\\frac{a}{b}" },
			{ label: "√x", title: "Square root", insert: "\\sqrt{x}" },
			{ label: "ⁿ√x", title: "nth root", insert: "\\sqrt[n]{x}" },
			{ label: "x²", title: "Exponent", insert: "x^{2}" },
			{ label: "xᵢ", title: "Subscript", insert: "x_{i}" },
			{ label: "( )", title: "Parentheses", insert: "\\left( x \\right)" },
		],
	},
	{
		label: "Calculus & Series",
		items: [
			{ label: "∫", title: "Definite integral", insert: "\\int_{a}^{b} f(x)\\,dx" },
			{ label: "∬", title: "Double integral", insert: "\\iint_{D} f(x,y)\\,dA" },
			{ label: "∑", title: "Summation", insert: "\\sum_{i=1}^{n} x_{i}" },
			{ label: "∏", title: "Product", insert: "\\prod_{i=1}^{n} x_{i}" },
			{ label: "lim", title: "Limit", insert: "\\lim_{x \\to \\infty} f(x)" },
			{ label: "d/dx", title: "Derivative", insert: "\\frac{d}{dx}" },
		],
	},
	{
		label: "Greek",
		items: [
			{ label: "π", title: "pi", insert: "\\pi" },
			{ label: "θ", title: "theta", insert: "\\theta" },
			{ label: "α", title: "alpha", insert: "\\alpha" },
			{ label: "β", title: "beta", insert: "\\beta" },
			{ label: "γ", title: "gamma", insert: "\\gamma" },
			{ label: "Δ", title: "Delta", insert: "\\Delta" },
			{ label: "λ", title: "lambda", insert: "\\lambda" },
			{ label: "σ", title: "sigma", insert: "\\sigma" },
			{ label: "ω", title: "omega", insert: "\\omega" },
		],
	},
	{
		label: "Matrices & Ops",
		items: [
			{ label: "[M]", title: "2×2 Matrix (parens)", insert: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}" },
			{ label: "⟦M⟧", title: "2×2 Matrix (brackets)", insert: "\\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\end{bmatrix}" },
			{ label: "±", title: "Plus-minus", insert: "\\pm" },
			{ label: "×", title: "Times", insert: "\\times" },
			{ label: "≤", title: "Less or equal", insert: "\\leq" },
			{ label: "≥", title: "Greater or equal", insert: "\\geq" },
			{ label: "≠", title: "Not equal", insert: "\\neq" },
			{ label: "≈", title: "Approximately", insert: "\\approx" },
			{ label: "∞", title: "Infinity", insert: "\\infty" },
			{ label: "→", title: "Arrow", insert: "\\to" },
		],
	},
];

const PRESETS = [
	{ name: "Quadratic Formula", latex: "x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}" },
	{ name: "Euler's Identity", latex: "e^{i\\pi} + 1 = 0" },
	{ name: "Gaussian Integral", latex: "\\int_{-\\infty}^{\\infty} e^{-x^{2}}\\,dx = \\sqrt{\\pi}" },
	{ name: "Taylor Series", latex: "e^{x} = \\sum_{n=0}^{\\infty} \\frac{x^{n}}{n!}" },
	{ name: "2×2 Determinant", latex: "\\det\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix} = ad - bc" },
];

const GREEK_MAP = {
	"\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\epsilon": "ε",
	"\\zeta": "ζ", "\\eta": "η", "\\theta": "θ", "\\iota": "ι", "\\kappa": "κ",
	"\\lambda": "λ", "\\mu": "μ", "\\nu": "ν", "\\xi": "ξ", "\\pi": "π",
	"\\rho": "ρ", "\\sigma": "σ", "\\tau": "τ", "\\upsilon": "υ", "\\phi": "φ",
	"\\chi": "χ", "\\psi": "ψ", "\\omega": "ω",
	"\\Gamma": "Γ", "\\Delta": "Δ", "\\Theta": "Θ", "\\Lambda": "Λ",
	"\\Xi": "Ξ", "\\Pi": "Π", "\\Sigma": "Σ", "\\Phi": "Φ", "\\Psi": "Ψ", "\\Omega": "Ω",
	"\\infty": "∞", "\\pm": "±", "\\mp": "∓", "\\times": "×", "\\div": "÷",
	"\\cdot": "·", "\\leq": "≤", "\\le": "≤", "\\geq": "≥", "\\ge": "≥",
	"\\neq": "≠", "\\ne": "≠", "\\approx": "≈", "\\equiv": "≡",
	"\\to": "→", "\\rightarrow": "→", "\\leftarrow": "←", "\\Rightarrow": "⇒",
	"\\partial": "∂", "\\nabla": "∇", "\\forall": "∀", "\\exists": "∃",
	"\\in": "∈", "\\notin": "∉", "\\subset": "⊂", "\\cup": "∪", "\\cap": "∩",
	"\\,": " ", "\\;": " ", "\\:": " ", "\\!": "", "\\quad": "  ",
	"\\left(": "(", "\\right)": ")", "\\left[": "[", "\\right]": "]",
	"\\left|": "|", "\\right|": "|", "\\{": "{", "\\}": "}",
	"\\det": "det", "\\sin": "sin", "\\cos": "cos", "\\tan": "tan",
	"\\log": "log", "\\ln": "ln", "\\exp": "exp",
};

// ── Lightweight LaTeX AST Parser ─────────────────────────────────────────────

function readBraced(str, pos) {
	if (pos >= str.length) return { value: "", next: pos };
	if (str[pos] === "{") {
		let depth = 1;
		let i = pos + 1;
		while (i < str.length && depth > 0) {
			if (str[i] === "{") depth++;
			else if (str[i] === "}") depth--;
			i++;
		}
		return { value: str.slice(pos + 1, Math.max(pos + 1, i - 1)), next: i };
	}
	if (str[pos] === "\\") {
		const m = str.slice(pos).match(/^\\[a-zA-Z]+/);
		if (m) return { value: m[0], next: pos + m[0].length };
	}
	return { value: str[pos], next: pos + 1 };
}

function parseLatex(input) {
	const nodes = [];
	let i = 0;
	const s = input || "";

	while (i < s.length) {
		// Matrix environments
		const envMatch = s.slice(i).match(/^\\begin\{(pmatrix|bmatrix|matrix)\}([\s\S]*?)\\end\{\1\}/);
		if (envMatch) {
			const envType = envMatch[1];
			const body = envMatch[2].trim();
			const rows = body.split("\\\\").map((row) =>
				row.split("&").map((cell) => parseLatex(cell.trim()))
			);
			nodes.push({ type: "matrix", env: envType, rows });
			i += envMatch[0].length;
			continue;
		}

		// \frac{a}{b}
		if (s.startsWith("\\frac", i) && !/[a-zA-Z]/.test(s[i + 5] || "")) {
			let p = i + 5;
			while (s[p] === " ") p++;
			const num = readBraced(s, p);
			p = num.next;
			while (s[p] === " ") p++;
			const den = readBraced(s, p);
			nodes.push({ type: "frac", num: parseLatex(num.value), den: parseLatex(den.value) });
			i = den.next;
			continue;
		}

		// \sqrt[n]{x} or \sqrt{x}
		if (s.startsWith("\\sqrt", i) && !/[a-zA-Z]/.test(s[i + 5] || "")) {
			let p = i + 5;
			while (s[p] === " ") p++;
			let root = null;
			if (s[p] === "[") {
				const close = s.indexOf("]", p);
				if (close !== -1) {
					root = parseLatex(s.slice(p + 1, close));
					p = close + 1;
				}
			}
			while (s[p] === " ") p++;
			const body = readBraced(s, p);
			nodes.push({ type: "sqrt", root, body: parseLatex(body.value) });
			i = body.next;
			continue;
		}

		// Big operators: \sum, \prod, \int, \iint, \lim
		const bigOpMatch = s.slice(i).match(/^\\(iint|int|sum|prod|lim)(?![a-zA-Z])/);
		if (bigOpMatch) {
			const op = bigOpMatch[1];
			let p = i + bigOpMatch[0].length;
			let sub = null;
			let sup = null;
			for (let k = 0; k < 2; k++) {
				while (s[p] === " ") p++;
				if (s[p] === "_" && !sub) {
					const b = readBraced(s, p + 1);
					sub = parseLatex(b.value);
					p = b.next;
				} else if (s[p] === "^" && !sup) {
					const b = readBraced(s, p + 1);
					sup = parseLatex(b.value);
					p = b.next;
				}
			}
			const sym = op === "sum" ? "∑" : op === "prod" ? "∏" : op === "int" ? "∫" : op === "iint" ? "∬" : "lim";
			nodes.push({ type: "bigop", op, sym, sub, sup });
			i = p;
			continue;
		}

		// Superscript / subscript attached to previous node or standalone
		if (s[i] === "^" || s[i] === "_") {
			const kind = s[i] === "^" ? "sup" : "sub";
			const b = readBraced(s, i + 1);
			const prev = nodes[nodes.length - 1];
			if (prev && prev.type === "script") {
				prev[kind] = parseLatex(b.value);
			} else if (prev) {
				nodes[nodes.length - 1] = { type: "script", base: prev, [kind]: parseLatex(b.value) };
			} else {
				nodes.push({ type: "script", base: { type: "text", value: "" }, [kind]: parseLatex(b.value) });
			}
			i = b.next;
			continue;
		}

		// Escaped commands & symbols
		if (s[i] === "\\") {
			const cmd = s.slice(i).match(/^(\\[a-zA-Z]+|\\[,;:!{}])/);
			if (cmd) {
				const token = cmd[1];
				const mapped = GREEK_MAP[token];
				nodes.push({ type: "text", value: mapped !== undefined ? mapped : token.slice(1) });
				i += token.length;
				continue;
			}
		}

		// Braced group
		if (s[i] === "{") {
			const b = readBraced(s, i);
			nodes.push({ type: "group", children: parseLatex(b.value) });
			i = b.next;
			continue;
		}

		// Plain characters
		nodes.push({ type: "text", value: s[i] });
		i++;
	}

	return nodes;
}

// ── React HTML Math Renderer ─────────────────────────────────────────────────

function RenderNodes({ nodes }) {
	return nodes.map((node, idx) => {
		if (node.type === "text") {
			return <span key={idx}>{node.value}</span>;
		}
		if (node.type === "group") {
			return <span key={idx}><RenderNodes nodes={node.children} /></span>;
		}
		if (node.type === "frac") {
			return (
				<span key={idx} className="eqb-frac">
					<span className="eqb-frac-num"><RenderNodes nodes={node.num} /></span>
					<span className="eqb-frac-den"><RenderNodes nodes={node.den} /></span>
				</span>
			);
		}
		if (node.type === "sqrt") {
			return (
				<span key={idx} className="eqb-sqrt-wrap">
					{node.root && <sup className="eqb-sqrt-root"><RenderNodes nodes={node.root} /></sup>}
					<span className="eqb-sqrt-sym">√</span>
					<span className="eqb-sqrt-body"><RenderNodes nodes={node.body} /></span>
				</span>
			);
		}
		if (node.type === "bigop") {
			return (
				<span key={idx} className="eqb-bigop">
					{node.sup && <span className="eqb-bigop-sup"><RenderNodes nodes={node.sup} /></span>}
					<span className={node.op === "lim" ? "eqb-bigop-lim" : "eqb-bigop-sym"}>{node.sym}</span>
					{node.sub && <span className="eqb-bigop-sub"><RenderNodes nodes={node.sub} /></span>}
				</span>
			);
		}
		if (node.type === "script") {
			return (
				<span key={idx} className="eqb-script">
					<RenderNodes nodes={[node.base]} />
					<span className="eqb-script-stack">
						{node.sup && <sup className="eqb-sup"><RenderNodes nodes={node.sup} /></sup>}
						{node.sub && <sub className="eqb-sub"><RenderNodes nodes={node.sub} /></sub>}
					</span>
				</span>
			);
		}
		if (node.type === "matrix") {
			const cols = Math.max(1, ...node.rows.map((r) => r.length));
			const isBracket = node.env === "bmatrix";
			return (
				<span key={idx} className={`eqb-matrix ${isBracket ? "eqb-matrix-bracket" : "eqb-matrix-paren"}`}>
					<span className="eqb-matrix-grid" style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}>
						{node.rows.flatMap((row, rIdx) =>
							row.map((cell, cIdx) => (
								<span key={`${rIdx}-${cIdx}`} className="eqb-matrix-cell">
									<RenderNodes nodes={cell} />
								</span>
							))
						)}
					</span>
				</span>
			);
		}
		return null;
	});
}

// ── Canvas PNG Renderer for Export ───────────────────────────────────────────

function nodesToPlainText(nodes) {
	return nodes
		.map((n) => {
			if (n.type === "text") return n.value;
			if (n.type === "group") return nodesToPlainText(n.children);
			if (n.type === "frac") return `(${nodesToPlainText(n.num)})/(${nodesToPlainText(n.den)})`;
			if (n.type === "sqrt") return `√(${nodesToPlainText(n.body)})`;
			if (n.type === "bigop") return `${n.sym}${n.sub ? "_" + nodesToPlainText(n.sub) : ""}${n.sup ? "^" + nodesToPlainText(n.sup) : ""}`;
			if (n.type === "script") return `${nodesToPlainText([n.base])}${n.sub ? "_" + nodesToPlainText(n.sub) : ""}${n.sup ? "^" + nodesToPlainText(n.sup) : ""}`;
			if (n.type === "matrix") return `[${n.rows.map((r) => r.map(nodesToPlainText).join(", ")).join("; ")}]`;
			return "";
		})
		.join("");
}

function measureNodes(ctx, nodes, fontSize) {
	let w = 0;
	let maxAbove = fontSize * 0.7;
	let maxBelow = fontSize * 0.35;

	for (const node of nodes) {
		if (node.type === "text") {
			ctx.font = `${fontSize}px "Cambria Math", "Times New Roman", Georgia, serif`;
			w += ctx.measureText(node.value).width;
		} else if (node.type === "group") {
			const m = measureNodes(ctx, node.children, fontSize);
			w += m.w;
			maxAbove = Math.max(maxAbove, m.above);
			maxBelow = Math.max(maxBelow, m.below);
		} else if (node.type === "frac") {
			const subSize = Math.max(12, fontSize * 0.78);
			const numM = measureNodes(ctx, node.num, subSize);
			const denM = measureNodes(ctx, node.den, subSize);
			w += Math.max(numM.w, denM.w) + 14;
			maxAbove = Math.max(maxAbove, numM.above + numM.below + 8);
			maxBelow = Math.max(maxBelow, denM.above + denM.below + 8);
		} else if (node.type === "sqrt") {
			const bodyM = measureNodes(ctx, node.body, fontSize);
			w += bodyM.w + fontSize * 0.75;
			maxAbove = Math.max(maxAbove, bodyM.above + 8);
			maxBelow = Math.max(maxBelow, bodyM.below);
		} else if (node.type === "bigop") {
			const symSize = node.op === "lim" ? fontSize * 0.85 : fontSize * 1.45;
			ctx.font = `${symSize}px "Cambria Math", "Times New Roman", Georgia, serif`;
			let opW = ctx.measureText(node.sym).width;
			const limSize = Math.max(11, fontSize * 0.6);
			if (node.sub) opW = Math.max(opW, measureNodes(ctx, node.sub, limSize).w);
			if (node.sup) opW = Math.max(opW, measureNodes(ctx, node.sup, limSize).w);
			w += opW + 8;
			maxAbove = Math.max(maxAbove, fontSize * 0.95 + (node.sup ? limSize : 0));
			maxBelow = Math.max(maxBelow, fontSize * 0.55 + (node.sub ? limSize : 0));
		} else if (node.type === "script") {
			const baseM = measureNodes(ctx, [node.base], fontSize);
			const sSize = Math.max(11, fontSize * 0.65);
			const supM = node.sup ? measureNodes(ctx, node.sup, sSize) : { w: 0 };
			const subM = node.sub ? measureNodes(ctx, node.sub, sSize) : { w: 0 };
			w += baseM.w + Math.max(supM.w, subM.w) + 2;
			maxAbove = Math.max(maxAbove, baseM.above + (node.sup ? sSize * 0.55 : 0));
			maxBelow = Math.max(maxBelow, baseM.below + (node.sub ? sSize * 0.45 : 0));
		} else if (node.type === "matrix") {
			const cellSize = fontSize * 0.85;
			const rowH = cellSize * 1.4;
			const totalH = node.rows.length * rowH;
			let totalW = 24;
			const colCount = Math.max(1, ...node.rows.map((r) => r.length));
			for (let c = 0; c < colCount; c++) {
				let cw = 18;
				for (const r of node.rows) {
					if (r[c]) cw = Math.max(cw, measureNodes(ctx, r[c], cellSize).w);
				}
				totalW += cw + 14;
			}
			w += totalW;
			maxAbove = Math.max(maxAbove, totalH / 2 + 4);
			maxBelow = Math.max(maxBelow, totalH / 2 + 4);
		}
	}
	return { w, above: maxAbove, below: maxBelow };
}

function drawNodes(ctx, nodes, x, baselineY, fontSize) {
	let curX = x;
	for (const node of nodes) {
		if (node.type === "text") {
			ctx.font = `${fontSize}px "Cambria Math", "Times New Roman", Georgia, serif`;
			ctx.fillText(node.value, curX, baselineY);
			curX += ctx.measureText(node.value).width;
		} else if (node.type === "group") {
			curX = drawNodes(ctx, node.children, curX, baselineY, fontSize);
		} else if (node.type === "frac") {
			const subSize = Math.max(12, fontSize * 0.78);
			const numM = measureNodes(ctx, node.num, subSize);
			const denM = measureNodes(ctx, node.den, subSize);
			const boxW = Math.max(numM.w, denM.w) + 14;
			const barY = baselineY - fontSize * 0.28;
			drawNodes(ctx, node.num, curX + (boxW - numM.w) / 2, barY - numM.below - 4, subSize);
			ctx.fillRect(curX + 3, barY, boxW - 6, 1.8);
			drawNodes(ctx, node.den, curX + (boxW - denM.w) / 2, barY + denM.above + 5, subSize);
			curX += boxW;
		} else if (node.type === "sqrt") {
			const bodyM = measureNodes(ctx, node.body, fontSize);
			const radW = fontSize * 0.65;
			const topY = baselineY - bodyM.above - 4;
			ctx.beginPath();
			ctx.moveTo(curX + 2, baselineY - fontSize * 0.25);
			ctx.lineTo(curX + radW * 0.45, baselineY + bodyM.below * 0.5);
			ctx.lineTo(curX + radW * 0.9, topY);
			ctx.lineTo(curX + radW + bodyM.w + 4, topY);
			ctx.lineWidth = 2;
			ctx.stroke();
			drawNodes(ctx, node.body, curX + radW + 2, baselineY, fontSize);
			curX += radW + bodyM.w + 8;
		} else if (node.type === "bigop") {
			const symSize = node.op === "lim" ? fontSize * 0.85 : fontSize * 1.45;
			ctx.font = `${symSize}px "Cambria Math", "Times New Roman", Georgia, serif`;
			const symW = ctx.measureText(node.sym).width;
			const limSize = Math.max(11, fontSize * 0.6);
			const subM = node.sub ? measureNodes(ctx, node.sub, limSize) : { w: 0 };
			const supM = node.sup ? measureNodes(ctx, node.sup, limSize) : { w: 0 };
			const boxW = Math.max(symW, subM.w, supM.w) + 8;
			ctx.font = `${symSize}px "Cambria Math", "Times New Roman", Georgia, serif`;
			ctx.fillText(node.sym, curX + (boxW - symW) / 2, baselineY + fontSize * 0.14);
			if (node.sup) drawNodes(ctx, node.sup, curX + (boxW - supM.w) / 2, baselineY - fontSize * 0.85, limSize);
			if (node.sub) drawNodes(ctx, node.sub, curX + (boxW - subM.w) / 2, baselineY + fontSize * 0.72, limSize);
			curX += boxW;
		} else if (node.type === "script") {
			curX = drawNodes(ctx, [node.base], curX, baselineY, fontSize);
			const sSize = Math.max(11, fontSize * 0.65);
			const supW = node.sup ? measureNodes(ctx, node.sup, sSize).w : 0;
			const subW = node.sub ? measureNodes(ctx, node.sub, sSize).w : 0;
			if (node.sup) drawNodes(ctx, node.sup, curX, baselineY - fontSize * 0.45, sSize);
			if (node.sub) drawNodes(ctx, node.sub, curX, baselineY + fontSize * 0.28, sSize);
			curX += Math.max(supW, subW) + 2;
		} else if (node.type === "matrix") {
			const cellSize = fontSize * 0.85;
			const rowH = cellSize * 1.4;
			const colCount = Math.max(1, ...node.rows.map((r) => r.length));
			const colWidths = Array.from({ length: colCount }, (_, c) => {
				let cw = 18;
				for (const r of node.rows) {
					if (r[c]) cw = Math.max(cw, measureNodes(ctx, r[c], cellSize).w);
				}
				return cw;
			});
			const totalW = colWidths.reduce((a, b) => a + b + 14, 24);
			const totalH = node.rows.length * rowH;
			const topY = baselineY - totalH / 2 - fontSize * 0.2;
			ctx.lineWidth = 2;
			// Left bracket
			ctx.beginPath();
			ctx.moveTo(curX + 10, topY);
			ctx.lineTo(curX + 4, topY);
			ctx.lineTo(curX + 4, topY + totalH);
			ctx.lineTo(curX + 10, topY + totalH);
			ctx.stroke();
			// Right bracket
			ctx.beginPath();
			ctx.moveTo(curX + totalW - 10, topY);
			ctx.lineTo(curX + totalW - 4, topY);
			ctx.lineTo(curX + totalW - 4, topY + totalH);
			ctx.lineTo(curX + totalW - 10, topY + totalH);
			ctx.stroke();

			node.rows.forEach((row, rIdx) => {
				let cellX = curX + 14;
				const cellY = topY + rIdx * rowH + cellSize * 0.95;
				row.forEach((cell, cIdx) => {
					const cm = measureNodes(ctx, cell, cellSize);
					drawNodes(ctx, cell, cellX + (colWidths[cIdx] - cm.w) / 2, cellY, cellSize);
					cellX += colWidths[cIdx] + 14;
				});
			});
			curX += totalW;
		}
	}
	return curX;
}

function renderEquationToPngBlob(ast) {
	return new Promise((resolve) => {
		const canvas = document.createElement("canvas");
		const ctx = canvas.getContext("2d");
		const fontSize = 32;
		const m = measureNodes(ctx, ast, fontSize);
		const padX = 40;
		const padY = 32;
		const width = Math.max(260, Math.ceil(m.w + padX * 2));
		const height = Math.max(110, Math.ceil(m.above + m.below + padY * 2));
		const scale = 2;

		canvas.width = width * scale;
		canvas.height = height * scale;
		ctx.scale(scale, scale);

		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, width, height);
		ctx.fillStyle = "#0f172a";
		ctx.strokeStyle = "#0f172a";

		const baselineY = padY + m.above;
		const startX = Math.max(padX, (width - m.w) / 2);
		drawNodes(ctx, ast, startX, baselineY, fontSize);

		canvas.toBlob((blob) => resolve(blob), "image/png");
	});
}

// ── Modal Component ──────────────────────────────────────────────────────────

export default function EquationBuilderModal({ isOpen = true, onClose, initialLatex = "", onInsert }) {
	const [latex, setLatex] = useState(initialLatex || "x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}");
	const [copied, setCopied] = useState("");
	const [saving, setSaving] = useState(false);
	const [statusMsg, setStatusMsg] = useState("");
	const textareaRef = useRef(null);

	useEffect(() => {
		if (initialLatex) setLatex(initialLatex);
	}, [initialLatex]);

	const ast = useMemo(() => parseLatex(latex), [latex]);

	if (!isOpen) return null;

	function insertSnippet(snippet) {
		const el = textareaRef.current;
		if (!el) {
			setLatex((prev) => prev + snippet);
			return;
		}
		const start = el.selectionStart ?? latex.length;
		const end = el.selectionEnd ?? latex.length;
		const next = latex.slice(0, start) + snippet + latex.slice(end);
		setLatex(next);
		requestAnimationFrame(() => {
			el.focus();
			const caret = start + snippet.length;
			el.setSelectionRange(caret, caret);
		});
	}

	async function copyText(text, label) {
		try {
			await navigator.clipboard.writeText(text);
			setCopied(label);
			setTimeout(() => setCopied(""), 1800);
		} catch {
			setStatusMsg("Clipboard unavailable.");
		}
	}

	async function exportPng() {
		const blob = await renderEquationToPngBlob(ast);
		if (!blob) return;
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `equation-${Date.now()}.png`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 5000);
		setStatusMsg("Exported PNG download.");
	}

	async function savePngToFiles() {
		setSaving(true);
		setStatusMsg("");
		try {
			const blob = await renderEquationToPngBlob(ast);
			if (!blob) throw new Error("Failed to render PNG.");
			const fileName = `equation-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
			const res = await fetch(`/api/files/upload?parent=root&name=${encodeURIComponent(fileName)}`, {
				method: "POST",
				headers: { "Content-Type": "image/png" },
				body: blob,
			});
			if (!res.ok) throw new Error(`Upload failed (${res.status})`);
			setStatusMsg(`Saved "${fileName}" to FilesApp.`);
		} catch (e) {
			setStatusMsg(e.message || "Could not save to FilesApp.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<div
			className="eqb-overlay"
			onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}
		>
			<style>{`
				.eqb-overlay {
					position: fixed; inset: 0; z-index: 9500;
					background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(4px);
					display: flex; align-items: center; justify-content: center; padding: 16px;
				}
				.eqb-modal {
					width: min(760px, 100%); max-height: 90vh; overflow-y: auto;
					background: var(--os-bg, #1e1f24); color: var(--os-text, #e8eaed);
					border: 1px solid var(--os-border, rgba(255,255,255,0.14));
					border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,0.45);
					display: flex; flex-direction: column;
				}
				.eqb-header {
					display: flex; align-items: center; justify-content: space-between;
					padding: 12px 16px; border-bottom: 1px solid var(--os-border, rgba(255,255,255,0.12));
				}
				.eqb-title { font-weight: 600; font-size: 1rem; display: flex; align-items: center; gap: 8px; }
				.eqb-close {
					background: transparent; border: none; color: inherit; cursor: pointer;
					font-size: 1.2rem; padding: 4px 8px; border-radius: 6px;
				}
				.eqb-close:hover { background: rgba(128,128,128,0.18); }
				.eqb-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
				.eqb-presets { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
				.eqb-preset-label { font-size: 0.78rem; opacity: 0.7; margin-right: 4px; }
				.eqb-chip {
					padding: 3px 10px; border-radius: 999px; font-size: 0.76rem; cursor: pointer;
					border: 1px solid var(--os-border, rgba(255,255,255,0.16));
					background: var(--os-surface2, rgba(255,255,255,0.06)); color: inherit;
				}
				.eqb-chip:hover { border-color: var(--os-accent, #8ab4f8); }
				.eqb-toolbar { display: flex; flex-direction: column; gap: 8px; }
				.eqb-group { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
				.eqb-group-label {
					font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em;
					opacity: 0.65; min-width: 105px;
				}
				.eqb-tool-btn {
					padding: 5px 10px; border-radius: 6px; font-size: 0.85rem; cursor: pointer;
					border: 1px solid var(--os-border, rgba(255,255,255,0.14));
					background: var(--os-surface, rgba(255,255,255,0.05)); color: inherit;
					font-family: "Cambria Math", "Times New Roman", serif;
				}
				.eqb-tool-btn:hover { background: var(--os-accent, #8ab4f8); color: #0b0c10; border-color: transparent; }
				.eqb-textarea {
					width: 100%; min-height: 76px; padding: 10px 12px; border-radius: 8px;
					border: 1px solid var(--os-border, rgba(255,255,255,0.16));
					background: var(--os-input-bg, rgba(0,0,0,0.22)); color: inherit;
					font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9rem;
					resize: vertical; box-sizing: border-box;
				}
				.eqb-preview-box {
					min-height: 92px; padding: 18px 20px; border-radius: 10px;
					background: #ffffff; color: #0f172a; border: 1px solid rgba(0,0,0,0.12);
					display: flex; align-items: center; justify-content: center; overflow-x: auto;
					font-family: "Cambria Math", "Times New Roman", Georgia, serif; font-size: 1.55rem;
				}
				.eqb-frac { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; margin: 0 3px; font-size: 0.82em; }
				.eqb-frac-num { padding: 0 4px 2px; border-bottom: 1.5px solid currentColor; }
				.eqb-frac-den { padding: 2px 4px 0; }
				.eqb-sqrt-wrap { display: inline-flex; align-items: baseline; margin: 0 2px; }
				.eqb-sqrt-root { font-size: 0.6em; margin-right: -2px; }
				.eqb-sqrt-sym { font-size: 1.15em; line-height: 1; }
				.eqb-sqrt-body { border-top: 1.5px solid currentColor; padding: 1px 3px 0; }
				.eqb-bigop { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; margin: 0 4px; line-height: 1; }
				.eqb-bigop-sym { font-size: 1.35em; }
				.eqb-bigop-lim { font-size: 0.85em; font-style: normal; }
				.eqb-bigop-sup, .eqb-bigop-sub { font-size: 0.58em; }
				.eqb-script { display: inline-flex; align-items: baseline; }
				.eqb-script-stack { display: inline-flex; flex-direction: column; font-size: 0.68em; line-height: 1; margin-left: 1px; }
				.eqb-matrix { display: inline-flex; align-items: center; vertical-align: middle; padding: 3px 8px; margin: 0 3px; }
				.eqb-matrix-paren { border-left: 2px solid currentColor; border-right: 2px solid currentColor; border-radius: 10px / 50%; }
				.eqb-matrix-bracket { border-left: 2px solid currentColor; border-right: 2px solid currentColor; }
				.eqb-matrix-grid { display: grid; gap: 4px 12px; text-align: center; font-size: 0.86em; }
				.eqb-footer {
					display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
					padding: 12px 16px; border-top: 1px solid var(--os-border, rgba(255,255,255,0.12));
				}
				.eqb-btn {
					padding: 6px 12px; border-radius: 8px; font-size: 0.84rem; cursor: pointer;
					border: 1px solid var(--os-border, rgba(255,255,255,0.18));
					background: var(--os-surface2, rgba(255,255,255,0.08)); color: inherit;
				}
				.eqb-btn-primary { background: var(--os-accent, #8ab4f8); color: #0b0c10; border-color: transparent; font-weight: 600; }
				.eqb-status { font-size: 0.8rem; opacity: 0.8; margin-right: auto; }
			`}</style>

			<div className="eqb-modal" role="dialog" aria-modal="true" aria-label="LaTeX Equation Builder">
				<div className="eqb-header">
					<span className="eqb-title">∑ LaTeX / Scientific Equation Builder</span>
					{onClose && (
						<button className="eqb-close" onClick={onClose} aria-label="Close">✕</button>
					)}
				</div>

				<div className="eqb-body">
					<div className="eqb-presets">
						<span className="eqb-preset-label">Presets:</span>
						{PRESETS.map((p) => (
							<button key={p.name} className="eqb-chip" onClick={() => setLatex(p.latex)}>
								{p.name}
							</button>
						))}
					</div>

					<div className="eqb-toolbar">
						{TOOLBAR_GROUPS.map((grp) => (
							<div key={grp.label} className="eqb-group">
								<span className="eqb-group-label">{grp.label}</span>
								{grp.items.map((item) => (
									<button
										key={item.title}
										className="eqb-tool-btn"
										title={`${item.title}: ${item.insert}`}
										onClick={() => insertSnippet(item.insert)}
									>
										{item.label}
									</button>
								))}
							</div>
						))}
					</div>

					<textarea
						ref={textareaRef}
						className="eqb-textarea"
						value={latex}
						onChange={(e) => setLatex(e.target.value)}
						placeholder="Enter LaTeX equation, e.g. \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
						aria-label="LaTeX source"
					/>

					<div className="eqb-preview-box" aria-label="Live equation preview">
						{latex.trim() ? <RenderNodes nodes={ast} /> : <span style={{ opacity: 0.4, fontSize: "0.95rem" }}>Preview appears here…</span>}
					</div>
				</div>

				<div className="eqb-footer">
					<span className="eqb-status">{statusMsg || (nodesToPlainText(ast) ? "" : "")}</span>
					<button className="eqb-btn" onClick={() => copyText(latex, "latex")}>
						{copied === "latex" ? "Copied LaTeX!" : "Copy LaTeX"}
					</button>
					<button className="eqb-btn" onClick={() => copyText(`$$\n${latex}\n$$`, "md")}>
						{copied === "md" ? "Copied Markdown!" : "Copy Markdown"}
					</button>
					<button className="eqb-btn" onClick={exportPng}>
						Export PNG
					</button>
					<button className="eqb-btn" onClick={savePngToFiles} disabled={saving}>
						{saving ? "Saving…" : "Save PNG to Files"}
					</button>
					{onInsert && (
						<button className="eqb-btn eqb-btn-primary" onClick={() => onInsert(latex)}>
							Insert
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
