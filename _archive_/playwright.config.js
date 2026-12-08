// SPDX-License-Identifier: GPL-2.0-or-later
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
	// Round 233: 90s fit the serial run with full CPU per test; with 5
	// concurrent KEY-decode-heavy boots a 20s test can stretch past 90s when
	// the box also runs a browser GUI (observed: 12 timeout-flakes at once on
	// a loaded machine, every one green solo). 150s absorbs ~7x slowdown.
	timeout: 150_000,
	// Round 233: the old serial default ran viewer.spec.js's ~90 tests in one
	// worker (~7–9 min). Tests are independent (fresh page + fresh context per
	// test, boot via URL params), so file-level and in-file parallelism are
	// safe; 10 cores → 5 workers by default. Pre-commit gate is the @smoke
	// subset (`npm run test:e2e:smoke`); the full suite runs periodically and
	// before pushes (AGENTS.md rule 8).
	fullyParallel: true,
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
