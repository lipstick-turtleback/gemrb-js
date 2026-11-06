import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

// Real browser e2e: drives the actual viewer against a real KEY'd BG2 demo
// install served by scripts/dev-web.js (GRB_DEV_GAME mount), then reads pixels
// back out of the canvas — the only test that proves something is rendered.
//   npm run test:e2e
const PORT = Number(process.env.GRB_E2E_PORT ?? 8123);

// When npx playwright install cannot reach its CDN, run against a locally
// cached headless chromium if one exists (revisions are CDP-compatible).
const cached = [1254, 1243, 1228]
	.map((rev) =>
		path.join(
			os.homedir(),
			"Library/Caches/ms-playwright",
			`chromium_headless_shell-${rev}`,
			"chrome-headless-shell-mac-arm64",
			"chrome-headless-shell",
		),
	)
	.find((p) => existsSync(p));

export default defineConfig({
	testDir: "./e2e",
	timeout: 90_000, // decoding KEY'd areas in the browser is not millisecond-fast
	use: {
		baseURL: `http://127.0.0.1:${PORT}`,
		viewport: { width: 1280, height: 800 },
		screenshot: "only-on-failure",
		launchOptions: cached ? { executablePath: cached } : {},
	},
	webServer: {
		command: `node scripts/dev-web.js ${PORT}`,
		env: { GRB_DEV_GAME: "_blobs_/bg2-demo/game" },
		port: PORT,
		reuseExistingServer: !process.env.CI,
		timeout: 30_000,
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
