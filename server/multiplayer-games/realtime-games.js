// server/multiplayer-games/realtime-games.js
// Real-time multiplayer game engines: Pong / Air Hockey and 2-Player Tron Lightcycles.

const PONG_WIDTH = 800;
const PONG_HEIGHT = 500;
const BALL_RADIUS = 9;
const DEFAULT_TARGET_SCORE = 7;
const PADDLE_SPEED = 420;
const AIRHOCKEY_PADDLE_RADIUS = 26;
const PONG_PADDLE_WIDTH = 14;
const PONG_PADDLE_HEIGHT = 96;
const AIRHOCKEY_GOAL_HALF_HEIGHT = 95;
const MAX_BALL_SPEED = 940;

function clamp(val, min, max) {
	return Math.max(min, Math.min(max, val));
}

function initialBallVelocity(serveTo = 1, baseSpeed = 360) {
	const angle = (Math.random() * 0.6 - 0.3); // [-0.3, 0.3] rad
	return {
		vx: Math.cos(angle) * baseSpeed * serveTo,
		vy: Math.sin(angle) * baseSpeed,
	};
}

/**
 * Create initial Pong or Air Hockey state.
 * @param {object} [opts]
 * @param {"pong"|"airhockey"} [opts.mode="pong"]
 * @param {number} [opts.targetScore=7]
 */
export function createPongState(opts = {}) {
	const mode = opts?.mode === "airhockey" ? "airhockey" : "pong";
	const targetScore = Number.isInteger(opts?.targetScore) && opts.targetScore > 0
		? Math.min(opts.targetScore, 21)
		: DEFAULT_TARGET_SCORE;

	const serveDir = Math.random() < 0.5 ? 1 : -1;
	const vel = initialBallVelocity(serveDir, mode === "airhockey" ? 390 : 360);

	return {
		mode,
		width: PONG_WIDTH,
		height: PONG_HEIGHT,
		targetScore,
		paddleWidth: mode === "airhockey" ? AIRHOCKEY_PADDLE_RADIUS * 2 : PONG_PADDLE_WIDTH,
		paddleHeight: mode === "airhockey" ? AIRHOCKEY_PADDLE_RADIUS * 2 : PONG_PADDLE_HEIGHT,
		paddleRadius: mode === "airhockey" ? AIRHOCKEY_PADDLE_RADIUS : 0,
		goalHalfHeight: mode === "airhockey" ? AIRHOCKEY_GOAL_HALF_HEIGHT : PONG_HEIGHT / 2,
		p1: {
			x: mode === "airhockey" ? 90 : 28,
			y: PONG_HEIGHT / 2,
			vx: 0,
			vy: 0,
		},
		p2: {
			x: mode === "airhockey" ? PONG_WIDTH - 90 : PONG_WIDTH - 28,
			y: PONG_HEIGHT / 2,
			vx: 0,
			vy: 0,
		},
		ball: {
			x: PONG_WIDTH / 2,
			y: PONG_HEIGHT / 2,
			vx: vel.vx,
			vy: vel.vy,
			r: BALL_RADIUS,
		},
		scores: { p1: 0, p2: 0 },
		servePause: 0.45,
		winner: null,
		finished: false,
	};
}

/**
 * Apply player input to Pong / Air Hockey paddle.
 * @param {object} state
 * @param {"p1"|"p2"} role
 * @param {object} input
 */
