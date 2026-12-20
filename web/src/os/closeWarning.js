// closeWarning.js — attaches/removes the beforeunload prompt based on the
// shell preference "closeWarning" (mathlabos-shell-v1, default false).
// Call initCloseWarning() once from OSRoot; it returns a cleanup function.

function readCloseWarning() {
	try {
		const v = localStorage.getItem("mathlabos-shell-v1");
		if (!v) return true;
		const parsed = JSON.parse(v);
		return parsed?.closeWarning !== false;
	} catch {
		return true;
	}
}

function handleBeforeUnload(e) {
	e.preventDefault();
	e.returnValue = "";
}

let attached = false;

function apply(enabled) {
	if (enabled && !attached) {
		window.addEventListener("beforeunload", handleBeforeUnload);
		attached = true;
	} else if (!enabled && attached) {
		window.removeEventListener("beforeunload", handleBeforeUnload);
		attached = false;
	}
}

export function initCloseWarning() {
	apply(readCloseWarning());

	function onShellChange(e) {
		if (e.detail && "closeWarning" in e.detail) {
			apply(!!e.detail.closeWarning);
		}
	}

	window.addEventListener("mathlabos-shell", onShellChange);

	return function cleanup() {
		window.removeEventListener("mathlabos-shell", onShellChange);
		if (attached) {
			window.removeEventListener("beforeunload", handleBeforeUnload);
			attached = false;
		}
	};
}
