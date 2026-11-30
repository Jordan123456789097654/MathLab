// The only list of MathLabOS apps. See web/src/os/CONTRACT.md.
import AdminOsApp from "./AdminOsApp.jsx";
import AdminTerminalApp from "./AdminTerminalApp.jsx";
import BrowserApp from "./BrowserApp.jsx";
import CalculatorApp from "./CalculatorApp.jsx";
import CameraApp from "./CameraApp.jsx";
import ChatApp from "./ChatApp.jsx";
import ClockApp from "./ClockApp.jsx";
import DevDocsApp from "./DevDocsApp.jsx";
import FilesApp from "./FilesApp.jsx";
import ForumApp from "./ForumApp.jsx";
import PhotosApp from "./PhotosApp.jsx";
import ScreenshotApp from "./ScreenshotApp.jsx";
import MessagesApp from "./MessagesApp.jsx";
import NotesApp from "./NotesApp.jsx";
import SettingsApp from "./SettingsApp.jsx";
import StoreApp from "./StoreApp.jsx";
import TaskManagerApp from "./TaskManagerApp.jsx";
import TerminalApp from "./TerminalApp.jsx";
import VsStudioApp from "./VsStudioApp.jsx";

export const APPS = [
	{ id: "browser", title: "Browser", icon: "globe", component: BrowserApp, pinned: true, launcher: true },
	{ id: "files", title: "Files", icon: "folder", component: FilesApp, pinned: true, launcher: true },
	{ id: "camera", title: "Camera", icon: "camera", component: CameraApp, pinned: false, launcher: true },
	{ id: "chat", title: "Chat", icon: "chat", component: ChatApp, pinned: true, launcher: true },
	{ id: "messages", title: "Messages", icon: "mail", component: MessagesApp, pinned: false, launcher: true },
	{ id: "notes", title: "Notes", icon: "notes", component: NotesApp, pinned: false, launcher: true },
	{ id: "calculator", title: "Calculator", icon: "calc", component: CalculatorApp, pinned: false, launcher: true },
	{ id: "clock", title: "Clock", icon: "clock", component: ClockApp, pinned: false, launcher: true },
	{ id: "settings", title: "Settings", icon: "settings", component: SettingsApp, pinned: true, launcher: true },
	{ id: "taskmanager", title: "Task Manager", icon: "activity", component: TaskManagerApp, pinned: false, launcher: true },
	{ id: "terminal", title: "Terminal", icon: "terminal", component: TerminalApp, pinned: false, launcher: true },
	{ id: "vsstudio", title: "VS Studio", icon: "code", component: VsStudioApp, pinned: false, launcher: true },
	{ id: "store", title: "Store", icon: "store", component: StoreApp, pinned: true, launcher: true },
	{ id: "devdocs", title: "Developer Docs", icon: "book", component: DevDocsApp, pinned: false, launcher: true },
	{ id: "screenshot", title: "Screenshot", icon: "camera", component: ScreenshotApp, pinned: false, launcher: true },
	{ id: "photos", title: "Photos", icon: "wallpaper", component: PhotosApp, pinned: false, launcher: true },
	{ id: "forum", title: "Forum", icon: "people", component: ForumApp, pinned: false, launcher: true },
	{ id: "adminOs", title: "Admin", icon: "shield", component: AdminOsApp, pinned: false, launcher: true, adminOnly: true },
	{ id: "adminTerminal", title: "Admin Terminal", icon: "terminal", component: AdminTerminalApp, pinned: false, launcher: true, adminOnly: true },
];

// Viewer state set by OSRoot. The server enforces admin and safe-mode rules on every request;
// these client checks only decide what is shown and opened.
let viewerIsAdmin = false;
let safeMode = false;

export function setViewerIsAdmin(value) {
	viewerIsAdmin = value === true;
}

export function setSafeMode(value) {
	safeMode = value === true;
}

// Apps the current viewer may see and open. Safe mode leaves out the store.
export function visibleApps() {
	return APPS.filter((a) => (!a.adminOnly || viewerIsAdmin) && !(safeMode && a.id === "store"));
}

export function appById(id) {
	const app = APPS.find((a) => a.id === id) ?? null;
	if (!app || (app.adminOnly && !viewerIsAdmin) || (safeMode && app.id === "store")) return null;
	return app;
}
