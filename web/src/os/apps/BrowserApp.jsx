// BrowserApp — renders the classic MathLab browser in an iframe pointing at the
// app's own origin ("/"). The proxy's service worker may not run inside a nested
// frame, so scramjet-proxied requests initiated from within this iframe may not
// be intercepted. This is a known limitation of same-origin iframe embedding.

export default function BrowserApp({ windowId, props }) {
	return (
		<div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%" }}>
			<div style={{ padding: "4px 8px", fontSize: "0.75rem", opacity: 0.7, flexShrink: 0 }}>
				The browser runs as its own app inside MathLabOS.
			</div>
			<iframe
				title="Browser"
				src="/?embed=browser"
				sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-downloads"
				style={{ flex: 1, border: "none", width: "100%", display: "block" }}
			/>
		</div>
	);
}
