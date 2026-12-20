// Starts the Scramjet controller once, and hands back the same instance to every caller.
import EpoxyTransport from "@mercuryworkshop/epoxy-transport";
import LibcurlClient from "@mercuryworkshop/libcurl-transport";
import { isAdOrTrackerUrl, recordAdBlocked } from "./adblock.js";

let started = null;

export function startController() {
	if (!started) {
		started = (async () => {
			if (!("serviceWorker" in navigator)) throw new Error("This browser does not support service workers.");
			const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
			await navigator.serviceWorker.ready;
			const sw = navigator.serviceWorker.controller ?? registration.active;
			if (!sw) throw new Error("Service worker is not active.");
			const Controller = window.$scramjetController?.Controller;
			if (!Controller || !window.$scramjet) throw new Error("Scramjet proxy scripts failed to load.");
			const wispUrl = (location.protocol === "https:" ? "wss" : "ws") + "://" + location.host + "/wisp/";
			let transport;
			try {
				transport = new LibcurlClient({ wisp: wispUrl });
			} catch {
				transport = new EpoxyTransport({ wisp: wispUrl });
			}
			const controller = new Controller({
				serviceworker: sw,
				transport,
				scramjetConfig: window.$scramjet.defaultConfig ?? window.$scramjet.defaultConfigDev,
			});
			await controller.wait();
			return controller;
		})().catch((err) => {
			started = null;
			throw err;
		});
	}
	return started;
}

// Converts the proxied address of a page back into the real one.
export function realUrl(href, frame) {
	return window.$scramjet.unrewriteUrl(href, frame.context);
}

// Navigates a Scramjet frame unless the destination matches the built-in ad/tracker blocker.
export function navigateFrame(frame, url, { adBlock = true } = {}) {
	if (adBlock && isAdOrTrackerUrl(url)) {
		recordAdBlocked();
		return false;
	}
	frame.go(url);
	return true;
}
