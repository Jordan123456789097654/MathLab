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
	{ id: "messages", title: "Messages", icon: "chat", component: MessagesApp, pinned: false, launcher: true },
	{ id: "notes", title: "Notes", icon: "edit", component: NotesApp, pinned: false, launcher: true },
	{ id: "calculator", title: "Calculator", icon: "calc", component: CalculatorApp, pinned: false, launcher: true },
	{ id: "clock", title: "Clock", icon: "clock", component: ClockApp, pinned: false, launcher: true },
	{ id: "settings", title: "Settings", icon: "settings", component: SettingsApp, pinned: true, launcher: true },
	{ id: "taskmanager", title: "Task Manager", icon: "history", component: TaskManagerApp, pinned: false, launcher: true },
	{ id: "terminal", title: "Terminal", icon: "code", component: TerminalApp, pinned: false, launcher: true },
	{ id: "vsstudio", title: "VS Studio", icon: "code", component: VsStudioApp, pinned: false, launcher: true },
	{ id: "store", title: "Store", icon: "store", component: StoreApp, pinned: false, launcher: true },
	{ id: "devdocs", title: "Developer Docs", icon: "info", component: DevDocsApp, pinned: false, launcher: true },
	{ id: "forum", title: "Forum", icon: "chat", component: ForumApp, pinned: false, launcher: true },
	{ id: "adminOs", title: "Admin", icon: "shield", component: AdminOsApp, pinned: false, launcher: false, adminOnly: true },
	{ id: "adminTerminal", title: "Admin Terminal", icon: "code", component: AdminTerminalApp, pinned: false, launcher: false, adminOnly: true },
];

export function appById(id) {
	return APPS.find((a) => a.id === id) ?? null;
}
