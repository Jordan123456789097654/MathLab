// Dictation: speak to type into the text field that has focus.
// Uses the browser's speech recognition (Chrome and Edge). Other browsers are told it isn't available.
let recognition = null;
let active = false;

function insertText(text) {
	const el = document.activeElement;
	if (!el) return;
	if (el.isContentEditable) {
		document.execCommand("insertText", false, text);
		return;
	}
	if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
		const start = el.selectionStart ?? el.value.length;
		const end = el.selectionEnd ?? el.value.length;
		const next = el.value.slice(0, start) + text + el.value.slice(end);
		const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
		setter ? setter.call(el, next) : (el.value = next);
		el.dispatchEvent(new Event("input", { bubbles: true }));
		el.selectionStart = el.selectionEnd = start + text.length;
	}
}

export function dictationSupported() {
	return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isDictating() {
	return active;
}

// Starts or stops dictation. onStatus receives short messages for the user.
export function toggleDictation(onStatus) {
	if (active) {
		recognition?.stop();
		return false;
	}
	const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
	if (!Ctor) {
		onStatus?.("Dictation needs a browser with speech recognition, such as Chrome or Edge.");
		return false;
	}
	recognition = new Ctor();
	recognition.lang = navigator.language || "en-US";
	recognition.continuous = true;
	recognition.interimResults = false;
	recognition.onresult = (event) => {
		for (let i = event.resultIndex; i < event.results.length; i++) {
			if (event.results[i].isFinal) insertText(event.results[i][0].transcript + " ");
		}
	};
	recognition.onerror = (event) => {
		if (event.error === "not-allowed") onStatus?.("Allow microphone access to use dictation.");
		else if (event.error !== "no-speech") onStatus?.("Dictation stopped: " + event.error + ".");
	};
	recognition.onend = () => {
		active = false;
		onStatus?.("Dictation off.");
	};
	try {
		recognition.start();
		active = true;
		onStatus?.("Listening. Press Ctrl+Shift+Space to stop.");
		return true;
	} catch {
		onStatus?.("Dictation could not start.");
		return false;
	}
}
