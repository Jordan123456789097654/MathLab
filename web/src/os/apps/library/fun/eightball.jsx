import { useState, useRef } from "react";
import "../library-fun.css";

const ANSWERS = [
	"It is certain.",
	"It is decidedly so.",
	"Without a doubt.",
	"Yes, definitely.",
	"You may rely on it.",
	"As I see it, yes.",
	"Most likely.",
	"Outlook good.",
	"Yes.",
	"Signs point to yes.",
	"Reply hazy, try again.",
	"Ask again later.",
	"Better not tell you now.",
	"Cannot predict now.",
	"Concentrate and ask again.",
	"Don't count on it.",
	"My reply is no.",
	"My sources say no.",
	"Outlook not so good.",
	"Very doubtful.",
];

function getAnswer(question) {
	// Deterministic-ish per question
	let hash = 0;
	for (let i = 0; i < question.length; i++) {
		hash = (hash * 31 + question.charCodeAt(i)) >>> 0;
	}
	return ANSWERS[hash % ANSWERS.length];
}

export default function EightBallApp({ windowId, props }) {
	const [question, setQuestion] = useState("");
	const [answer, setAnswer] = useState(null);
	const [shaking, setShaking] = useState(false);
	const timerRef = useRef(null);
	const prefersReduced = useRef(
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);

	const ask = () => {
		const q = question.trim();
		if (!q) return;
		setAnswer(null);
		if (prefersReduced.current) {
			setAnswer(getAnswer(q + Date.now()));
		} else {
			setShaking(true);
			clearTimeout(timerRef.current);
			timerRef.current = setTimeout(() => {
				setShaking(false);
				setAnswer(getAnswer(q + Date.now()));
			}, 700);
		}
	};

	const tone = answer
		? ANSWERS.indexOf(answer) < 10
			? "positive"
			: ANSWERS.indexOf(answer) < 15
				? "neutral"
				: "negative"
		: null;

	return (
		<div className="os-fun-eightball">
			<div className={`os-fun-eightball-ball${shaking ? " os-fun-eightball-shake" : ""}`}>
				<div className="os-fun-eightball-outer">
					<div className="os-fun-eightball-inner">
						{answer ? (
							<span className={`os-fun-eightball-answer os-fun-eightball-${tone}`}>
								{answer}
							</span>
						) : (
							<span className="os-fun-eightball-eight">8</span>
						)}
					</div>
				</div>
			</div>
			<div className="os-fun-eightball-controls">
				<input
					className="os-fun-eightball-input"
					type="text"
					placeholder="Ask a yes/no question…"
					value={question}
					onChange={e => setQuestion(e.target.value)}
					onKeyDown={e => { if (e.key === "Enter") ask(); }}
					maxLength={200}
				/>
				<button
					className="os-fun-btn os-fun-btn-primary"
					onClick={ask}
					disabled={shaking || !question.trim()}
				>
					Ask
				</button>
			</div>
		</div>
	);
}
