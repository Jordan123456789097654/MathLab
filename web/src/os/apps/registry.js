// The only list of MathLabOS apps. See web/src/os/CONTRACT.md.
import React from "react";
import AppRunner from "./AppRunner.jsx";
import AdminOsApp from "./AdminOsApp.jsx";
import AdminTerminalApp from "./AdminTerminalApp.jsx";
import BrowserApp from "./BrowserApp.jsx";
import BibleApp from "./BibleApp.jsx";
import CalculatorApp from "./CalculatorApp.jsx";
import CameraApp from "./CameraApp.jsx";
import ChatApp from "../../chat2/ChatV2App.jsx";
import ClockApp from "./ClockApp.jsx";
import DevDocsApp from "./DevDocsApp.jsx";
import FilesApp from "./FilesApp.jsx";
import ForumApp from "./ForumApp.jsx";
import PhotosApp from "./PhotosApp.jsx";
import ReaderApp from "./ReaderApp.jsx";
import ScreenshotApp from "./ScreenshotApp.jsx";
import NotesApp from "./NotesApp.jsx";
import SettingsApp from "./SettingsApp.jsx";
import ShopApp from "./ShopApp.jsx";
import ShopAdminApp from "./ShopAdminApp.jsx";
import StoreApp from "./StoreApp.jsx";
import ArcadeApp from "./ArcadeApp.jsx";
import ModeratorApp from "./ModeratorApp.jsx";
import TaskManagerApp from "./TaskManagerApp.jsx";
import TerminalApp from "./TerminalApp.jsx";
import VsStudioApp from "./VsStudioApp.jsx";
import SnakeGame from "./library/games/snake.jsx";
import Game2048 from "./library/games/2048.jsx";
import Minesweeper from "./library/games/minesweeper.jsx";
import TicTacToe from "./library/games/tictactoe.jsx";
import MemoryGame from "./library/games/memory.jsx";
import TypingGame from "./library/games/typing.jsx";
import FlappyGame from "./library/games/flappy.jsx";
import BreakoutGame from "./library/games/breakout.jsx";
import ReactionGame from "./library/games/reaction.jsx";
import AsteroidsGame from "./library/games/asteroids.jsx";
import AimGame from "./library/games/aim.jsx";
import WhackGame from "./library/games/whack.jsx";
import SimonGame from "./library/games/simon.jsx";
import CalendarApp from "./library/productivity/calendar.jsx";
import TodoApp from "./library/productivity/todo.jsx";
import StickiesApp from "./library/productivity/stickies.jsx";
import PomodoroApp from "./library/productivity/pomodoro.jsx";
import PaintApp from "./library/productivity/paint.jsx";
import FlashcardsApp from "./library/productivity/flashcards.jsx";
import PianoApp from "./library/fun/piano.jsx";
import DrumsApp from "./library/fun/drums.jsx";
import SynthApp from "./library/fun/synth.jsx";
import DiceApp from "./library/fun/dice.jsx";
import EightBallApp from "./library/fun/eightball.jsx";
import PuzzleApp from "./library/fun/puzzle.jsx";
import GraphingApp from "./library/math/graphing.jsx";
import TimesTableApp from "./library/math/times.jsx";
import FractionsApp from "./library/math/fractions.jsx";
import MentalApp from "./library/math/mental.jsx";
import EquationsApp from "./library/math/equations.jsx";
import PeriodicApp from "./library/math/periodic.jsx";
import AppBuilderApp from "./AppBuilderApp.jsx";
import MusicPlayerApp from "./MusicPlayerApp.jsx";
import "./library/library-polish.css";
import "./comingSoon.css";

function GamesBrowserApp({ windowId, props }) {
	return React.createElement(BrowserApp, {
		windowId,
		props: { ...(props || {}), url: props?.url || "mathlab://games" },
	});
}

