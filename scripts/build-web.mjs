#!/usr/bin/env node
// Web build for the boot host (apps/game) — recreated from zero after archiving the old
// apps/web UI (_archive_/web-ui). esbuild bundles the engine-driven host; plain ESM, no
// JSX/scss. `npm run build:web` / `npm run watch:web` run this file; scripts/server.mjs
// imports gameOptions() so the dev server and CLI build never drift.
//   node scripts/build-web.mjs [--watch] [--dev]
// SPDX-License-Identifier: GPL-2.0-or-later

import { join, resolve } from "node:path";
import esbuild from "esbuild";

const ROOT = resolve(import.meta.dirname, "..");
const GAME = join(ROOT, "apps", "game");

/** @param {{ dev?: boolean }} [opts] */
export function gameOptions({ dev = false } = {}) {
	return {
		entryPoints: [join(GAME, "main.js")],
		bundle: true,
		format: "esm",
		sourcemap: true,
		outdir: join(GAME, "dist"),
		target: "es2022",
		define: { __GRB_DEV__: dev ? "true" : "false" },
	};
}

// CLI mode only when executed directly (server.mjs imports this module).
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
	const watch = process.argv.includes("--watch");
	const dev = process.argv.includes("--dev");
	if (watch) {
		const ctx = await esbuild.context(gameOptions({ dev }));
		await ctx.watch();
		console.log("grb web build: watching apps/game");
	} else {
		await esbuild.build(gameOptions({ dev }));
	}
}
