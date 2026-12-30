// The only list of MathLabOS apps. See web/src/os/CONTRACT.md.
import React from "react";
import "./library/library-polish.css";
import "./comingSoon.css";

// Load app code when its window opens.
const AppRunner = React.lazy(() => import("./AppRunner.jsx"));
const AdminOsApp = React.lazy(() => import("./AdminOsApp.jsx"));
const AdminTerminalApp = React.lazy(() => import("./AdminTerminalApp.jsx"));
const AiApp = React.lazy(() => import("./AiApp.jsx"));
const BrowserApp = React.lazy(() => import("./BrowserApp.jsx"));
const BibleApp = React.lazy(() => import("./BibleApp.jsx"));
const CalculatorApp = React.lazy(() => import("./CalculatorApp.jsx"));
const CameraApp = React.lazy(() => import("./CameraApp.jsx"));
const ChatApp = React.lazy(() => import("../../chat2/ChatV2App.jsx"));
const ClockApp = React.lazy(() => import("./ClockApp.jsx"));
const FilesApp = React.lazy(() => import("./FilesApp.jsx"));
const ForumApp = React.lazy(() => import("./ForumApp.jsx"));
const PhotosApp = React.lazy(() => import("./PhotosApp.jsx"));
const ReaderApp = React.lazy(() => import("./ReaderApp.jsx"));
const ScreenshotApp = React.lazy(() => import("./ScreenshotApp.jsx"));
const NotesApp = React.lazy(() => import("./NotesApp.jsx"));
const SettingsApp = React.lazy(() => import("./SettingsApp.jsx"));
const ShopApp = React.lazy(() => import("./ShopApp.jsx"));
const ShopAdminApp = React.lazy(() => import("./ShopAdminApp.jsx"));
const ThemesApp = React.lazy(() => import("./ThemesApp.jsx"));
const ArcadeApp = React.lazy(() => import("./ArcadeApp.jsx"));
const MultiplayerApp = React.lazy(() => import("./MultiplayerApp.jsx"));
const ModeratorApp = React.lazy(() => import("./ModeratorApp.jsx"));
const TaskManagerApp = React.lazy(() => import("./TaskManagerApp.jsx"));
const TerminalApp = React.lazy(() => import("./TerminalApp.jsx"));
const SnakeGame = React.lazy(() => import("./library/games/snake.jsx"));
const Game2048 = React.lazy(() => import("./library/games/2048.jsx"));
const Minesweeper = React.lazy(() => import("./library/games/minesweeper.jsx"));
const TicTacToe = React.lazy(() => import("./library/games/tictactoe.jsx"));
const MemoryGame = React.lazy(() => import("./library/games/memory.jsx"));
const TypingGame = React.lazy(() => import("./library/games/typing.jsx"));
const FlappyGame = React.lazy(() => import("./library/games/flappy.jsx"));
const BreakoutGame = React.lazy(() => import("./library/games/breakout.jsx"));
const ReactionGame = React.lazy(() => import("./library/games/reaction.jsx"));
const AsteroidsGame = React.lazy(() => import("./library/games/asteroids.jsx"));
const AimGame = React.lazy(() => import("./library/games/aim.jsx"));
const WhackGame = React.lazy(() => import("./library/games/whack.jsx"));
const SimonGame = React.lazy(() => import("./library/games/simon.jsx"));
const CalendarApp = React.lazy(() => import("./library/productivity/calendar.jsx"));
const TodoApp = React.lazy(() => import("./library/productivity/todo.jsx"));
const StickiesApp = React.lazy(() => import("./library/productivity/stickies.jsx"));
const PomodoroApp = React.lazy(() => import("./library/productivity/pomodoro.jsx"));
const PaintApp = React.lazy(() => import("./library/productivity/paint.jsx"));
const FlashcardsApp = React.lazy(() => import("./library/productivity/flashcards.jsx"));
const PianoApp = React.lazy(() => import("./library/fun/piano.jsx"));
const DrumsApp = React.lazy(() => import("./library/fun/drums.jsx"));
const SynthApp = React.lazy(() => import("./library/fun/synth.jsx"));
const DiceApp = React.lazy(() => import("./library/fun/dice.jsx"));
const EightBallApp = React.lazy(() => import("./library/fun/eightball.jsx"));
const PuzzleApp = React.lazy(() => import("./library/fun/puzzle.jsx"));
const GraphingApp = React.lazy(() => import("./library/math/graphing.jsx"));
const TimesTableApp = React.lazy(() => import("./library/math/times.jsx"));
const FractionsApp = React.lazy(() => import("./library/math/fractions.jsx"));
const MentalApp = React.lazy(() => import("./library/math/mental.jsx"));
const EquationsApp = React.lazy(() => import("./library/math/equations.jsx"));
const PeriodicApp = React.lazy(() => import("./library/math/periodic.jsx"));
const MusicPlayerApp = React.lazy(() => import("./MusicPlayerApp.jsx"));
const StaffChatApp = React.lazy(() => import("./StaffChatApp.jsx"));

