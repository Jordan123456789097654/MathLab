// Counter example app
// Permissions required: storage
//
// Demonstrates sj.storage.get and sj.storage.set.
// All text is set via textContent — never innerHTML.

(function () {
	'use strict';

	const STORAGE_KEY = 'counter_value';
	let count = 0;

	// --- Styles ---

	document.body.style.cssText = [
		'margin:0',
		'padding:0',
		'font-family:sans-serif',
		'display:flex',
		'flex-direction:column',
		'align-items:center',
		'justify-content:center',
		'height:100vh',
		'gap:16px',
		'background:#fafafa',
	].join(';');

	// --- Elements ---

	const display = document.createElement('div');
	display.style.cssText = 'font-size:72px;font-weight:700;line-height:1;min-width:120px;text-align:center;';

	const btnRow = document.createElement('div');
	btnRow.style.cssText = 'display:flex;gap:12px;';

	const btnStyle = 'width:52px;height:52px;font-size:24px;cursor:pointer;border:2px solid #aaa;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;';

	const decBtn = document.createElement('button');
	decBtn.textContent = '−';
	decBtn.style.cssText = btnStyle;
	decBtn.setAttribute('aria-label', 'Decrement');

	const incBtn = document.createElement('button');
	incBtn.textContent = '+';
	incBtn.style.cssText = btnStyle;
	incBtn.setAttribute('aria-label', 'Increment');

	const resetBtn = document.createElement('button');
	resetBtn.textContent = 'Reset';
	resetBtn.style.cssText = 'padding:8px 20px;font-size:13px;cursor:pointer;border:1px solid #ccc;border-radius:6px;background:#fff;';

	btnRow.appendChild(decBtn);
	btnRow.appendChild(incBtn);
	document.body.appendChild(display);
	document.body.appendChild(btnRow);
	document.body.appendChild(resetBtn);

	// --- Logic ---

	function render() {
		display.textContent = String(count);
		display.style.color = count < 0 ? '#c0392b' : count > 0 ? '#27ae60' : '#333';
	}

	async function persist() {
		await sj.storage.set(STORAGE_KEY, count);
	}

	incBtn.addEventListener('click', async function () {
		count += 1;
		render();
		await persist();
	});

	decBtn.addEventListener('click', async function () {
		count -= 1;
		render();
		await persist();
	});

	resetBtn.addEventListener('click', async function () {
		count = 0;
		render();
		await persist();
	});

	// --- Init ---

	async function init() {
		const stored = await sj.storage.get(STORAGE_KEY);
		if (typeof stored === 'number') {
			count = stored;
		}
		render();
	}

	init();
}());
