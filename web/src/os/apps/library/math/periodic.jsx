import { useState } from "react";
import "../library-math.css";

// ── Element data (first 36) ───────────────────────────────────────────────────
// { z, sym, name, mass, group, period, col, row, type }
// col/row are 1-based grid positions (18-column layout)

const ELEMENTS = [
	{ z:  1, sym: "H",  name: "Hydrogen",   mass: 1.008,   group: 1,  period: 1, col: 1,  row: 1, type: "nonmetal"   },
	{ z:  2, sym: "He", name: "Helium",     mass: 4.003,   group: 18, period: 1, col: 18, row: 1, type: "noble"      },
	{ z:  3, sym: "Li", name: "Lithium",    mass: 6.941,   group: 1,  period: 2, col: 1,  row: 2, type: "alkali"     },
	{ z:  4, sym: "Be", name: "Beryllium",  mass: 9.012,   group: 2,  period: 2, col: 2,  row: 2, type: "alkaline"   },
	{ z:  5, sym: "B",  name: "Boron",      mass: 10.811,  group: 13, period: 2, col: 13, row: 2, type: "metalloid"  },
	{ z:  6, sym: "C",  name: "Carbon",     mass: 12.011,  group: 14, period: 2, col: 14, row: 2, type: "nonmetal"   },
	{ z:  7, sym: "N",  name: "Nitrogen",   mass: 14.007,  group: 15, period: 2, col: 15, row: 2, type: "nonmetal"   },
	{ z:  8, sym: "O",  name: "Oxygen",     mass: 15.999,  group: 16, period: 2, col: 16, row: 2, type: "nonmetal"   },
	{ z:  9, sym: "F",  name: "Fluorine",   mass: 18.998,  group: 17, period: 2, col: 17, row: 2, type: "halogen"    },
	{ z: 10, sym: "Ne", name: "Neon",       mass: 20.180,  group: 18, period: 2, col: 18, row: 2, type: "noble"      },
	{ z: 11, sym: "Na", name: "Sodium",     mass: 22.990,  group: 1,  period: 3, col: 1,  row: 3, type: "alkali"     },
	{ z: 12, sym: "Mg", name: "Magnesium",  mass: 24.305,  group: 2,  period: 3, col: 2,  row: 3, type: "alkaline"   },
	{ z: 13, sym: "Al", name: "Aluminium",  mass: 26.982,  group: 13, period: 3, col: 13, row: 3, type: "post"       },
	{ z: 14, sym: "Si", name: "Silicon",    mass: 28.086,  group: 14, period: 3, col: 14, row: 3, type: "metalloid"  },
	{ z: 15, sym: "P",  name: "Phosphorus", mass: 30.974,  group: 15, period: 3, col: 15, row: 3, type: "nonmetal"   },
	{ z: 16, sym: "S",  name: "Sulfur",     mass: 32.065,  group: 16, period: 3, col: 16, row: 3, type: "nonmetal"   },
	{ z: 17, sym: "Cl", name: "Chlorine",   mass: 35.453,  group: 17, period: 3, col: 17, row: 3, type: "halogen"    },
	{ z: 18, sym: "Ar", name: "Argon",      mass: 39.948,  group: 18, period: 3, col: 18, row: 3, type: "noble"      },
	{ z: 19, sym: "K",  name: "Potassium",  mass: 39.098,  group: 1,  period: 4, col: 1,  row: 4, type: "alkali"     },
	{ z: 20, sym: "Ca", name: "Calcium",    mass: 40.078,  group: 2,  period: 4, col: 2,  row: 4, type: "alkaline"   },
	{ z: 21, sym: "Sc", name: "Scandium",   mass: 44.956,  group: 3,  period: 4, col: 3,  row: 4, type: "transition" },
	{ z: 22, sym: "Ti", name: "Titanium",   mass: 47.867,  group: 4,  period: 4, col: 4,  row: 4, type: "transition" },
	{ z: 23, sym: "V",  name: "Vanadium",   mass: 50.942,  group: 5,  period: 4, col: 5,  row: 4, type: "transition" },
	{ z: 24, sym: "Cr", name: "Chromium",   mass: 51.996,  group: 6,  period: 4, col: 6,  row: 4, type: "transition" },
	{ z: 25, sym: "Mn", name: "Manganese",  mass: 54.938,  group: 7,  period: 4, col: 7,  row: 4, type: "transition" },
	{ z: 26, sym: "Fe", name: "Iron",       mass: 55.845,  group: 8,  period: 4, col: 8,  row: 4, type: "transition" },
	{ z: 27, sym: "Co", name: "Cobalt",     mass: 58.933,  group: 9,  period: 4, col: 9,  row: 4, type: "transition" },
	{ z: 28, sym: "Ni", name: "Nickel",     mass: 58.693,  group: 10, period: 4, col: 10, row: 4, type: "transition" },
	{ z: 29, sym: "Cu", name: "Copper",     mass: 63.546,  group: 11, period: 4, col: 11, row: 4, type: "transition" },
	{ z: 30, sym: "Zn", name: "Zinc",       mass: 65.38,   group: 12, period: 4, col: 12, row: 4, type: "transition" },
	{ z: 31, sym: "Ga", name: "Gallium",    mass: 69.723,  group: 13, period: 4, col: 13, row: 4, type: "post"       },
	{ z: 32, sym: "Ge", name: "Germanium",  mass: 72.630,  group: 14, period: 4, col: 14, row: 4, type: "metalloid"  },
	{ z: 33, sym: "As", name: "Arsenic",    mass: 74.922,  group: 15, period: 4, col: 15, row: 4, type: "metalloid"  },
	{ z: 34, sym: "Se", name: "Selenium",   mass: 78.971,  group: 16, period: 4, col: 16, row: 4, type: "nonmetal"   },
	{ z: 35, sym: "Br", name: "Bromine",    mass: 79.904,  group: 17, period: 4, col: 17, row: 4, type: "halogen"    },
	{ z: 36, sym: "Kr", name: "Krypton",    mass: 83.798,  group: 18, period: 4, col: 18, row: 4, type: "noble"      },
];

