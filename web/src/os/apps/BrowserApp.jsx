// BrowserApp — renders the classic MathLab browser in an iframe pointing at the
// app's own origin ("/"). The proxy's service worker may not run inside a nested
// frame, so scramjet-proxied requests initiated from within this iframe may not
// be intercepted. This is a known limitation of same-origin iframe embedding.

export default function BrowserApp({ windowId, props }) {
	return (
		<div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", minHeight: 0, minWidth: 0, overflow: "hidden" }}>
			<iframe
				title="Browser"
				src="/?embed=browser"
				sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-downloads allow-modals"
				style={{ flex: "1 1 auto", minHeight: 0, minWidth: 0, border: "none", width: "100%", height: "100%", display: "block" }}
			/>
		</div>
	);
}