function GamesBrowserApp({ windowId, props }) {
	return React.createElement(BrowserApp, {
		windowId,
		props: { ...(props || {}), url: props?.url || "mathlab://games" },
	});
}

export const APPS = [
	{ id: "browser", title: "Browser", icon: "globe", component: BrowserApp, pinned: true, launcher: true },
	{ id: "ai", title: "MathLab AI", icon: "ai", component: AiApp, pinned: true, launcher: true, defaultSize: { w: 960, h: 640 } },
	{ id: "games", title: "Games", icon: "gamepad", component: GamesBrowserApp, pinned: true, launcher: true },
	{ id: "bible", title: "Bible", icon: "book", component: BibleApp, pinned: false, launcher: true },
	{ id: "files", title: "Files", icon: "folder", component: FilesApp, pinned: true, launcher: true },
	{ id: "camera", title: "Camera", icon: "camera", component: CameraApp, pinned: false, launcher: true },
	{ id: "chat", title: "Chat", icon: "chat", component: ChatApp, pinned: true, launcher: true },
	{ id: "staffchat", title: "Staff Chat", icon: "chat", component: StaffChatApp, pinned: false, launcher: true, defaultSize: { w: 760, h: 520 } },
	{ id: "notes", title: "Notes", icon: "notes", component: NotesApp, pinned: false, launcher: true },
	{ id: "calculator", title: "Calculator", icon: "calc", component: CalculatorApp, pinned: false, launcher: true },
	{ id: "clock", title: "Clock", icon: "clock", component: ClockApp, pinned: false, launcher: true },
	{ id: "settings", title: "Settings", icon: "settings", component: SettingsApp, pinned: true, launcher: true },
	{ id: "taskmanager", title: "Task Manager", icon: "activity", component: TaskManagerApp, pinned: false, launcher: true },
	{ id: "terminal", title: "Terminal", icon: "terminal", component: TerminalApp, pinned: false, launcher: true },
	{ id: "themes", title: "Themes", icon: "wallpaper", component: ThemesApp, pinned: false, launcher: true },
	{ id: "shop", title: "Shop", icon: "shop", component: ShopApp, pinned: true, launcher: true },
	{ id: "shopAdmin", title: "Shop Admin", icon: "shopAdmin", component: ShopAdminApp, pinned: false, launcher: true, adminOnly: true },
	{ id: "arcade", title: "Arcade & Leaderboards", icon: "sparkle", component: ArcadeApp, pinned: false, launcher: true },
	{ id: "multiplayer", title: "Multiplayer", icon: "gamepad", component: MultiplayerApp, pinned: true, launcher: true, defaultSize: { w: 980, h: 660 } },
	{ id: "screenshot", title: "Screenshot", icon: "camera", component: ScreenshotApp, pinned: false, launcher: true },
	{ id: "photos", title: "Photos", icon: "wallpaper", component: PhotosApp, pinned: false, launcher: true },
	{ id: "reader", title: "Reader", icon: "book", component: ReaderApp, pinned: false, launcher: true },
	{ id: "forum", title: "Forum", icon: "people", component: ForumApp, pinned: false, launcher: true },
	{ id: "adminOs", title: "Admin", icon: "shield", component: AdminOsApp, pinned: false, launcher: true, adminOnly: true },
	{ id: "moderator", title: "Moderator", icon: "shield", component: ModeratorApp, pinned: false, launcher: true, modOnly: true },
	{ id: "adminTerminal", title: "Admin Terminal", icon: "terminal", component: AdminTerminalApp, pinned: false, launcher: true, adminOnly: true },
	{ id: "snake", title: "Snake", icon: "snake", component: SnakeGame, pinned: false, launcher: true },
	{ id: "game2048", title: "2048", icon: "game2048", component: Game2048, pinned: false, launcher: true },
	{ id: "minesweeper", title: "Minesweeper", icon: "minesweeper", component: Minesweeper, pinned: false, launcher: true },
	{ id: "tictactoe", title: "Tic-Tac-Toe", icon: "tictactoe", component: TicTacToe, pinned: false, launcher: true },
	{ id: "memory", title: "Memory", icon: "memory", component: MemoryGame, pinned: false, launcher: true },
	{ id: "typing", title: "Typing Test", icon: "typing", component: TypingGame, pinned: false, launcher: true },
	{ id: "flappy", title: "Flappy Bird", icon: "activity", component: FlappyGame, pinned: false, launcher: true },
	{ id: "breakout", title: "Brick Breaker", icon: "puzzle", component: BreakoutGame, pinned: false, launcher: true },
	{ id: "reaction", title: "Reaction Test", icon: "clock", component: ReactionGame, pinned: false, launcher: true },
	{ id: "asteroids", title: "Asteroids", icon: "sparkle", component: AsteroidsGame, pinned: false, launcher: true },
	{ id: "aim", title: "Aim Trainer", icon: "activity", component: AimGame, pinned: false, launcher: true },
	{ id: "whack", title: "Whack-a-Bug", icon: "puzzle", component: WhackGame, pinned: false, launcher: true },
	{ id: "simon", title: "Simon Says", icon: "memory", component: SimonGame, pinned: false, launcher: true },
	{ id: "calendar", title: "Calendar", icon: "calendar", component: CalendarApp, pinned: false, launcher: true },
	{ id: "todo", title: "To-Do", icon: "todo", component: TodoApp, pinned: false, launcher: true },
	{ id: "stickies", title: "Stickies", icon: "stickies", component: StickiesApp, pinned: false, launcher: true },
	{ id: "pomodoro", title: "Pomodoro", icon: "pomodoro", component: PomodoroApp, pinned: false, launcher: true },
	{ id: "paint", title: "Paint", icon: "paint", component: PaintApp, pinned: false, launcher: true },
	{ id: "flashcards", title: "Flashcards", icon: "flashcards", component: FlashcardsApp, pinned: false, launcher: true },
	{ id: "piano", title: "Piano", icon: "piano", component: PianoApp, pinned: false, launcher: true },
	{ id: "drums", title: "Drum Machine", icon: "drums", component: DrumsApp, pinned: false, launcher: true },
	{ id: "synth", title: "Synth", icon: "synth", component: SynthApp, pinned: false, launcher: true },
	{ id: "dice", title: "Dice Roller", icon: "dice", component: DiceApp, pinned: false, launcher: true },
	{ id: "eightball", title: "Magic 8-Ball", icon: "eightball", component: EightBallApp, pinned: false, launcher: true },
	{ id: "puzzle", title: "Sliding Puzzle", icon: "puzzle", component: PuzzleApp, pinned: false, launcher: true },
	{ id: "graphing", title: "Graphing Calculator", icon: "graphing", component: GraphingApp, pinned: false, launcher: true },
	{ id: "times", title: "Times Tables", icon: "times", component: TimesTableApp, pinned: false, launcher: true },
	{ id: "fractions", title: "Fractions", icon: "fractions", component: FractionsApp, pinned: false, launcher: true },
	{ id: "mental", title: "Mental Maths", icon: "mental", component: MentalApp, pinned: false, launcher: true },
	{ id: "equations", title: "Equations", icon: "equations", component: EquationsApp, pinned: false, launcher: true },
	{ id: "periodic", title: "Periodic Table", icon: "periodic", component: PeriodicApp, pinned: false, launcher: true },
	{ id: "musicplayer", title: "Music Player", icon: "music", component: MusicPlayerApp, pinned: false, launcher: true, defaultSize: { w: 420, h: 620 } },
];

