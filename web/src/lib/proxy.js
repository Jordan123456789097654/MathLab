// Starts the Scramjet controller once, and hands back the same instance to every caller.
import LibcurlClient from "@mercuryworkshop/libcurl-transport";

let started = null;

export function startController() {
	if (!started) {
		started = (async () => {
			if (!("serviceWorker" in navigator)) throw new Error("This browser does not support service workers.");
			const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
			await navigator.serviceWorker.ready;
			const wispUrl = (location.protocol === "https:" ? "wss" : "ws") + "://" + location.host + "/wisp/";
			const { Controller } = window.$scramjetController;
			const controller = new Controller({
				serviceworker: navigator.serviceWorker.controller ?? registration.active,
				transport: new LibcurlClient({ wisp: wispUrl }),
				scramjetConfig: window.$scramjet.defaultConfigDev,
			});
			await controller.wait();
			return controller;
		})();
	}
	return started;
}

// Converts the proxied address of a page back into the real one.
export function realUrl(href, frame) {
	return window.$scramjet.unrewriteUrl(href, frame.context);
}