export const APPS = [
	{ id: "browser", title: "Browser", icon: "globe", component: BrowserApp, pinned: true, launcher: true },
	{ id: "games", title: "Games", icon: "gamepad", component: GamesBrowserApp, pinned: true, launcher: true },
	{ id: "bible", title: "Bible", icon: "book", component: BibleApp, pinned: false, launcher: true },
	{ id: "appbuilder", title: "App Builder", icon: "code", component: AppBuilderApp, pinned: false, launcher: true },
	{ id: "files", title: "Files", icon: "folder", component: FilesApp, pinned: true, launcher: true },
	{ id: "camera", title: "Camera", icon: "camera", component: CameraApp, pinned: false, launcher: true },
	{ id: "chat", title: "Chat", icon: "chat", component: ChatApp, pinned: true, launcher: true },
	{ id: "notes", title: "Notes", icon: "notes", component: NotesApp, pinned: false, launcher: true },
	{ id: "calculator", title: "Calculator", icon: "calc", component: CalculatorApp, pinned: false, launcher: true },
	{ id: "clock", title: "Clock", icon: "clock", component: ClockApp, pinned: false, launcher: true },
	{ id: "settings", title: "Settings", icon: "settings", component: SettingsApp, pinned: true, launcher: true },
	{ id: "taskmanager", title: "Task Manager", icon: "activity", component: TaskManagerApp, pinned: false, launcher: true },
	{ id: "terminal", title: "Terminal", icon: "terminal", component: TerminalApp, pinned: false, launcher: true },
	{ id: "vsstudio", title: "VS Studio", icon: "code", component: VsStudioApp, pinned: false, launcher: true },
	{ id: "store", title: "Store", icon: "store", component: StoreApp, pinned: false, launcher: true },
	{ id: "shop", title: "Shop", icon: "shop", component: ShopApp, pinned: true, launcher: true },
	{ id: "shopAdmin", title: "Shop Admin", icon: "shopAdmin", component: ShopAdminApp, pinned: false, launcher: true, adminOnly: true },
	{ id: "arcade", title: "Arcade & Leaderboards", icon: "sparkle", component: ArcadeApp, pinned: false, launcher: true },
	{ id: "devdocs", title: "Developer Docs", icon: "book", component: DevDocsApp, pinned: false, launcher: true },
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
	{ id: "musicplayer", title: "Music Player", icon: "music", component: MusicPlayerApp, pinned: false, launcher: true, betaOnly: true, defaultSize: { w: 420, h: 620 } },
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


const SIDELOAD_KEY = "mathlabos-sideload-v1";
const SHELL_KEY = "mathlabos-shell-v1";

function developerModeOn() {
	try {
		return JSON.parse(localStorage.getItem(SHELL_KEY) || "{}").developerMode === true;
	} catch {
		return false;
	}
}

/**
 * Sideloaded apps (from developer mode) appear in the launcher only while developer mode is on.
 * Their ids start with "sideload:" so they never collide with store or built-in ids.
 */
export function sideloadedAppDescriptors() {
	if (safeMode) return [];
	const devMode = developerModeOn();
	try {
		const map = JSON.parse(localStorage.getItem(SIDELOAD_KEY) || "{}");
		// HTML apps made in the App Builder always show; sideloaded JS apps need developer mode.
		return Object.values(map)
			.filter((record) => devMode || record.kind === "html" || record.kind === "project")
			.map((record) => ({
				id: "sideload:" + record.id,
				title: record.name || record.id,
				icon: record.kind === "html" || record.kind === "project" ? "code" : "code",
				component: _getRunnerComponent("sideload:" + record.id),
				pinned: false,
				launcher: true,
			}));
	} catch {
		return [];
	}
}

// Apps the current viewer may see and open. Safe mode leaves out the store
// and all installed third-party apps.
export function visibleApps() {
	const builtin = APPS.filter((a) => (!a.adminOnly || viewerIsAdmin) && (!a.modOnly || viewerIsAdmin || viewerIsModerator) && (!a.betaOnly || betaUnlocked) && !(safeMode && a.id === "store"));
	return [...builtin, ...installedAppDescriptors(), ...sideloadedAppDescriptors()];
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
	// Sideloaded apps (developer mode)
	if (id.startsWith("sideload:")) {
		const found = sideloadedAppDescriptors().find((d) => d.id === id);
		return found ?? null;
	}
	return null;
}