// Viewer state set by OSRoot. The server enforces admin and safe-mode rules on every request;
// these client checks only decide what is shown and opened.
let viewerIsAdmin = false;
let viewerIsModerator = false;
let safeMode = false;
let betaUnlocked = false;

export function setViewerIsAdmin(value) {
	viewerIsAdmin = value === true;
}

export function setViewerIsModerator(value) {
	viewerIsModerator = value === true;
}

export function setSafeMode(value) {
	safeMode = value === true;
}

export function setBetaUnlocked(value) {
	betaUnlocked = value === true;
}

// ---------------------------------------------------------------------------
// Installed store-app support
// ---------------------------------------------------------------------------

const INSTALLED_KEY = "mathlabos-installed-v1";

// Cache one stable React component wrapper per store app id so React does not
// remount on every render. The wrapper closes over the appId and forwards all
// window props to AppRunner.
const _runnerCache = new Map();

function _getRunnerComponent(appId) {
	if (_runnerCache.has(appId)) return _runnerCache.get(appId);
	function AppRunnerInstance({ windowId, props }) {
		return React.createElement(AppRunner, { appId, windowId, props });
	}
	AppRunnerInstance.displayName = "AppRunner(" + appId + ")";
	_runnerCache.set(appId, AppRunnerInstance);
	return AppRunnerInstance;
}

