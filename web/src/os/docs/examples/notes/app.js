// Notes example app
// Permissions required: storage, notifications
//
// This app runs inside a sandboxed iframe. The OS injects window.sj
// before this script executes.

(function () {
	'use strict';

	const STORAGE_KEY = 'notes_content';
	let saveTimer = null;

	// --- Build UI with DOM methods (never innerHTML) ---

	document.body.style.cssText = 'margin:0;padding:0;font-family:sans-serif;display:flex;flex-direction:column;height:100vh;box-sizing:border-box;';

	const toolbar = document.createElement('div');
	toolbar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 12px;background:#f5f5f5;border-bottom:1px solid #ddd;flex-shrink:0;';

	const titleEl = document.createElement('span');
	titleEl.style.cssText = 'font-weight:600;font-size:14px;flex:1;';
	titleEl.textContent = 'Notes';

	const statusEl = document.createElement('span');
	statusEl.style.cssText = 'font-size:12px;color:#888;';
	statusEl.textContent = 'Loading…';

	const clearBtn = document.createElement('button');
	clearBtn.textContent = 'Clear';
	clearBtn.style.cssText = 'padding:4px 10px;font-size:12px;cursor:pointer;border:1px solid #ccc;border-radius:4px;background:#fff;';

	toolbar.appendChild(titleEl);
	toolbar.appendChild(statusEl);
	toolbar.appendChild(clearBtn);

	const textarea = document.createElement('textarea');
	textarea.style.cssText = 'flex:1;width:100%;box-sizing:border-box;padding:12px;font-size:14px;line-height:1.6;border:none;resize:none;outline:none;font-family:inherit;';
	textarea.placeholder = 'Start typing your note…';
	textarea.disabled = true;

	document.body.appendChild(toolbar);
	document.body.appendChild(textarea);

	// --- Persistence ---

	async function load() {
		const saved = await sj.storage.get(STORAGE_KEY);
		textarea.value = typeof saved === 'string' ? saved : '';
		textarea.disabled = false;
		setStatus('Ready');
		textarea.focus();
	}

	async function save() {
		setStatus('Saving…');
		await sj.storage.set(STORAGE_KEY, textarea.value);
		setStatus('Saved');
	}

	function scheduleSave() {
		setStatus('Unsaved');
		clearTimeout(saveTimer);
		saveTimer = setTimeout(save, 1000);
	}

	function setStatus(text) {
		statusEl.textContent = text;
	}

	// --- Events ---

	textarea.addEventListener('input', scheduleSave);

	clearBtn.addEventListener('click', async function () {
		if (textarea.value === '') return;
		textarea.value = '';
		await save();
		sj.notify('Notes', 'Note cleared.');
	});

	// --- Init ---

	load();
}());
