import { useEffect, useRef } from "react";

// BrowserApp — renders the classic MathLab browser in an iframe pointing at the
// app's own origin ("/"). The proxy's service worker may not run inside a nested
// frame, so scramjet-proxied requests initiated from within this iframe may not
// be intercepted. This is a known limitation of same-origin iframe embedding.

export default function BrowserApp({ windowId, props }) {
	const iframeRef = useRef(null);
	const initialUrlRef = useRef(props?.url || "");
	const src = initialUrlRef.current
		? `/?embed=browser&url=${encodeURIComponent(initialUrlRef.current)}`
		: "/?embed=browser";

	useEffect(() => {
		if (!props?.url) return;
		try {
			iframeRef.current?.contentWindow?.postMessage({ type: "mathlab-open-url", url: props.url }, "*");
		} catch {}
	}, [props?.url]);

	return (
		<div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", minHeight: 0, minWidth: 0, overflow: "hidden" }}>
			<iframe
				ref={iframeRef}
				title="Browser"
				src={src}
				sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-downloads allow-modals"
				style={{ flex: "1 1 auto", minHeight: 0, minWidth: 0, border: "none", width: "100%", height: "100%", display: "block" }}
			/>
		</div>
	);
}