export function applyPongInput(state, role, input = {}) {
	if (!state || state.finished) return state;
	if (role !== "p1" && role !== "p2") return state;
	const paddle = state[role];
	if (!paddle || !input || typeof input !== "object") return state;

	let vy = 0;
	let vx = 0;

	if (typeof input.targetY === "number" && Number.isFinite(input.targetY)) {
		const diffY = input.targetY - paddle.y;
		vy = Math.abs(diffY) < 2 ? 0 : clamp(diffY * 12, -PADDLE_SPEED, PADDLE_SPEED);
	} else if (typeof input.vy === "number" && Number.isFinite(input.vy)) {
		vy = clamp(input.vy, -PADDLE_SPEED, PADDLE_SPEED);
	} else if (typeof input.dy === "number" && Number.isFinite(input.dy)) {
		vy = clamp(input.dy, -1, 1) * PADDLE_SPEED;
	} else {
		if (input.up) vy -= PADDLE_SPEED;
		if (input.down) vy += PADDLE_SPEED;
	}

	if (state.mode === "airhockey") {
		if (typeof input.targetX === "number" && Number.isFinite(input.targetX)) {
			const diffX = input.targetX - paddle.x;
			vx = Math.abs(diffX) < 2 ? 0 : clamp(diffX * 12, -PADDLE_SPEED, PADDLE_SPEED);
		} else if (typeof input.vx === "number" && Number.isFinite(input.vx)) {
			vx = clamp(input.vx, -PADDLE_SPEED, PADDLE_SPEED);
		} else if (typeof input.dx === "number" && Number.isFinite(input.dx)) {
			vx = clamp(input.dx, -1, 1) * PADDLE_SPEED;
		} else {
			if (input.left) vx -= PADDLE_SPEED;
			if (input.right) vx += PADDLE_SPEED;
		}
	}

	paddle.vy = vy;
	paddle.vx = state.mode === "airhockey" ? vx : 0;
	return state;
}

function clampPaddles(state) {
	if (state.mode === "airhockey") {
		const r = state.paddleRadius || AIRHOCKEY_PADDLE_RADIUS;
		const mid = state.width / 2;
		state.p1.x = clamp(state.p1.x, r + 6, mid - r - 4);
		state.p1.y = clamp(state.p1.y, r + 6, state.height - r - 6);
		state.p2.x = clamp(state.p2.x, mid + r + 4, state.width - r - 6);
		state.p2.y = clamp(state.p2.y, r + 6, state.height - r - 6);
	} else {
		const halfH = (state.paddleHeight || PONG_PADDLE_HEIGHT) / 2;
		state.p1.x = 28;
		state.p2.x = state.width - 28;
		state.p1.y = clamp(state.p1.y, halfH, state.height - halfH);
		state.p2.y = clamp(state.p2.y, halfH, state.height - halfH);
	}
}

function resetBall(state, serveTo) {
	const vel = initialBallVelocity(serveTo, state.mode === "airhockey" ? 390 : 360);
	state.ball.x = state.width / 2;
	state.ball.y = state.height / 2;
	state.ball.vx = vel.vx;
	state.ball.vy = vel.vy;
	state.servePause = 0.45;
}

function collidePongPaddle(state, paddle, isLeft) {
	const ball = state.ball;
	const halfW = (state.paddleWidth || PONG_PADDLE_WIDTH) / 2;
	const halfH = (state.paddleHeight || PONG_PADDLE_HEIGHT) / 2;

	const closestX = clamp(ball.x, paddle.x - halfW, paddle.x + halfW);
	const closestY = clamp(ball.y, paddle.y - halfH, paddle.y + halfH);
	const dx = ball.x - closestX;
	const dy = ball.y - closestY;

	if (dx * dx + dy * dy > ball.r * ball.r) return false;

	const rel = clamp((ball.y - paddle.y) / halfH, -1, 1);
	const maxAngle = Math.PI / 3; // 60 deg
	const speed = Math.min(MAX_BALL_SPEED, Math.hypot(ball.vx, ball.vy) * 1.05 + 10);
	const dir = isLeft ? 1 : -1;
	const angle = rel * maxAngle;

	ball.vx = Math.cos(angle) * speed * dir;
	ball.vy = Math.sin(angle) * speed + paddle.vy * 0.22;

	// Cap total speed after adding paddle spin
	const nextSpeed = Math.hypot(ball.vx, ball.vy);
	if (nextSpeed > MAX_BALL_SPEED) {
		const scale = MAX_BALL_SPEED / nextSpeed;
		ball.vx *= scale;
		ball.vy *= scale;
	}

	ball.x = isLeft ? paddle.x + halfW + ball.r + 0.5 : paddle.x - halfW - ball.r - 0.5;
	return true;
}

