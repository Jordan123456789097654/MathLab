// Shell utility: capture one frame from the screen and return a PNG Blob.
// The shell can call captureFrame() for a keyboard shortcut.
// Stops all media tracks immediately after the frame is drawn.

export async function captureFrame() {
	if (!navigator.mediaDevices?.getDisplayMedia) {
		throw new Error("getDisplayMedia is not supported in this browser.");
	}

	const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });

	try {
		const track = stream.getVideoTracks()[0];
		if (!track) throw new Error("No video track returned by getDisplayMedia.");

		const settings = track.getSettings();
		const w = settings.width || 1280;
		const h = settings.height || 720;

		// Render one frame via a detached <video> element
		const video = document.createElement("video");
		video.muted = true;
		video.srcObject = stream;

		await new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error("Video load timed out.")), 10000);
			video.onloadedmetadata = () => {
				clearTimeout(timer);
				video.play().then(resolve).catch(reject);
			};
			video.onerror = () => {
				clearTimeout(timer);
				reject(new Error("Video element error."));
			};
		});

		// Wait two animation frames so the compositor has painted at least one video frame
		await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

		const canvas = document.createElement("canvas");
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext("2d");
		ctx.drawImage(video, 0, 0, w, h);

		video.pause();
		video.srcObject = null;

		return await new Promise((resolve, reject) => {
			canvas.toBlob(blob => {
				if (blob) resolve(blob);
				else reject(new Error("canvas.toBlob returned null."));
			}, "image/png");
		});
	} finally {
		stream.getTracks().forEach(t => t.stop());
	}
}
