export default function Placeholder({ windowId, props }) {
	const title = props?.title ?? "App";
	const note = props?.note ?? "This app is coming soon.";

	return (
		<div
			className="os-placeholder"
			style={{
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				height: "100%",
				width: "100%",
				gap: 12,
				padding: 24,
				boxSizing: "border-box",
				textAlign: "center",
			}}
		>
			<div style={{ fontSize: "2.5rem" }}>🚧</div>
			<h2 style={{ margin: 0 }}>{title}</h2>
			<p style={{ margin: 0, opacity: 0.7, maxWidth: 320 }}>{note}</p>
		</div>
	);
}
