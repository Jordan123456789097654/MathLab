import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { proxyFetch } from "../../lib/appNet.js";
import { useWindows } from "../windows/WindowManager.jsx";
import { AD_SELECTORS, ADBLOCK_THROTTLE_MS } from "./adblock-rules.js";
import "./appRunner.css";

const INSTALLED_KEY = "mathlabos-installed-v1";
const APP_DATA_PREFIX = "mathlabos-appdata-";
const MAX_MSG_SIZE = 10 * 1024;		// 10 KB
const MAX_STORE_SIZE = 200 * 1024;	// 200 KB
const MAX_PICK_SIZE = 10 * 1024 * 1024;	// 10 MB
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isValidStorageKey(key) {
	return typeof key === "string" && key.length > 0 && !FORBIDDEN_KEYS.has(key);
}

const ALLOWED_TYPES = new Set([
	"storage.get",
	"storage.set",
	"storage.remove",
	"files.pick",
	"notify",
	"net.fetch",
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

// Makes fetch() go through the proxy: the request is sent to the desktop, which fetches it via wisp.
// Needs _call (defined by the bridge that wraps it).
// Fix: use new URL(url, location.href) so relative URLs (e.g. "/api/data") are resolved correctly.
// Fix: handle URLSearchParams body by converting to string and setting Content-Type automatically.
const FETCH_SHIM = `
var _nativeFetch=window.fetch.bind(window);
window.fetch=function(input,init){
  init=init||{};
  var url=typeof input==='string'?input:(input&&input.url)||String(input);
  var abs;
  try{abs=new URL(url,location.href);}catch(e){return Promise.reject(new TypeError('Could not resolve URL: '+url));}
  if(abs.protocol==='blob:'||abs.protocol==='data:'){return _nativeFetch(input,init);}
  if(abs.hostname==='cdn.jsdelivr.net'||abs.hostname==='raw.githubusercontent.com'){return _nativeFetch(input,init);}
  var method=String(init.method||(input&&input.method)||'GET').toUpperCase();
  var h={};
  var src=init.headers||(input&&input.headers);
  if(src){
    if(typeof Headers!=='undefined'&&src instanceof Headers){src.forEach(function(v,k){h[k]=v;});}
    else if(Array.isArray(src)){src.forEach(function(p){h[p[0]]=String(p[1]);});}
    else{Object.keys(src).forEach(function(k){h[k]=String(src[k]);});}
  }
  var body=null;
  if(init.body!=null){
    if(typeof init.body==='string'){body=init.body;}
    else if(typeof URLSearchParams!=='undefined'&&init.body instanceof URLSearchParams){
      body=init.body.toString();
      if(!h['content-type']&&!h['Content-Type'])h['content-type']='application/x-www-form-urlencoded';
    }
    else{body=String(init.body);}
  }
  return _call('net.fetch',{url:abs.href,method:method,headers:h,body:body}).then(function(r){
    var noBody=[101,204,205,304].indexOf(r.status)>=0;
    return new Response(noBody?null:r.buffer,{status:r.status,statusText:r.statusText,headers:r.headers});
  });
};
`;

// The message bridge used by HTML apps, which have no MathLabOS API of their own.
const CALL_PRELUDE = "var _p={},_n=1;function _post(m){parent.postMessage(m,'*');}"
	+ "function _call(type,data){return new Promise(function(resolve,reject){var id=String(_n++);_p[id]={resolve:resolve,reject:reject};_post({_sj:true,id:id,type:type,data:data||{}});});}"
	+ "window.addEventListener('message',function(e){var m=e.data;if(!m||!m._sj_reply)return;var cb=_p[m.id];if(!cb)return;delete _p[m.id];if(m.error)cb.reject(new Error(m.error));else cb.resolve(m.result);});";

// Ad-blocking script: hides known ad elements on load and watches for new ones.
// Built once from adblock-rules.js so the selector list lives in one place.
const ADBLOCK_SCRIPT = (function () {
	const sel = JSON.stringify(AD_SELECTORS);
	const ms = ADBLOCK_THROTTLE_MS;
	return (
		"(function(){"
		+ "var S=" + sel + ";"
		+ "var T=" + ms + ";"
		+ "function w(){for(var i=0;i<S.length;i++){try{var e=document.querySelectorAll(S[i]);for(var j=0;j<e.length;j++)e[j].style.setProperty('display','none','important');}catch(x){}}}"
		+ "var t=null;"
		+ "function s(){if(!t)t=setTimeout(function(){t=null;w();},T);}"
		+ "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',w);else w();"
		+ "new MutationObserver(s).observe(document.documentElement,{childList:true,subtree:true});"
		+ "})();"
	);
})();

// Read the adblock setting from OS shell prefs (default: enabled).
function isAdblockEnabled() {
	try {
		const shell = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		return shell.adblockEnabled !== false;
	} catch {
		return true;
	}
}

// HTML apps from the App Builder: the network shim goes in first, then the app's own HTML runs unchanged.
function buildHtmlSrcdoc(html) {
	const adblock = isAdblockEnabled();
	const adblockTag = adblock ? "<script>" + ADBLOCK_SCRIPT + "</script>" : "";
	const shim = "<script>(function(){" + CALL_PRELUDE + FETCH_SHIM + "})();</script>" + adblockTag;
	const head = /<head[^>]*>/i.exec(html);
	if (head) {
		const at = head.index + head[0].length;
		return html.slice(0, at) + shim + html.slice(at);
	}
	const doctype = /<!doctype[^>]*>/i.exec(html);
	if (doctype) {
		const at = doctype.index + doctype[0].length;
		return html.slice(0, at) + shim + html.slice(at);
	}
	return shim + html;
}

// The full bridge for an app: messages, the network shim and the sj API for the app's permissions.
// Runs inside an IIFE in the app's head; the app's own JavaScript reads sj as a global.
function bridgeSource(perms) {
	const canFiles = perms.includes("files-pick");
	const canNotify = perms.includes("notifications");
	const filesPick = canFiles
		? "function(){return _call('files.pick',{});}"
		: "function(){return Promise.reject(new Error('files-pick permission not granted'));}";
	const notifyFn = canNotify
		? "function(t,b){return _call('notify',{title:String(t||''),body:String(b||'')});}"
		: "function(){return Promise.reject(new Error('notifications permission not granted'));}";
	return CALL_PRELUDE + FETCH_SHIM
		+ "var sj={storage:{get:function(k){return _call('storage.get',{key:k});},"
		+ "set:function(k,v){return _call('storage.set',{key:k,value:v});},"
		+ "remove:function(k){return _call('storage.remove',{key:k});}},"
		+ "files:{pick:" + filesPick + "},notify:" + notifyFn + ","
		+ "window:{close:function(){_post({_sj:true,id:null,type:'window.close',data:{}});}}};"
		+ "window.sj=sj;";
}

// Insert html right after <head>, or after the doctype, or at the very start.
function insertAfterHead(html, insert) {
	const head = /<head[^>]*>/i.exec(html);
	if (head) {
		const at = head.index + head[0].length;
		return html.slice(0, at) + insert + html.slice(at);
	}
	const doctype = /<!doctype[^>]*>/i.exec(html);
	if (doctype) {
		const at = doctype.index + doctype[0].length;
		return html.slice(0, at) + insert + html.slice(at);
	}
	return insert + html;
}

// An app made of HTML, CSS and JavaScript (format mathlabos-app-2). Used by the App Builder and the store.
function buildProjectSrcdoc(pkg, perms) {
	const adblock = isAdblockEnabled();
	let html = String(pkg.html || "");
	if (!html.trim()) html = "<!DOCTYPE html><html><head><meta charset=\"utf-8\"></head><body></body></html>";
	const css = String(pkg.css || "").replace(/<\/style/gi, "<\\/style");
	const js = escapeScriptClose(String(pkg.js || ""));
	const bridge = "<script>(function(){" + bridgeSource(Array.isArray(perms) ? perms : []) + "})();</script>";
	const adblockTag = adblock ? "<script>" + ADBLOCK_SCRIPT + "</script>" : "";
	const styles = "<style>" + css + "</style>";
	const withHead = insertAfterHead(html, bridge + adblockTag + styles);
	const userScript = "<script>" + js + "</script>";
	const bodyEnd = withHead.search(/<\/body\s*>/i);
	return bodyEnd >= 0
		? withHead.slice(0, bodyEnd) + userScript + withHead.slice(bodyEnd)
		: withHead + userScript;
}

function buildSrcdoc(code, manifest) {
	const adblock = isAdblockEnabled();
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
		+ FETCH_SHIM + (adblock ? ADBLOCK_SCRIPT : "") + "try{\n"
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

// Store apps save their data under the signed-in account, so it follows the user to other devices.
// localStorage stays as a local cache; the server copy wins when the app opens.
const STORE_APP_ID = /^[a-f0-9]{8,64}$/;
let saveTimers = {};

function syncAppDataToAccount(appId) {
	if (!STORE_APP_ID.test(appId)) return;
	clearTimeout(saveTimers[appId]);
	saveTimers[appId] = setTimeout(() => {
		api("PUT", "/api/appdata/" + appId, { data: readAppData(appId) }).catch(() => {});
	}, 400);
}

// Load the account copy into the local cache before the app runs. Signed-out users keep local data.
export async function loadAppDataFromAccount(appId) {
	if (!STORE_APP_ID.test(appId)) return;
	try {
		const res = await api("GET", "/api/appdata/" + appId);
		if (res && res.data && typeof res.data === "object") writeAppData(appId, res.data);
	} catch {}
}

function handleCall(iframe, msg, appId, manifest) {
	const { id, type, data } = msg;
	const perms = Array.isArray(manifest?.permissions) ? manifest.permissions : [];

	if (type === "storage.get") {
		if (!isValidStorageKey(data?.key)) {
			sendReply(iframe, id, null, "Invalid storage key");
			return;
		}
		const store = readAppData(appId);
		const val = Object.prototype.hasOwnProperty.call(store, data.key) ? store[data.key] : null;
		sendReply(iframe, id, val, null);

	} else if (type === "storage.set") {
		if (!isValidStorageKey(data?.key)) {
			sendReply(iframe, id, null, "Invalid storage key");
			return;
		}
		const store = readAppData(appId);
		store[data.key] = data.value;
		const serialized = JSON.stringify(store);
		if (serialized.length > MAX_STORE_SIZE) {
			sendReply(iframe, id, null, "Storage limit exceeded (200 KB)");
			return;
		}
		writeAppData(appId, store);
		syncAppDataToAccount(appId);
		sendReply(iframe, id, true, null);

	} else if (type === "storage.remove") {
		if (!isValidStorageKey(data?.key)) {
			sendReply(iframe, id, null, "Invalid storage key");
			return;
		}
		const store = readAppData(appId);
		delete store[data.key];
		writeAppData(appId, store);
		syncAppDataToAccount(appId);
		sendReply(iframe, id, true, null);

	} else if (type === "files.pick") {
		if (!perms.includes("files-pick")) {
			sendReply(iframe, id, null, "files-pick permission not granted");
			return;
		}
		const input = document.createElement("input");
		input.type = "file";
		input.addEventListener("cancel", () => {
			sendReply(iframe, id, null, "Cancelled");
		});
		input.onchange = () => {
			const file = input.files?.[0];
			if (!file) { sendReply(iframe, id, null, "No file selected"); return; }
			if (file.size > MAX_PICK_SIZE) {
				sendReply(iframe, id, null, "File too large (max 10 MB)");
				return;
			}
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

	} else if (type === "net.fetch") {
		// Every app can reach the web through the proxy. Requests are checked in appNet.js.
		// Logged in the page console (top context) so failed game downloads are visible.
		const url = String(data?.url || "");
		console.info("[app-net] request", appId, url.slice(0, 160));
		proxyFetch(data || {}).then(
			(res) => {
				console.info("[app-net] response", res?.status, (res?.buffer?.byteLength ?? -1) + " bytes", url.slice(0, 160));
				sendReply(iframe, id, res, null);
			},
			(err) => {
				console.error("[app-net] failed", url.slice(0, 160), err?.message || err);
				sendReply(iframe, id, null, err?.message || "Request failed");
			},
		);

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
			// HTML apps from the App Builder get only the network shim: no storage, files or notifications.
			// The sandbox (allow-scripts only) keeps them away from the desktop's data.
			if (side.kind === "project") {
				let project = {};
				try { project = JSON.parse(side.packageContent || "{}"); } catch {}
				setSrcdoc(buildProjectSrcdoc(project, manifestRef.current.permissions));
			} else {
				setSrcdoc(side.kind === "html" ? buildHtmlSrcdoc(String(side.html || "")) : buildSrcdoc(side.code || "", manifestRef.current));
			}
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
		Promise.all([
			loadAppDataFromAccount(appId),
			api("GET", `/api/store/apps/${encodeURIComponent(appId)}/package/${encodeURIComponent(record.version)}`),
		])
			.then(([, pkg]) => {
				if (cancelled) return;
				if (pkg && pkg.format === "mathlabos-app-2") {
					manifestRef.current = { name: record.name, permissions: pkg.permissions || [] };
					setSrcdoc(buildProjectSrcdoc(pkg, manifestRef.current.permissions));
					setStatus("ready");
					return;
				}
				// Older packages: a single JavaScript source.
				const m = pkg.manifest || { permissions: pkg.permissions || [] };
				manifestRef.current = m;
				setSrcdoc(buildSrcdoc(pkg.code ?? pkg.source ?? "", m));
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
				// Network requests can carry a body of up to 1 MB; proxyFetch enforces that limit itself.
				const cap = msg.type === "net.fetch" ? 1.2 * 1024 * 1024 : MAX_MSG_SIZE;
				if (JSON.stringify(msg).length > cap) {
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
				srcDoc={srcdoc}
				title="App"
			/>
		</div>
	);
}
