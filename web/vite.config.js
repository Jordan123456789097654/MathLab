import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The React app is the main app at /. The build goes into ../public. The classic version is kept at /classic.html.
export default defineConfig({
	base: "/",
	plugins: [react()],
	build: {
		outDir: "../public",
		emptyOutDir: false,
		rollupOptions: {
			output: {
				manualChunks: {
					vendor: ["react", "react-dom"],
				},
			},
		},
	},
});