// Map col,row -> element for fast lookup
const GRID = {};
ELEMENTS.forEach((el) => { GRID[`${el.col},${el.row}`] = el; });

const TYPE_LABELS = {
	alkali:     "Alkali Metal",
	alkaline:   "Alkaline Earth Metal",
	transition: "Transition Metal",
	post:       "Post-transition Metal",
	metalloid:  "Metalloid",
	nonmetal:   "Nonmetal",
	halogen:    "Halogen",
	noble:      "Noble Gas",
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function PeriodicApp({ windowId, props }) {
	const [selected, setSelected] = useState(null);

	const ROWS = 4;
	const COLS = 18;

	return (
		<div className="os-math-periodic">
			{/* Detail panel */}
			<div className="os-math-periodic-detail">
				{selected ? (
					<>
						<div className="os-math-periodic-detail-sym">{selected.sym}</div>
						<div className="os-math-periodic-detail-info">
							<div className="os-math-periodic-detail-name">{selected.name}</div>
							<div className="os-math-periodic-detail-row">
								Atomic number: {selected.z}
							</div>
							<div className="os-math-periodic-detail-row">
								Atomic mass: {selected.mass} u
							</div>
							<div className="os-math-periodic-detail-row">
								Group: {selected.group} · Period: {selected.period}
							</div>
							<div className="os-math-periodic-detail-row">
								{TYPE_LABELS[selected.type] || selected.type}
							</div>
						</div>
					</>
				) : (
					<div className="os-math-label" style={{ padding: "0 8px" }}>
						Click an element to see its details
					</div>
				)}
			</div>

			{/* Grid */}
			<div className="os-math-periodic-grid">
				{Array.from({ length: ROWS }, (_, rowIdx) =>
					Array.from({ length: COLS }, (_, colIdx) => {
						const row = rowIdx + 1;
						const col = colIdx + 1;
						const el = GRID[`${col},${row}`];
						if (!el) {
							return (
								<div
									key={`${col}-${row}`}
									className="os-math-element os-math-element-placeholder"
									style={{ gridColumn: col, gridRow: row }}
								/>
							);
						}
						return (
							<div
								key={el.z}
								className={`os-math-element os-math-group-${el.type}${selected && selected.z === el.z ? " os-math-selected" : ""}`}
								style={{ gridColumn: col, gridRow: row }}
								onClick={() => setSelected(el)}
								title={`${el.name} (${el.sym})`}
								role="button"
								tabIndex={0}
								onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setSelected(el); }}
								aria-label={`${el.name}, atomic number ${el.z}`}
							>
								<span className="os-math-element-num">{el.z}</span>
								<span className="os-math-element-sym">{el.sym}</span>
								<span className="os-math-element-name-short">{el.name}</span>
							</div>
						);
					})
				)}
			</div>

			{/* Legend */}
			<div className="os-math-row" style={{ gap: 6, flexWrap: "wrap", paddingTop: 4, flexShrink: 0 }}>
				{Object.entries(TYPE_LABELS).map(([type, label]) => (
					<span
						key={type}
						style={{
							fontSize: 10,
							padding: "2px 7px",
							borderRadius: 10,
							border: "1px solid var(--os-border)",
						}}
						className={`os-math-group-${type}`}
					>
						{label}
					</span>
				))}
			</div>
		</div>
	);
}
