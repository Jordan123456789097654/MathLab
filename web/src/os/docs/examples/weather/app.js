// Weather widget example app
// Permissions required: none
//
// A fully static demo — no network requests.
// All content is hardcoded; this example shows layout and DOM techniques.

(function () {
	'use strict';

	// Static demo data — no fetch, no eval
	var CITIES = [
		{ name: 'New York',    temp: 18,  unit: 'C', condition: 'Partly Cloudy', icon: '⛅' },
		{ name: 'London',      temp: 12,  unit: 'C', condition: 'Overcast',      icon: '☁️' },
		{ name: 'Tokyo',       temp: 24,  unit: 'C', condition: 'Sunny',         icon: '☀️' },
		{ name: 'Sydney',      temp: 22,  unit: 'C', condition: 'Windy',         icon: '🌬️' },
		{ name: 'Dubai',       temp: 37,  unit: 'C', condition: 'Clear',         icon: '🌞' },
	];

	// --- Styles ---

	document.body.style.cssText = [
		'margin:0',
		'padding:12px',
		'font-family:sans-serif',
		'background:linear-gradient(135deg,#1a6fba,#0d3d6e)',
		'min-height:100vh',
		'box-sizing:border-box',
		'color:#fff',
	].join(';');

	// --- Header ---

	var header = document.createElement('div');
	header.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:16px;';

	var headerIcon = document.createElement('span');
	headerIcon.style.fontSize = '24px';
	headerIcon.textContent = '🌍';

	var headerTitle = document.createElement('h2');
	headerTitle.style.cssText = 'margin:0;font-size:18px;font-weight:600;';
	headerTitle.textContent = 'World Weather';

	var headerNote = document.createElement('span');
	headerNote.style.cssText = 'margin-left:auto;font-size:11px;opacity:0.6;';
	headerNote.textContent = 'Demo data';

	header.appendChild(headerIcon);
	header.appendChild(headerTitle);
	header.appendChild(headerNote);
	document.body.appendChild(header);

	// --- City cards ---

	var grid = document.createElement('div');
	grid.style.cssText = 'display:flex;flex-direction:column;gap:10px;';

	CITIES.forEach(function (city) {
		var card = document.createElement('div');
		card.style.cssText = [
			'display:flex',
			'align-items:center',
			'gap:12px',
			'background:rgba(255,255,255,0.12)',
			'border-radius:10px',
			'padding:12px 16px',
		].join(';');

		var iconEl = document.createElement('span');
		iconEl.style.fontSize = '32px';
		iconEl.textContent = city.icon;

		var info = document.createElement('div');
		info.style.flex = '1';

		var cityName = document.createElement('div');
		cityName.style.cssText = 'font-weight:600;font-size:15px;';
		cityName.textContent = city.name;

		var conditionEl = document.createElement('div');
		conditionEl.style.cssText = 'font-size:12px;opacity:0.8;margin-top:2px;';
		conditionEl.textContent = city.condition;

		info.appendChild(cityName);
		info.appendChild(conditionEl);

		var tempEl = document.createElement('div');
		tempEl.style.cssText = 'font-size:24px;font-weight:700;';
		tempEl.textContent = city.temp + '°' + city.unit;

		card.appendChild(iconEl);
		card.appendChild(info);
		card.appendChild(tempEl);
		grid.appendChild(card);
	});

	document.body.appendChild(grid);

	// --- Footer ---

	var footer = document.createElement('p');
	footer.style.cssText = 'text-align:center;font-size:11px;opacity:0.5;margin-top:16px;';
	footer.textContent = 'Static demo — data does not update';
	document.body.appendChild(footer);
}());
