// Calculator example app
// Permissions required: none
//
// Evaluates basic arithmetic (+ - * / parentheses) with a recursive-descent
// parser. Never uses eval, new Function, or any dynamic code execution.

(function () {
	'use strict';

	// ---- Hand-written expression parser ----
	//
	// Grammar:
	//   expr   = term (('+' | '-') term)*
	//   term   = factor (('*' | '/') factor)*
	//   factor = '-' factor | '(' expr ')' | NUMBER

	function parse(src) {
		var pos = 0;

		function peek() { return src[pos] || ''; }
		function consume() { return src[pos++]; }
		function skipSpaces() { while (src[pos] === ' ') pos++; }

		function parseNumber() {
			skipSpaces();
			var start = pos;
			if (peek() === '-') consume(); // leading minus handled by factor
			while (/[\d.]/.test(peek())) consume();
			var s = src.slice(start, pos);
			if (s === '' || s === '-') throw new Error('Expected number');
			return parseFloat(s);
		}

		function parseFactor() {
			skipSpaces();
			if (peek() === '-') {
				consume();
				return -parseFactor();
			}
			if (peek() === '(') {
				consume(); // '('
				var val = parseExpr();
				skipSpaces();
				if (peek() !== ')') throw new Error('Expected )');
				consume(); // ')'
				return val;
			}
			return parseNumber();
		}

		function parseTerm() {
			var left = parseFactor();
			skipSpaces();
			while (peek() === '*' || peek() === '/') {
				var op = consume();
				var right = parseFactor();
				if (op === '*') left *= right;
				else {
					if (right === 0) throw new Error('Division by zero');
					left /= right;
				}
				skipSpaces();
			}
			return left;
		}

		function parseExpr() {
			var left = parseTerm();
			skipSpaces();
			while (peek() === '+' || peek() === '-') {
				var op = consume();
				var right = parseTerm();
				if (op === '+') left += right;
				else left -= right;
				skipSpaces();
			}
			return left;
		}

		var result = parseExpr();
		skipSpaces();
		if (pos < src.length) throw new Error('Unexpected: ' + src[pos]);
		return result;
	}

	function calculate(expr) {
		try {
			var result = parse(expr);
			if (!isFinite(result)) return 'Error';
			// Round to avoid floating-point noise
			return String(Math.round(result * 1e10) / 1e10);
		} catch (e) {
			return 'Error';
		}
	}

	// ---- UI ----

	document.body.style.cssText = [
		'margin:0',
		'padding:0',
		'font-family:sans-serif',
		'display:flex',
		'align-items:center',
		'justify-content:center',
		'height:100vh',
		'background:#222',
	].join(';');

	var calc = document.createElement('div');
	calc.style.cssText = 'width:260px;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.5);';

	// Display
	var display = document.createElement('div');
	display.style.cssText = 'background:#111;padding:16px 20px;text-align:right;';

	var exprEl = document.createElement('div');
	exprEl.style.cssText = 'font-size:12px;color:#888;min-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';

	var resultEl = document.createElement('div');
	resultEl.style.cssText = 'font-size:36px;font-weight:300;color:#fff;min-height:48px;line-height:48px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
	resultEl.textContent = '0';

	display.appendChild(exprEl);
	display.appendChild(resultEl);

	// Buttons
	var LAYOUT = [
		['C', '(', ')', '/'],
		['7', '8', '9', '*'],
		['4', '5', '6', '-'],
		['1', '2', '3', '+'],
		['0', '.', '⌫', '='],
	];

	var btnGrid = document.createElement('div');
	btnGrid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);';

	var current = '';

	function updateDisplay() {
		exprEl.textContent = current || '';
		if (current === '') {
			resultEl.textContent = '0';
		} else {
			resultEl.textContent = calculate(current);
		}
	}

	LAYOUT.forEach(function (row) {
		row.forEach(function (label) {
			var btn = document.createElement('button');
			btn.textContent = label;
			btn.style.cssText = [
				'border:none',
				'padding:18px 0',
				'font-size:18px',
				'cursor:pointer',
				'background:' + (label === '=' ? '#f0a500' : ['C', '⌫'].includes(label) ? '#a5281b' : ['/', '*', '-', '+', '(', ')'].includes(label) ? '#444' : '#333'),
				'color:#fff',
				'transition:background 0.1s',
			].join(';');

			btn.addEventListener('click', function () {
				if (label === 'C') {
					current = '';
				} else if (label === '⌫') {
					current = current.slice(0, -1);
				} else if (label === '=') {
					var result = calculate(current);
					if (result !== 'Error') {
						exprEl.textContent = current + ' =';
						current = result;
						resultEl.textContent = result;
						return;
					}
				} else {
					current += label;
				}
				updateDisplay();
			});

			btnGrid.appendChild(btn);
		});
	});

	calc.appendChild(display);
	calc.appendChild(btnGrid);
	document.body.appendChild(calc);
}());
