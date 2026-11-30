import { useState } from "react";
import "../library-math.css";

// ── Helpers ───────────────────────────────────────────────────────────────────

function gcd(a, b) {
	a = Math.abs(a); b = Math.abs(b);
	while (b) { [a, b] = [b, a % b]; }
	return a || 1;
}

function simplify(n, d) {
	if (d === 0) return { n: 0, d: 0 };
	const g = gcd(Math.abs(n), Math.abs(d));
	return { n: n / g, d: d / g };
}

function compute(n1, d1, n2, d2, op) {
	let rn, rd;
	if (op === "+") { rn = n1 * d2 + n2 * d1; rd = d1 * d2; }
	else if (op === "-") { rn = n1 * d2 - n2 * d1; rd = d1 * d2; }
	else if (op === "×") { rn = n1 * n2; rd = d1 * d2; }
	else /* ÷ */ { rn = n1 * d2; rd = d1 * n2; }
	return simplify(rn, rd);
}

// ── SVG shapes ────────────────────────────────────────────────────────────────

/** Circle pie chart showing n/d filled. */
function CircleVis({ n, d, color = "var(--os-accent)", size = 80, label }) {
	if (!d || d <= 0) return <svg width={size} height={size} className="os-math-frac-svg" aria-label={label}><circle cx={size/2} cy={size/2} r={size/2 - 4} fill="var(--os-surface2)" stroke="var(--os-border)" strokeWidth={1} /></svg>;

	const r = size / 2 - 4;
	const cx = size / 2;
	const cy = size / 2;
	const nClamped = Math.max(0, Math.min(Math.abs(n), Math.abs(d)));
	const fraction = d === 0 ? 0 : nClamped / Math.abs(d);

	if (fraction <= 0) {
		return (
			<svg width={size} height={size} className="os-math-frac-svg" aria-label={label}>
				<circle cx={cx} cy={cy} r={r} fill="var(--os-surface2)" stroke="var(--os-border)" strokeWidth={1} />
			</svg>
		);
	}

	if (fraction >= 1) {
		return (
			<svg width={size} height={size} className="os-math-frac-svg" aria-label={label}>
				<circle cx={cx} cy={cy} r={r} fill={color} stroke="var(--os-border)" strokeWidth={1} />
			</svg>
		);
	}

	const angle = fraction * 2 * Math.PI - Math.PI / 2;
	const x1 = cx + r * Math.cos(-Math.PI / 2);
	const y1 = cy + r * Math.sin(-Math.PI / 2);
	const x2 = cx + r * Math.cos(angle);
	const y2 = cy + r * Math.sin(angle);
	const largeArc = fraction > 0.5 ? 1 : 0;

	return (
		<svg width={size} height={size} className="os-math-frac-svg" aria-label={label}>
			<circle cx={cx} cy={cy} r={r} fill="var(--os-surface2)" stroke="var(--os-border)" strokeWidth={1} />
			<path
				d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`}
				fill={color}
			/>
			<circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--os-border)" strokeWidth={1} />
		</svg>
	);
}

/** Bar showing n/d filled. */
function BarVis({ n, d, color = "var(--os-accent)", width = 100, height = 32, label }) {
	if (!d || d <= 0) return <svg width={width} height={height} className="os-math-frac-svg" aria-label={label}><rect x={1} y={1} width={width-2} height={height-2} fill="var(--os-surface2)" stroke="var(--os-border)" strokeWidth={1} rx={4} /></svg>;

	const nClamped = Math.max(0, Math.min(Math.abs(n), Math.abs(d)));
	const fraction = nClamped / Math.abs(d);
	const fillW = (width - 2) * fraction;
	const segW = (width - 2) / Math.abs(d);

	const dividers = [];
	for (let i = 1; i < Math.abs(d) && Math.abs(d) <= 20; i++) {
		dividers.push(1 + i * segW);
	}

	return (
		<svg width={width} height={height} className="os-math-frac-svg" aria-label={label}>
			<rect x={1} y={1} width={width-2} height={height-2} fill="var(--os-surface2)" stroke="var(--os-border)" strokeWidth={1} rx={4} />
			{fillW > 0 && (
				<rect x={1} y={1} width={fillW} height={height-2} fill={color} rx={4} />
			)}
			{dividers.map((dx, i) => (
				<line key={i} x1={dx} y1={1} x2={dx} y2={height-1} stroke="var(--os-border)" strokeWidth={1} />
			))}
		</svg>
	);
}

// ── Component ─────────────────────────────────────────────────────────────────

const OPS = ["+", "-", "×", "÷"];

export default function FractionsApp({ windowId, props }) {
	const [n1, setN1] = useState(1);
	const [d1, setD1] = useState(2);
	const [n2, setN2] = useState(1);
	const [d2, setD2] = useState(3);
	const [op, setOp] = useState("+");
	const [shape, setShape] = useState("circle"); // "circle" | "bar"

	const parseN = (v) => { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; };
	const parseD = (v) => { const n = parseInt(v, 10); return (isNaN(n) || n <= 0) ? 1 : n; };

	const rn1 = parseN(n1), rd1 = parseD(d1);
	const rn2 = parseN(n2), rd2 = parseD(d2);
	const result = compute(rn1, rd1, rn2, rd2, op);

	const Vis = shape === "circle" ? CircleVis : BarVis;
	const visProps = shape === "circle"
		? { size: 90 }
		: { width: 110, height: 34 };

	const badDivisor = op === "÷" && rn2 === 0;
	const badResult = result.d === 0;

	return (
		<div className="os-math-fractions">
			{/* Shape selector */}
			<div className="os-math-row">
				<span className="os-math-label">Shape</span>
				{["circle", "bar"].map((s) => (
					<button
						key={s}
						className={`os-math-chip${shape === s ? " os-math-active" : ""}`}
						onClick={() => setShape(s)}
					>
						{s === "circle" ? "Circle" : "Bar"}
					</button>
				))}
			</div>

			{/* Operation selector */}
			<div className="os-math-row">
				<span className="os-math-label">Operation</span>
				{OPS.map((o) => (
					<button
						key={o}
						className={`os-math-chip${op === o ? " os-math-active" : ""}`}
						onClick={() => setOp(o)}
					>
						{o}
					</button>
				))}
			</div>

			{/* Fraction inputs */}
			<div className="os-math-frac-controls">
				<div className="os-math-frac-entry">
					<label>Numerator</label>
					<input
						className="os-math-frac-num"
						type="number"
						value={n1}
						onChange={(e) => setN1(e.target.value)}
					/>
					<div className="os-math-frac-line" />
					<input
						className="os-math-frac-num"
						type="number"
						min="1"
						value={d1}
						onChange={(e) => setD1(e.target.value)}
					/>
					<label>Denominator</label>
				</div>

				<div style={{ fontSize: 24, fontWeight: 700, alignSelf: "center", color: "var(--os-text-muted)" }}>
					{op}
				</div>

				<div className="os-math-frac-entry">
					<label>Numerator</label>
					<input
						className="os-math-frac-num"
						type="number"
						value={n2}
						onChange={(e) => setN2(e.target.value)}
					/>
					<div className="os-math-frac-line" />
					<input
						className="os-math-frac-num"
						type="number"
						min="1"
						value={d2}
						onChange={(e) => setD2(e.target.value)}
					/>
					<label>Denominator</label>
				</div>
			</div>

			{/* Visualisation */}
			<div className="os-math-frac-vis">
				<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
					<Vis {...visProps} n={rn1} d={rd1} color="var(--os-accent)" label={`${rn1}/${rd1}`} />
					<span className="os-math-label">{rn1}/{rd1}</span>
				</div>

				<div className="os-math-frac-vis-label">{op}</div>

				<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
					<Vis {...visProps} n={rn2} d={rd2} color="#81c995" label={`${rn2}/${rd2}`} />
					<span className="os-math-label">{rn2}/{rd2}</span>
				</div>

				<div className="os-math-frac-vis-label">=</div>

				{badDivisor || badResult ? (
					<span style={{ color: "var(--os-danger, #f28b82)", fontSize: 16 }}>
						undefined
					</span>
				) : (
					<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
						<Vis {...visProps} n={result.n} d={result.d} color="#fdd663" label={`${result.n}/${result.d}`} />
						<span className="os-math-label">{result.n}/{result.d}</span>
					</div>
				)}
			</div>

			{/* Result as fraction notation */}
			{!badDivisor && !badResult && (
				<div className="os-math-frac-result-label">
					<span style={{ fontSize: 14, color: "var(--os-text-muted)" }}>
						{rn1}/{rd1} {op} {rn2}/{rd2} = {result.n}/{result.d}
					</span>
				</div>
			)}
		</div>
	);
}
