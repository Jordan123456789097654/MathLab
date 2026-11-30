import { useState } from "react";
import "../library-productivity.css";

const STORAGE_KEY = "mathlabos-flashcards-v1";

function load() {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		const parsed = raw ? JSON.parse(raw) : [];
		return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
	} catch { return null; }
}

function save(data) {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function uid() {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

const DEFAULT_DECKS = [
	{
		id: "default",
		name: "My Deck",
		cards: [],
	},
];

export default function FlashcardsApp({ windowId, props }) {
	const [decks, setDecks] = useState(() => load() ?? DEFAULT_DECKS);
	const [deckIdx, setDeckIdx] = useState(0);
	const [view, setView] = useState("list");
	const [cardIdx, setCardIdx] = useState(0);
	const [flipped, setFlipped] = useState(false);
	const [newFront, setNewFront] = useState("");
	const [newBack, setNewBack] = useState("");
	const [newDeckName, setNewDeckName] = useState("");
	const [addingDeck, setAddingDeck] = useState(false);

	const persist = (next) => { setDecks(next); save(next); };

	const deck = decks[deckIdx] ?? decks[0];
	const cards = deck?.cards ?? [];
	const knownCount = cards.filter(c => c.known).length;

	const addCard = () => {
		if (!newFront.trim() || !newBack.trim()) return;
		const card = { id: uid(), front: newFront.trim(), back: newBack.trim(), known: false };
		const updated = decks.map((d, i) => i === deckIdx ? { ...d, cards: [...d.cards, card] } : d);
		persist(updated);
		setNewFront("");
		setNewBack("");
	};

	const deleteCard = (cardId) => {
		const updated = decks.map((d, i) =>
			i === deckIdx ? { ...d, cards: d.cards.filter(c => c.id !== cardId) } : d
		);
		persist(updated);
	};

	const addDeck = () => {
		if (!newDeckName.trim()) return;
		const nd = { id: uid(), name: newDeckName.trim(), cards: [] };
		const next = [...decks, nd];
		persist(next);
		setDeckIdx(next.length - 1);
		setNewDeckName("");
		setAddingDeck(false);
		setView("list");
	};

	const deleteDeck = (i) => {
		if (decks.length <= 1) return;
		const next = decks.filter((_, idx) => idx !== i);
		persist(next);
		const newIdx = i <= deckIdx ? Math.max(0, deckIdx - 1) : deckIdx;
		setDeckIdx(Math.min(newIdx, next.length - 1));
		setView("list");
	};

	const startStudy = () => {
		if (cards.length === 0) return;
		setCardIdx(0);
		setFlipped(false);
		setView("study");
	};

	const markKnown = (known) => {
		const updated = decks.map((d, i) =>
			i === deckIdx
				? { ...d, cards: d.cards.map((c, ci) => ci === cardIdx ? { ...c, known } : c) }
				: d
		);
		persist(updated);
		if (cardIdx < cards.length - 1) {
			setCardIdx(c => c + 1);
			setFlipped(false);
		} else {
			setView("done");
		}
	};

	const resetKnown = () => {
		const updated = decks.map((d, i) =>
			i === deckIdx ? { ...d, cards: d.cards.map(c => ({ ...c, known: false })) } : d
		);
		persist(updated);
	};

	const card = cards[cardIdx];

	return (
		<div className="os-prod-flash">
			{/* Deck selector */}
			<div className="os-prod-flash-deck-row">
				<div className="os-prod-flash-deck-list">
					{decks.map((d, i) => (
						<button
							key={d.id}
							className={"os-prod-filter-btn" + (i === deckIdx ? " os-prod-active" : "")}
							onClick={() => { setDeckIdx(i); setView("list"); }}
						>
							{d.name}
						</button>
					))}
					{addingDeck ? (
						<>
							<input
								className="os-prod-input"
								placeholder="Deck name"
								value={newDeckName}
								maxLength={60}
								autoFocus
								style={{ width: "120px" }}
								onChange={e => setNewDeckName(e.target.value)}
								onKeyDown={e => {
									if (e.key === "Enter") addDeck();
									if (e.key === "Escape") setAddingDeck(false);
								}}
							/>
							<button className="os-prod-btn os-prod-btn-primary" onClick={addDeck}>OK</button>
							<button className="os-prod-btn" onClick={() => setAddingDeck(false)}>Cancel</button>
						</>
					) : (
						<button className="os-prod-btn" onClick={() => setAddingDeck(true)}>+ Deck</button>
					)}
				</div>
				{decks.length > 1 && (
					<button
						className="os-prod-btn-icon os-prod-btn-danger"
						onClick={() => deleteDeck(deckIdx)}
						aria-label={"Delete deck " + deck.name}
					>
						&#10005;
					</button>
				)}
			</div>

			{/* List view */}
			{view === "list" && (
				<div className="os-prod-flash-list-view">
					<div className="os-prod-flash-stats">
						<strong>{cards.length}</strong> cards &middot; <strong>{knownCount}</strong> known
						{knownCount > 0 && (
							<button
								className="os-prod-btn os-prod-btn-sm"
								onClick={resetKnown}
								style={{ marginLeft: 8 }}
							>
								Reset
							</button>
						)}
					</div>
					<div className="os-prod-row" style={{ gap: 8 }}>
						<button
							className="os-prod-btn os-prod-btn-primary"
							onClick={startStudy}
							disabled={cards.length === 0}
						>
							Study
						</button>
						<button className="os-prod-btn" onClick={() => setView("add")}>+ Add card</button>
					</div>
					<ul className="os-prod-flash-card-list" role="list">
						{cards.length === 0 && (
							<li className="os-prod-muted" style={{ padding: "8px 0" }}>No cards yet — add some above</li>
						)}
						{cards.map((c) => (
							<li
								key={c.id}
								className={"os-prod-flash-card-item" + (c.known ? " os-prod-known" : "")}
							>
								<div className="os-prod-flash-card-text">
									<span className="os-prod-flash-front">{c.front}</span>
									<span className="os-prod-muted"> / </span>
									<span className="os-prod-flash-back">{c.back}</span>
								</div>
								<button
									className="os-prod-btn-icon os-prod-btn-danger"
									onClick={() => deleteCard(c.id)}
									aria-label={"Delete card: " + c.front}
								>
									&#10005;
								</button>
							</li>
						))}
					</ul>
				</div>
			)}

			{/* Add card view */}
			{view === "add" && (
				<div className="os-prod-flash-add-view">
					<input
						className="os-prod-input"
						placeholder="Front (question)"
						value={newFront}
						maxLength={300}
						autoFocus
						onChange={e => setNewFront(e.target.value)}
					/>
					<input
						className="os-prod-input"
						placeholder="Back (answer)"
						value={newBack}
						maxLength={300}
						onChange={e => setNewBack(e.target.value)}
						onKeyDown={e => { if (e.key === "Enter") addCard(); }}
					/>
					<div className="os-prod-row" style={{ gap: 8 }}>
						<button
							className="os-prod-btn os-prod-btn-primary"
							onClick={addCard}
							disabled={!newFront.trim() || !newBack.trim()}
						>
							Add Card
						</button>
						<button className="os-prod-btn" onClick={() => setView("list")}>Back</button>
					</div>
				</div>
			)}

			{/* Study view */}
			{view === "study" && card && (
				<div className="os-prod-flash-study">
					<div className="os-prod-flash-progress">{cardIdx + 1} / {cards.length}</div>
					<div
						className={"os-prod-flash-flipcard" + (flipped ? " os-prod-flipped" : "")}
						onClick={() => setFlipped(f => !f)}
						role="button"
						aria-pressed={flipped}
						aria-label={flipped ? "Showing answer — click to flip back" : "Showing question — click to flip"}
						tabIndex={0}
						onKeyDown={e => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								setFlipped(f => !f);
							}
						}}
					>
						<div className="os-prod-flash-flipcard-inner">
							<div className="os-prod-flash-face os-prod-flash-face-front">{card.front}</div>
							<div className="os-prod-flash-face os-prod-flash-face-back">{card.back}</div>
						</div>
					</div>
					{!flipped && (
						<p className="os-prod-muted" style={{ margin: 0, textAlign: "center" }}>Click to reveal answer</p>
					)}
					{flipped && (
						<div className="os-prod-row os-prod-flash-actions">
							<button
								className="os-prod-btn os-prod-btn-danger"
								onClick={() => { setFlipped(false); markKnown(false); }}
							>
								Review again
							</button>
							<button
								className="os-prod-btn os-prod-btn-primary"
								onClick={() => { setFlipped(false); markKnown(true); }}
							>
								Got it!
							</button>
						</div>
					)}
					<button
						className="os-prod-btn"
						onClick={() => { setView("list"); setFlipped(false); }}
						style={{ marginTop: 4 }}
					>
						Back to list
					</button>
				</div>
			)}

			{/* Done view */}
			{view === "done" && (
				<div className="os-prod-flash-study">
					<div style={{ textAlign: "center", padding: "20px 0" }}>
						<div style={{ fontSize: "2.5rem", marginBottom: 8 }}>&#127881;</div>
						<div style={{ fontWeight: 600, marginBottom: 4 }}>Deck complete!</div>
						<div className="os-prod-muted">
							{knownCount} / {cards.length} known
						</div>
					</div>
					<div className="os-prod-row" style={{ gap: 8 }}>
						<button
							className="os-prod-btn os-prod-btn-primary"
							onClick={() => { setCardIdx(0); setFlipped(false); setView("study"); }}
						>
							Study again
						</button>
						<button className="os-prod-btn" onClick={() => setView("list")}>Back to list</button>
					</div>
				</div>
			)}
		</div>
	);
}
