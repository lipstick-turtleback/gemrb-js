#!/usr/bin/env node
// Shared web-host build config (CLI + importable). `npm run build:web` and
// `npm run watch:web` run this file; scripts/dev-web.js imports webOptions()
// so the dev server and the CLI can never drift (entries, defines, JSX, scss).
//   node scripts/build-web.mjs [--watch] [--dev]
// NOTE: the CLI writes the RELEASE define (__GRB_DEV__=false) into the same
// dist/ the dev server serves. If `npm run dev` is running, restart it after
// a CLI build (or let Playwright start its own server) so pages get the dev
// bundle again — the dev server only rebuilds on source changes.
// SPDX-License-Identifier: GPL-2.0-or-later

import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import { scssPlugin } from "./esbuild-scss.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const WEB = join(ROOT, "apps", "web");

/** @param {{ dev?: boolean }} [opts] */
export function webOptions({ dev = false } = {}) {
	return {
		entryPoints: [
			join(WEB, "main.js"),
			join(WEB, "anim-harness.js"),
			join(WEB, "scripts-harness.js"),
			join(WEB, "dlg-harness.js"),
			{
				in: fileURLToPath(import.meta.resolve("@grb/platform-web/pathfinder-worker-entry")),
				out: "pathfinder-worker",
			},
		],
		bundle: true,
		format: "esm",
		sourcemap: true,
		outdir: join(WEB, "dist"),
		target: "es2022",
		jsx: "automatic",
		jsxImportSource: "preact",
		define: { __GRB_DEV__: dev ? "true" : "false" },
		plugins: [scssPlugin],
	};
}

// The boot host (docs/engine/boot-plan.md): a minimal engine-driven host, no Preact/scss.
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

// CLI mode only when executed directly (dev-web.js imports this module).
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
	const watch = process.argv.includes("--watch");
	const dev = process.argv.includes("--dev");
	if (watch) {
		const ctx = await esbuild.context(webOptions({ dev }));
		await ctx.watch();
		const gctx = await esbuild.context(gameOptions({ dev }));
		await gctx.watch();
		console.log("grb web build: watching (web + game)");
	} else {
		await esbuild.build(webOptions({ dev }));
		await esbuild.build(gameOptions({ dev }));
	}
}
