import { useState } from 'react';
import './devdocs.css';
import gettingStarted from '../docs/content/gettingStarted.js';
import appApiContent from '../docs/content/appApi.js';
import manifestContent from '../docs/content/manifest.js';
import publishingContent from '../docs/content/publishing.js';
import devModeContent from '../docs/content/devMode.js';

const DOCS = [
	{ id: 'gettingStarted', title: 'Getting Started', content: gettingStarted },
	{ id: 'appApi',         title: 'App API Reference', content: appApiContent },
	{ id: 'manifest',       title: 'Manifest Format',  content: manifestContent },
	{ id: 'publishing',     title: 'Publishing Guide', content: publishingContent },
	{ id: 'devMode',        title: 'Dev Mode',         content: devModeContent },
];

// ---------------------------------------------------------------------------
// Safe inline Markdown parser → React elements
// Handles: **bold**, *italic*, `code`, [text](https://...) links
// All link hrefs are validated to start with http:// or https://.
// No innerHTML anywhere.
// ---------------------------------------------------------------------------

function parseInline(text) {
	const parts = [];
	// Matches **bold**, *italic*, `code`, [text](url) in that precedence order.
	const re = /\*\*(.+?)\*\*|\*(.+?)\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
	let last = 0;
	let m;
	while ((m = re.exec(text)) !== null) {
		if (m.index > last) parts.push(text.slice(last, m.index));
		const k = m.index; // unique within this text string
		if (m[1] !== undefined) {
			parts.push(<strong key={k}>{m[1]}</strong>);
		} else if (m[2] !== undefined) {
			parts.push(<em key={k}>{m[2]}</em>);
		} else if (m[3] !== undefined) {
			parts.push(<code key={k} className="os-devdocs-ic">{m[3]}</code>);
		} else if (m[4] !== undefined && m[5] !== undefined) {
			// URL already validated by the regex (must start with http:// or https://)
			parts.push(
				<a key={k} href={m[5]} target="_blank" rel="noopener noreferrer" className="os-devdocs-link">
					{m[4]}
				</a>
			);
		}
		last = m.index + m[0].length;
	}
	if (last < text.length) parts.push(text.slice(last));
	return parts;
}

// ---------------------------------------------------------------------------
// Block-level Markdown renderer → array of React elements
// Handles: # h1, ## h2, ### h3, ``` code blocks, - / * lists,
//          1. ordered lists, --- hr, blank lines, paragraphs.
// Never uses innerHTML or dangerouslySetInnerHTML.
// ---------------------------------------------------------------------------

function renderMarkdown(md) {
	const lines = md.split('\n');
	const blocks = [];
	let i = 0;
	let bk = 0;

	while (i < lines.length) {
		const line = lines[i];

		// Fenced code block  ```lang … ```
		if (line.startsWith('```')) {
			const lang = line.slice(3).trim() || 'text';
			const codeLines = [];
			i++;
			while (i < lines.length && !lines[i].startsWith('```')) {
				codeLines.push(lines[i]);
				i++;
			}
			i++; // consume closing ```
			blocks.push(
				<pre key={bk++} className="os-devdocs-codeblock">
					<code className={'os-devdocs-code os-devdocs-code--' + lang}>
						{codeLines.join('\n')}
					</code>
				</pre>
			);
			continue;
		}

		// Headings
		if (line.startsWith('### ')) {
			blocks.push(<h3 key={bk++} className="os-devdocs-h3">{parseInline(line.slice(4))}</h3>);
			i++;
			continue;
		}
		if (line.startsWith('## ')) {
			blocks.push(<h2 key={bk++} className="os-devdocs-h2">{parseInline(line.slice(3))}</h2>);
			i++;
			continue;
		}
		if (line.startsWith('# ')) {
			blocks.push(<h1 key={bk++} className="os-devdocs-h1">{parseInline(line.slice(2))}</h1>);
			i++;
			continue;
		}

		// Horizontal rule
		if (line.trim() === '---') {
			blocks.push(<hr key={bk++} className="os-devdocs-hr" />);
			i++;
			continue;
		}

		// Blank line — skip
		if (line.trim() === '') {
			i++;
			continue;
		}

		// Unordered list  - item  or  * item
		if (/^[-*] /.test(line)) {
			const items = [];
			let lk = 0;
			while (i < lines.length && /^[-*] /.test(lines[i])) {
				items.push(<li key={lk++}>{parseInline(lines[i].slice(2))}</li>);
				i++;
			}
			blocks.push(<ul key={bk++} className="os-devdocs-ul">{items}</ul>);
			continue;
		}

		// Ordered list  1. item
		if (/^\d+\. /.test(line)) {
			const items = [];
			let lk = 0;
			while (i < lines.length && /^\d+\. /.test(lines[i])) {
				items.push(<li key={lk++}>{parseInline(lines[i].replace(/^\d+\. /, ''))}</li>);
				i++;
			}
			blocks.push(<ol key={bk++} className="os-devdocs-ol">{items}</ol>);
			continue;
		}

		// Paragraph — collect consecutive non-block lines
		const paraLines = [];
		while (
			i < lines.length &&
			lines[i].trim() !== '' &&
			!lines[i].startsWith('#') &&
			!lines[i].startsWith('```') &&
			!/^[-*] /.test(lines[i]) &&
			!/^\d+\. /.test(lines[i]) &&
			lines[i].trim() !== '---'
		) {
			paraLines.push(lines[i]);
			i++;
		}
		if (paraLines.length > 0) {
			blocks.push(
				<p key={bk++} className="os-devdocs-p">
					{parseInline(paraLines.join(' '))}
				</p>
			);
		}
	}

	return blocks;
}

// ---------------------------------------------------------------------------
// DevDocsApp component
// ---------------------------------------------------------------------------

export default function DevDocsApp({ windowId, props }) {
	const [activeId, setActiveId] = useState('gettingStarted');
	const doc = DOCS.find(d => d.id === activeId) ?? DOCS[0];

	return (
		<div className="os-devdocs">
			<aside className="os-devdocs-sidebar">
				<div className="os-devdocs-sidebar-header">Developer Docs</div>
				{DOCS.map(d => (
					<button
						key={d.id}
						className={'os-devdocs-nav-btn' + (d.id === activeId ? ' os-devdocs-nav-btn--active' : '')}
						onClick={() => setActiveId(d.id)}
					>
						{d.title}
					</button>
				))}
			</aside>
			<main className="os-devdocs-main" key={activeId}>
				{renderMarkdown(doc.content)}
			</main>
		</div>
	);
}
