// Stop accepting requests before closing storage. Bound shutdown for open sockets.
export function installShutdownHandlers({ server, store, logError }) {
	let stopping = false;
	async function stop(code) {
		if (stopping) return;
		stopping = true;
		const deadline = setTimeout(() => process.exit(1), 10_000);
		deadline.unref();
		try {
			await new Promise((resolve) => server.close(resolve));
			await store.flush();
		} catch (error) {
			code = 1;
			logError(error, "shutdown");
		} finally {
			try { await store.close(); } catch (error) { code = 1; logError(error, "shutdown"); }
			clearTimeout(deadline);
			process.exit(code);
		}
	}
	for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => { void stop(0); });
	process.once("uncaughtException", (error) => { logError(error, "uncaughtException"); void stop(1); });
	process.once("unhandledRejection", (reason) => {
		logError(reason instanceof Error ? reason : new Error(String(reason)), "unhandledRejection");
		void stop(1);
	});
}
