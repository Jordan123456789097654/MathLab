// StorageWatch – polls GET /api/files/usage and fires a one-per-session storage warning.
// Renders nothing. Place inside NotificationsProvider.
import { useEffect, useRef } from "react";
import { useNotifications } from "./Notifications.jsx";

const POLL_MS = 2 * 60 * 1000; // 2 minutes
const THRESHOLD = 0.85;

function formatBytes(bytes) {
	if (bytes >= 1024 * 1024 * 1024) {
		return (bytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
	}
	if (bytes >= 1024 * 1024) {
		return Math.round(bytes / (1024 * 1024)) + " MB";
	}
	return Math.round(bytes / 1024) + " KB";
}

export default function StorageWatch({ onOpenStorage }) {
	const { notify } = useNotifications();
	const notifiedRef = useRef(false);

	useEffect(() => {
		async function checkUsage() {
			try {
				const res = await fetch("/api/files/usage");
				if (!res.ok) return;
				const { used, pool } = await res.json();
				if (!pool) return;
				const ratio = used / pool;
				if (ratio >= THRESHOLD) {
					if (!notifiedRef.current) {
						notifiedRef.current = true;
						const leftBytes = pool - used;
						notify({
							title: "Storage is almost full",
							body: formatBytes(leftBytes) + " of storage remaining",
						});
					}
				} else {
					// reset so we can fire again if usage rises again later
					notifiedRef.current = false;
				}
			} catch {
				// ignore network errors silently
			}
		}

		checkUsage();
		const id = setInterval(checkUsage, POLL_MS);

		function onFocus() {
			checkUsage();
		}
		window.addEventListener("focus", onFocus);

		return () => {
			clearInterval(id);
			window.removeEventListener("focus", onFocus);
		};
	}, [notify]);

	return null;
}
