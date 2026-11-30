import DirectMessages from "../../components/DirectMessages.jsx";

function getAccount() {
	try {
		const raw = localStorage.getItem("mathlabos-account-v1");
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}

export default function MessagesApp({ windowId, props }) {
	const account = getAccount();
	return (
		<div className="os-app-messages" style={{ height: "100%", width: "100%", overflow: "hidden" }}>
			<DirectMessages account={account} />
		</div>
	);
}
