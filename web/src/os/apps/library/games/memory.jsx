import { useState, useCallback, useEffect } from "react";
import "../../library-games.css";

const LS_KEY = "mathlabos-game-memory-v1";

function loadBest() {
	try { return parseInt(localStorage.getItem(LS_KEY)) || 0; } catch { return 0; }
}
function saveBest(n) {
	try { localStorage.setItem(LS_KEY, String(n)); } catch {}
}

const EMOJIS = ["🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼",
                "🐨","🐯","🦁","🐸","🐵","🐧","🦅","🦋"];

function shuffle(arr) {
	const a = [...arr];
	for (let i=a.length-1;i>0;i--) {
		const j = Math.floor(Math.random()*(i+1));
		[a[i],a[j]]=[a[j],a[i]];
	}
	return a;
}

function initCards() {
	return shuffle([...EMOJIS, ...EMOJIS]).map((emoji, id) => ({
		id, emoji, flipped: false, matched: false,
	}));
}

export default function MemoryGame({ windowId, props }) {
	const [cards,   setCards]   = useState(initCards);
	const [flipped, setFlipped] = useState([]); // indices of currently flipped (unmatched)
	const [moves,   setMoves]   = useState(0);
	const [locked,  setLocked]  = useState(false);
	const [won,     setWon]     = useState(false);
	const [best,    setBest]    = useState(loadBest);

	const restart = useCallback(() => {
		setCards(initCards());
		setFlipped([]);
		setMoves(0);
		setLocked(false);
		setWon(false);
	}, []);

	const handleFlip = useCallback((idx) => {
		if (locked) return;
		setCards(prev => {
			const c = prev[idx];
			if (c.flipped || c.matched) return prev;
			if (flipped.length === 1) {
				// Second flip
				const firstIdx = flipped[0];
				const next = prev.map((card, i) =>
					i === idx ? { ...card, flipped: true } : card
				);
				const first = next[firstIdx];
				const second = next[idx];
				const newMoves = moves + 1;
				setMoves(newMoves);
				if (first.emoji === second.emoji) {
					// Match!
					const matched = next.map((card, i) =>
						i === firstIdx || i === idx ? { ...card, matched: true, flipped: true } : card
					);
					setFlipped([]);
					const allMatched = matched.every(c2 => c2.matched);
					if (allMatched) {
						setWon(true);
						setBest(b => {
							const nb = b === 0 ? newMoves : Math.min(b, newMoves);
							saveBest(nb);
							return nb;
						});
						const score = Math.max(10, 1000 - newMoves * 20);
						fetch("/api/games/score", {
							method: "POST",
							credentials: "same-origin",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ game: "memory", score }),
						}).catch(() => {});
					}
					return matched;
				} else {
					// No match — flip back after delay
					setLocked(true);
					setFlipped([]);
					setTimeout(() => {
						setCards(cur => cur.map((card, i) =>
							i === firstIdx || i === idx
								? { ...card, flipped: false }
								: card
						));
						setLocked(false);
					}, 900);
					return next;
				}
			} else {
				// First flip
				setFlipped([idx]);
				return prev.map((card, i) =>
					i === idx ? { ...card, flipped: true } : card
				);
			}
		});
	}, [locked, flipped, moves]);

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">Moves: <strong>{moves}</strong></div>
				<div className="os-game-title">Memory</div>
				<div className="os-game-stat">Best: <strong>{best || "—"}</strong></div>
			</div>
			<div style={{ display:"flex", justifyContent:"center", padding:"4px 0 8px" }}>
				<button className="os-game-btn-sm" onClick={restart}>New Game</button>
			</div>

			<div className="os-game-memory-grid">
				{cards.map((card, idx) => (
					<button
						key={card.id}
						className={`os-game-memory-card${card.flipped || card.matched ? " os-game-memory-face" : ""}${card.matched ? " os-game-memory-matched" : ""}`}
						onClick={() => handleFlip(idx)}
						aria-label={card.flipped || card.matched ? card.emoji : "Hidden card"}
					>
						{card.flipped || card.matched ? card.emoji : "?"}
					</button>
				))}
			</div>

			{won && (
				<div className="os-game-overlay">
					<div className="os-game-overlay-title">You Win! 🎉</div>
					<div className="os-game-overlay-hint">{moves} moves{best === moves ? " — New best!" : ""}</div>
					<button className="os-game-btn" onClick={restart}>Play Again</button>
				</div>
			)}
		</div>
	);
}
