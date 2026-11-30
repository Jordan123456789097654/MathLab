import Chat from "../../components/Chat.jsx";

function getAccount() {
	try {
		const raw = localStorage.getItem("mathlabos-account-v1");
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}

export default function ChatApp({ windowId, props }) {
	const account = getAccount();
	return (
		<div className="os-app-chat" style={{ height: "100%", width: "100%", overflow: "hidden" }}>
			<Chat account={account} onSignIn={() => {}} />
		</div>
	);
}