function collideAirHockeyPaddle(state, paddle) {
	const ball = state.ball;
	const pr = state.paddleRadius || AIRHOCKEY_PADDLE_RADIUS;
	const minDist = pr + ball.r;
	const dx = ball.x - paddle.x;
	const dy = ball.y - paddle.y;
	const dist = Math.hypot(dx, dy);

	if (dist >= minDist || dist === 0) return false;

	const nx = dx / dist;
	const ny = dy / dist;

	// Separate ball from mallet
	ball.x = paddle.x + nx * (minDist + 0.5);
	ball.y = paddle.y + ny * (minDist + 0.5);

	// Relative velocity along normal
	const rvx = ball.vx - paddle.vx;
	const rvy = ball.vy - paddle.vy;
	const velAlongNormal = rvx * nx + rvy * ny;

	if (velAlongNormal < 0) {
		const restitution = 1.04;
		ball.vx -= (1 + restitution) * velAlongNormal * nx;
		ball.vy -= (1 + restitution) * velAlongNormal * ny;
	}

	// Add slight mallet transfer & cap speed
	ball.vx += paddle.vx * 0.25;
	ball.vy += paddle.vy * 0.25;
	const speed = Math.hypot(ball.vx, ball.vy);
	if (speed > MAX_BALL_SPEED) {
		const scale = MAX_BALL_SPEED / speed;
		ball.vx *= scale;
		ball.vy *= scale;
	} else if (speed < 240) {
		const scale = 240 / (speed || 1);
		ball.vx *= scale;
		ball.vy *= scale;
	}
	return true;
}

/**
 * Advance Pong / Air Hockey physics by dtSec.
 * @param {object} state
 * @param {number} dtSec
 */
export function stepPong(state, dtSec) {
	if (!state || state.finished) return state;
	const dt = clamp(Number.isFinite(dtSec) ? dtSec : 1 / 30, 0, 0.1);
	if (dt <= 0) return state;

	// Move paddles even during serve pause
	state.p1.x += state.p1.vx * dt;
	state.p1.y += state.p1.vy * dt;
	state.p2.x += state.p2.vx * dt;
	state.p2.y += state.p2.vy * dt;
	clampPaddles(state);

	if (state.servePause > 0) {
		state.servePause = Math.max(0, state.servePause - dt);
		return state;
	}

	// Sub-step ball movement to prevent tunneling
	const subSteps = 2;
	const subDt = dt / subSteps;
	const ball = state.ball;

	for (let i = 0; i < subSteps; i++) {
		ball.x += ball.vx * subDt;
		ball.y += ball.vy * subDt;

		// Top & bottom wall bounce
		if (ball.y - ball.r <= 0) {
			ball.y = ball.r;
			ball.vy = Math.abs(ball.vy);
		} else if (ball.y + ball.r >= state.height) {
			ball.y = state.height - ball.r;
			ball.vy = -Math.abs(ball.vy);
		}

		// Paddle collisions
		if (state.mode === "airhockey") {
			collideAirHockeyPaddle(state, state.p1);
			collideAirHockeyPaddle(state, state.p2);
		} else {
			if (ball.vx < 0) collidePongPaddle(state, state.p1, true);
			else collidePongPaddle(state, state.p2, false);
		}

		// Left/right wall or goal check
		const inGoalMouth = Math.abs(ball.y - state.height / 2) <= state.goalHalfHeight;
		if (ball.x - ball.r <= 0) {
			if (state.mode === "airhockey" && !inGoalMouth) {
				ball.x = ball.r;
				ball.vx = Math.abs(ball.vx);
			} else if (ball.x < -ball.r) {
				state.scores.p2 += 1;
				if (state.scores.p2 >= state.targetScore) {
					state.winner = "p2";
					state.finished = true;
					return state;
				}
				resetBall(state, -1);
				return state;
			}
		} else if (ball.x + ball.r >= state.width) {
			if (state.mode === "airhockey" && !inGoalMouth) {
				ball.x = state.width - ball.r;
				ball.vx = -Math.abs(ball.vx);
			} else if (ball.x > state.width + ball.r) {
				state.scores.p1 += 1;
				if (state.scores.p1 >= state.targetScore) {
					state.winner = "p1";
					state.finished = true;
					return state;
				}
				resetBall(state, 1);
				return state;
			}
		}
	}

	return state;
}

// ===== 2-Player Snake / Tron Lightcycles =====

