import Chat from "../../components/Chat.jsx";

function getAccountName() {
	try {
		const raw = localStorage.getItem("mathlabos-account-v1");
		if (!raw) return null;
		const parsed = JSON.parse(raw);
		return typeof parsed === "string" ? parsed : (parsed?.username ?? null);
	} catch {
		return null;
	}
}

export default function ChatApp({ windowId, props }) {
	const account = getAccountName();
	return (
		<div className="os-app-chat" style={{ height: "100%", width: "100%", overflow: "hidden" }}>
			<Chat account={account} onSignIn={() => {}} />
		</div>
	);
}