/**
 * Returns descriptors for every app the current user has installed from the
 * Store. Each descriptor has id "store:<storeAppId>" so it cannot collide with
 * built-in app ids. Safe mode suppresses these (store apps may not load).
 */
export function installedAppDescriptors() {
	if (safeMode) return [];
	try {
		const raw = localStorage.getItem(INSTALLED_KEY);
		const map = raw ? JSON.parse(raw) : {};
		return Object.values(map).map((record) => ({
			id: "store:" + record.id,
			title: record.name || record.id,
			icon: "store",
			component: _getRunnerComponent(record.id),
			pinned: false,
			launcher: true,
		}));
	} catch {
		return [];
	}
}

// ---------------------------------------------------------------------------

// Apps the current viewer may see and open. Safe mode leaves out the store
// and all installed third-party apps.
export function visibleApps() {
	const builtin = APPS.filter((a) => (!a.adminOnly || viewerIsAdmin) && (!a.modOnly || viewerIsAdmin || viewerIsModerator) && (!a.betaOnly || betaUnlocked) && !(safeMode && a.id === "store"));
	return [...builtin, ...installedAppDescriptors()];
}

export function appById(id) {
	if (typeof id !== "string" || !id) return null;
	// Built-in apps
	const app = APPS.find((a) => a.id === id) ?? null;
	if (app) {
		if ((app.adminOnly && !viewerIsAdmin) || (app.modOnly && !viewerIsAdmin && !viewerIsModerator) || (app.betaOnly && !betaUnlocked) || (safeMode && app.id === "store")) return null;
		return app;
	}
	// Installed store apps (id prefix "store:")
	if (!safeMode && id.startsWith("store:")) {
		const storeId = id.slice(6);
		try {
			const raw = localStorage.getItem(INSTALLED_KEY);
			const map = raw ? JSON.parse(raw) : {};
			const record = map[storeId];
			if (!record) return null;
			return {
				id: "store:" + storeId,
				title: record.name || storeId,
				icon: "store",
				component: _getRunnerComponent(storeId),
				pinned: false,
				launcher: true,
			};
		} catch {
			return null;
		}
	}
	return null;
}