const TRON_WIDTH = 80;
const TRON_HEIGHT = 52;
const TRON_DIRS = {
	up: { dx: 0, dy: -1 },
	down: { dx: 0, dy: 1 },
	left: { dx: -1, dy: 0 },
	right: { dx: 1, dy: 0 },
};
const TRON_OPPOSITE = {
	up: "down",
	down: "up",
	left: "right",
	right: "left",
};

/**
 * Create initial 2-player Tron Lightcycles state on an 80x52 grid.
 * @param {object} [opts]
 */
export function createTronState(opts = {}) {
	const width = TRON_WIDTH;
	const height = TRON_HEIGHT;
	const grid = new Array(width * height).fill(0);

	const p1Start = { x: 12, y: Math.floor(height / 2) };
	const p2Start = { x: width - 13, y: Math.floor(height / 2) };

	grid[p1Start.y * width + p1Start.x] = 1;
	grid[p2Start.y * width + p2Start.x] = 2;

	return {
		width,
		height,
		grid,
		tick: 0,
		p1: {
			x: p1Start.x,
			y: p1Start.y,
			dir: "right",
			nextDir: "right",
			alive: true,
			trail: [[p1Start.x, p1Start.y]],
		},
		p2: {
			x: p2Start.x,
			y: p2Start.y,
			dir: "left",
			nextDir: "left",
			alive: true,
			trail: [[p2Start.x, p2Start.y]],
		},
		winner: null,
		finished: false,
		options: opts && typeof opts === "object" ? { ...opts } : {},
	};
}

/**
 * Queue direction change for Tron lightcycle, preventing instant 180-degree reversal.
 * @param {object} state
 * @param {"p1"|"p2"} role
 * @param {string|{dir:string}} dirInput
 */
export function applyTronInput(state, role, dirInput) {
	if (!state || state.finished) return state;
	if (role !== "p1" && role !== "p2") return state;
	const player = state[role];
	if (!player || !player.alive) return state;

	const dir = typeof dirInput === "string" ? dirInput : dirInput?.dir;
	if (!dir || !TRON_DIRS[dir]) return state;
	if (TRON_OPPOSITE[player.dir] === dir) return state;

	player.nextDir = dir;
	return state;
}

/**
 * Advance Tron simulation by 1 grid step, checking wall & trail collisions simultaneously.
 * @param {object} state
 */
export function stepTron(state) {
	if (!state || state.finished) return state;

	const { width, height, grid, p1, p2 } = state;
	p1.dir = TRON_DIRS[p1.nextDir] ? p1.nextDir : p1.dir;
	p2.dir = TRON_DIRS[p2.nextDir] ? p2.nextDir : p2.dir;

	const v1 = TRON_DIRS[p1.dir];
	const v2 = TRON_DIRS[p2.dir];
	const nx1 = p1.x + v1.dx;
	const ny1 = p1.y + v1.dy;
	const nx2 = p2.x + v2.dx;
	const ny2 = p2.y + v2.dy;

	const p1Out = nx1 < 0 || nx1 >= width || ny1 < 0 || ny1 >= height;
	const p2Out = nx2 < 0 || nx2 >= width || ny2 < 0 || ny2 >= height;

	const p1HitTrail = !p1Out && grid[ny1 * width + nx1] !== 0;
	const p2HitTrail = !p2Out && grid[ny2 * width + nx2] !== 0;
	const headOn = !p1Out && !p2Out && nx1 === nx2 && ny1 === ny2;

	const p1Dead = p1Out || p1HitTrail || headOn;
	const p2Dead = p2Out || p2HitTrail || headOn;

	if (p1Dead || p2Dead) {
		if (p1Dead) p1.alive = false;
		if (p2Dead) p2.alive = false;
		state.finished = true;
		if (p1Dead && p2Dead) state.winner = "draw";
		else if (p1Dead) state.winner = "p2";
		else state.winner = "p1";
		return state;
	}

	p1.x = nx1;
	p1.y = ny1;
	p2.x = nx2;
	p2.y = ny2;

	grid[ny1 * width + nx1] = 1;
	grid[ny2 * width + nx2] = 2;
	p1.trail.push([nx1, ny1]);
	p2.trail.push([nx2, ny2]);
	state.tick += 1;

	return state;
}
