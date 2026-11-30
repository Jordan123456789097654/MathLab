// File Viewer example app
// Permissions required: files-pick
//
// Demonstrates sj.files.pick(). Displays the selected file's metadata
// and renders its contents as plain text if it is a text type.
// All content is set via textContent — never innerHTML.

(function () {
	'use strict';

	var TEXT_TYPES = [
		'text/', 'application/json', 'application/xml',
		'application/javascript', 'application/x-javascript',
	];

	function isTextFile(mime) {
		return TEXT_TYPES.some(function (prefix) { return mime.startsWith(prefix); });
	}

	function formatSize(bytes) {
		if (bytes < 1024) return bytes + ' B';
		if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
		return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
	}

	// ---- Styles ----

	document.body.style.cssText = [
		'margin:0',
		'padding:0',
		'font-family:sans-serif',
		'display:flex',
		'flex-direction:column',
		'height:100vh',
		'box-sizing:border-box',
		'background:#fff',
	].join(';');

	// ---- Toolbar ----

	var toolbar = document.createElement('div');
	toolbar.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #ddd;flex-shrink:0;background:#f7f7f7;';

	var pickBtn = document.createElement('button');
	pickBtn.textContent = '📂 Open File…';
	pickBtn.style.cssText = 'padding:6px 14px;font-size:13px;cursor:pointer;border:1px solid #aaa;border-radius:6px;background:#fff;';

	var metaEl = document.createElement('span');
	metaEl.style.cssText = 'font-size:12px;color:#555;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
	metaEl.textContent = 'No file selected';

	toolbar.appendChild(pickBtn);
	toolbar.appendChild(metaEl);
	document.body.appendChild(toolbar);

	// ---- Content area ----

	var content = document.createElement('div');
	content.style.cssText = 'flex:1;overflow:auto;padding:16px;box-sizing:border-box;';

	var placeholder = document.createElement('div');
	placeholder.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:12px;color:#bbb;';

	var placeholderIcon = document.createElement('div');
	placeholderIcon.style.fontSize = '48px';
	placeholderIcon.textContent = '📄';

	var placeholderText = document.createElement('div');
	placeholderText.style.fontSize = '14px';
	placeholderText.textContent = 'Open a file to view its contents';

	placeholder.appendChild(placeholderIcon);
	placeholder.appendChild(placeholderText);
	content.appendChild(placeholder);
	document.body.appendChild(content);

	// ---- Pick handler ----

	pickBtn.addEventListener('click', async function () {
		pickBtn.disabled = true;
		pickBtn.textContent = 'Opening…';

		try {
			var file = await sj.files.pick();

			if (!file) {
				// User cancelled
				pickBtn.disabled = false;
				pickBtn.textContent = '📂 Open File…';
				return;
			}

			// Update metadata display (textContent only)
			metaEl.textContent = file.name + ' — ' + file.mime + ' — ' + formatSize(file.size);

			// Clear content area
			while (content.firstChild) content.removeChild(content.firstChild);

			if (isTextFile(file.mime)) {
				// Show text content in a pre element
				var pre = document.createElement('pre');
				pre.style.cssText = [
					'margin:0',
					'font-size:13px',
					'line-height:1.6',
					'font-family:monospace',
					'white-space:pre-wrap',
					'word-break:break-all',
				].join(';');

				var text = await file.text();
				pre.textContent = text; // Safe: textContent, not innerHTML
				content.appendChild(pre);
			} else {
				// Non-text: show metadata card only
				var infoCard = document.createElement('div');
				infoCard.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:8px;';

				var iconEl = document.createElement('div');
				iconEl.style.fontSize = '48px';
				iconEl.textContent = '📦';

				var nameEl = document.createElement('div');
				nameEl.style.cssText = 'font-weight:600;font-size:15px;';
				nameEl.textContent = file.name;

				var typeEl = document.createElement('div');
				typeEl.style.cssText = 'font-size:13px;color:#777;';
				typeEl.textContent = file.mime;

				var sizeEl = document.createElement('div');
				sizeEl.style.cssText = 'font-size:13px;color:#777;';
				sizeEl.textContent = formatSize(file.size);

				var note = document.createElement('div');
				note.style.cssText = 'font-size:12px;color:#aaa;margin-top:8px;';
				note.textContent = 'Preview not available for this file type';

				infoCard.appendChild(iconEl);
				infoCard.appendChild(nameEl);
				infoCard.appendChild(typeEl);
				infoCard.appendChild(sizeEl);
				infoCard.appendChild(note);
				content.appendChild(infoCard);
			}
		} catch (err) {
			var errEl = document.createElement('div');
			errEl.style.cssText = 'color:#c0392b;font-size:13px;padding:16px;';
			errEl.textContent = 'Could not open file.';
			while (content.firstChild) content.removeChild(content.firstChild);
			content.appendChild(errEl);
		}

		pickBtn.disabled = false;
		pickBtn.textContent = '📂 Open File…';
	});
}());
