import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { useWindows } from "../windows/WindowManager.jsx";
import "./appRunner.css";

const INSTALLED_KEY = "mathlabos-installed-v1";
const APP_DATA_PREFIX = "mathlabos-appdata-";
const MAX_MSG_SIZE = 10 * 1024;		// 10 KB
const MAX_STORE_SIZE = 200 * 1024;	// 200 KB

const ALLOWED_TYPES = new Set([
	"storage.get",
	"storage.set",
	"storage.remove",
	"files.pick",
	"notify",
]);

function getInstalled() {
	try {
		const raw = localStorage.getItem(INSTALLED_KEY);
		return raw ? JSON.parse(raw) : {};
	} catch {
		return {};
	}
}

// Sideloaded apps are saved on this device by developer mode.
function readSideload() {
	try {
		return JSON.parse(localStorage.getItem("mathlabos-sideload-v1") || "{}");
	} catch {
		return {};
	}
}

function readAppData(appId) {
	try {
		const raw = localStorage.getItem(APP_DATA_PREFIX + appId);
		return raw ? JSON.parse(raw) : {};
	} catch {
		return {};
	}
}

function writeAppData(appId, data) {
	try {
		localStorage.setItem(APP_DATA_PREFIX + appId, JSON.stringify(data));
	} catch {}
}

// Prevent </script from prematurely closing the script tag in srcdoc HTML.
// The HTML raw-text parser looks for "</script" (with no backslash);
// "<\/script" is not matched, so the script tag stays open.
function escapeScriptClose(code) {
	return code.replace(/<\/script/gi, "<\\/script");
}

function buildSrcdoc(code, manifest) {
	const perms = Array.isArray(manifest?.permissions) ? manifest.permissions : [];
	const canFiles = perms.includes("files-pick");
	const canNotify = perms.includes("notifications");
	const escaped = escapeScriptClose(code);

	const filesPick = canFiles
		? "function(){return _call('files.pick',{});}"
		: "function(){return Promise.reject(new Error('files-pick permission not granted'));}";

	const notifyFn = canNotify
		? "function(t,b){return _call('notify',{title:String(t||''),body:String(b||'')});}"
		: "function(){return Promise.reject(new Error('notifications permission not granted'));}";

	// Note: the closing </script> tag here is intentional — it closes the script element.
	// User code has had </script escaped above so it cannot close the tag early.
	return "<!DOCTYPE html>\n"
		+ "<html><head><meta charset=\"utf-8\">\n"
		+ "<style>*{box-sizing:border-box}body{margin:0;padding:8px;font-family:system-ui,sans-serif;color:#111;background:#fff}</style>\n"
		+ "</head><body>\n"
		+ "<script>\n"
		+ "(function(){\n"
		+ "var _p={},_n=1;\n"
		+ "function _post(m){parent.postMessage(m,'*');}\n"
		+ "function _call(type,data){\n"
		+ "  return new Promise(function(resolve,reject){\n"
		+ "    var id=String(_n++);\n"
		+ "    _p[id]={resolve:resolve,reject:reject};\n"
		+ "    _post({_sj:true,id:id,type:type,data:data||{}});\n"
		+ "  });\n"
		+ "}\n"
		+ "window.addEventListener('message',function(e){\n"
		+ "  var m=e.data;\n"
		+ "  if(!m||!m._sj_reply)return;\n"
		+ "  var cb=_p[m.id];\n"
		+ "  if(!cb)return;\n"
		+ "  delete _p[m.id];\n"
		+ "  if(m.error)cb.reject(new Error(m.error));\n"
		+ "  else cb.resolve(m.result);\n"
		+ "});\n"
		+ "var sj={\n"
		+ "  storage:{\n"
		+ "    get:function(k){return _call('storage.get',{key:k});},\n"
		+ "    set:function(k,v){return _call('storage.set',{key:k,value:v});},\n"
		+ "    remove:function(k){return _call('storage.remove',{key:k});}\n"
		+ "  },\n"
		+ "  files:{pick:" + filesPick + "},\n"
		+ "  notify:" + notifyFn + ",\n"
		+ "  window:{close:function(){_post({_sj:true,id:null,type:'window.close',data:{}});}}\n"
		+ "};\n"
		+ "try{\n"
		+ "  (function(sj){\n"
		+ escaped + "\n"
		+ "  })(sj);\n"
		+ "}catch(err){\n"
		+ "  var pre=document.createElement('pre');\n"
		+ "  pre.style.cssText='color:#c0392b;white-space:pre-wrap;word-break:break-all;margin:0;';\n"
		+ "  pre.textContent='App error: '+err.message;\n"
		+ "  document.body.appendChild(pre);\n"
		+ "}\n"
		+ "})();\n"
		+ "</script>\n"
		+ "</body></html>";
}

function sendReply(iframe, id, result, error) {
	if (!iframe?.contentWindow) return;
	iframe.contentWindow.postMessage(
		{ _sj_reply: true, id, result: result ?? null, error: error ?? null },
		"*",
	);
}

function handleCall(iframe, msg, appId, manifest) {
	const { id, type, data } = msg;
	const perms = Array.isArray(manifest?.permissions) ? manifest.permissions : [];

	if (type === "storage.get") {
		const store = readAppData(appId);
		const val = Object.prototype.hasOwnProperty.call(store, data.key) ? store[data.key] : null;
		sendReply(iframe, id, val, null);

	} else if (type === "storage.set") {
		const store = readAppData(appId);
		store[data.key] = data.value;
		const serialized = JSON.stringify(store);
		if (serialized.length > MAX_STORE_SIZE) {
			sendReply(iframe, id, null, "Storage limit exceeded (200 KB)");
			return;
		}
		writeAppData(appId, store);
		sendReply(iframe, id, true, null);

	} else if (type === "storage.remove") {
		const store = readAppData(appId);
		delete store[data.key];
		writeAppData(appId, store);
		sendReply(iframe, id, true, null);

	} else if (type === "files.pick") {
		if (!perms.includes("files-pick")) {
			sendReply(iframe, id, null, "files-pick permission not granted");
			return;
		}
		const input = document.createElement("input");
		input.type = "file";
		input.onchange = () => {
			const file = input.files?.[0];
			if (!file) { sendReply(iframe, id, null, "No file selected"); return; }
			const reader = new FileReader();
			reader.onload = (e) => {
				sendReply(iframe, id, {
					name: file.name,
					type: file.type,
					size: file.size,
					dataUrl: e.target.result,
				}, null);
			};
			reader.onerror = () => sendReply(iframe, id, null, "Failed to read file");
			reader.readAsDataURL(file);
		};
		input.click();

	} else if (type === "notify") {
		if (!perms.includes("notifications")) {
			sendReply(iframe, id, null, "notifications permission not granted");
			return;
		}
		const title = String(data.title ?? "").slice(0, 100);
		const body = String(data.body ?? "").slice(0, 500);
		document.dispatchEvent(
			new CustomEvent("os-runner-notify", { detail: { appId, title, body } }),
		);
		sendReply(iframe, id, true, null);
	}
}

export default function AppRunner({ appId, windowId }) {
	const [status, setStatus] = useState("loading"); // "loading" | "ready" | "error"
	const [errorMsg, setErrorMsg] = useState("");
	const [srcdoc, setSrcdoc] = useState("");
	const iframeRef = useRef(null);
	const manifestRef = useRef(null);
	const { closeWindow } = useWindows();

	// Fetch the package and build srcdoc
	useEffect(() => {
		if (appId.startsWith("sideload:")) {
			const side = readSideload()[appId.slice("sideload:".length)];
			if (!side) {
				setErrorMsg("This sideloaded app was removed.");
				setStatus("error");
				return;
			}
			manifestRef.current = { name: side.name, permissions: side.permissions || [] };
			setSrcdoc(buildSrcdoc(side.code || "", manifestRef.current));
			setStatus("ready");
			return;
		}
		const installed = getInstalled();
		const record = installed[appId];
		if (!record) {
			setErrorMsg("App not installed (or was removed).");
			setStatus("error");
			return;
		}
		let cancelled = false;
		api("GET", `/api/store/apps/${encodeURIComponent(appId)}/package/${encodeURIComponent(record.version)}`)
			.then((pkg) => {
				if (cancelled) return;
				const m = pkg.manifest || {};
				manifestRef.current = m;
				setSrcdoc(buildSrcdoc(pkg.code || "", m));
				setStatus("ready");
			})
			.catch((e) => {
				if (cancelled) return;
				setErrorMsg("Could not load app: " + e.message);
				setStatus("error");
			});
		return () => { cancelled = true; };
	}, [appId]);

	// Message bridge: only active once srcdoc is ready
	useEffect(() => {
		if (status !== "ready") return;
		function onMessage(event) {
			const iframe = iframeRef.current;
			if (!iframe || !iframe.contentWindow) return;
			if (event.source !== iframe.contentWindow) return;
			const msg = event.data;
			if (!msg || msg._sj !== true) return;

			// 10 KB message cap
			try {
				if (JSON.stringify(msg).length > MAX_MSG_SIZE) {
					sendReply(iframe, msg.id, null, "Message too large");
					return;
				}
			} catch { return; }

			if (msg.type === "window.close") {
				closeWindow(windowId);
				return;
			}
			if (!ALLOWED_TYPES.has(msg.type)) {
				sendReply(iframe, msg.id, null, "Unknown message type");
				return;
			}
			handleCall(iframe, msg, appId, manifestRef.current);
		}
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, [status, appId, windowId, closeWindow]);

	if (status === "loading") {
		return <div className="os-runner-loading">Loading app…</div>;
	}
	if (status === "error") {
		return (
			<div className="os-runner-error">
				<div className="os-runner-error-title">App could not be loaded</div>
				<pre className="os-runner-error-msg">{errorMsg}</pre>
			</div>
		);
	}
	return (
		<div className="os-runner-container">
			<iframe
				ref={iframeRef}
				className="os-runner-frame"
				sandbox="allow-scripts"
				srcdoc={srcdoc}
				title="App"
			/>
		</div>
	);
}
