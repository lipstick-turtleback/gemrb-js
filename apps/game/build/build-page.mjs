#!/usr/bin/env node
// Bundles the page and its harness pages with esbuild: `npm run build:web`, `npm run watch:web`, and `npm run build:site`
// for a web host. The development server (server.mjs) takes its options from here.
//   node apps/game/build/build-page.mjs [--watch] [--dev]
//   node apps/game/build/build-page.mjs --site    the page for a web host, in dist/site (vercel.json)
// SPDX-License-Identifier: GPL-2.0-or-later

import { createHash } from "node:crypto";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const GAME = resolve(import.meta.dirname, "..");
const ROOT = resolve(GAME, "../..");
/** The scripts of the game page: its own, and those of its other threads, which it expects beside it: one enlarges pictures, one mixes sound, two find ways. */
const PAGE_SCRIPTS = [
	{ out: "main", in: join(GAME, "main.js") },
	{
		out: "scale-worker",
		in: fileURLToPath(import.meta.resolve("@gemrb-js/finer-pictures/worker")),
	},
	{
		out: "sound-thread",
		in: fileURLToPath(import.meta.resolve("@gemrb-js/platform-web/sound-thread")),
	},
	{
		out: "path-worker",
		in: fileURLToPath(import.meta.resolve("@gemrb-js/platform-web/pathfinder-worker-entry")),
	},
];
export const SITE_SCRIPTS = PAGE_SCRIPTS.map(({ out }) => `dist/${out}.js`);

/** @param {{ dev?: boolean }} [opts] */
export function gameOptions({ dev = false } = {}) {
	return {
		entryPoints: [
			...PAGE_SCRIPTS,
			// Minimal Preact test harnesses (owner: isolated mechanics/asset testing before the
			// real game UI — no background scripts/ticks). Each has a sibling .html page.
			join(GAME, "harness", "sprites.jsx"),
			join(GAME, "harness", "icons.jsx"),
			join(GAME, "harness", "sound.jsx"),
			join(GAME, "harness", "combat.jsx"),
			join(GAME, "harness", "inventory.jsx"),
			join(GAME, "harness", "dialog.jsx"),
			join(GAME, "harness", "charbuilder.jsx"),
			join(GAME, "harness", "chu.js"),
		],
		bundle: true,
		format: "esm",
		sourcemap: true,
		outdir: join(GAME, "dist"),
		outbase: GAME,
		target: "es2022",
		jsx: "automatic",
		jsxImportSource: "preact",
		define: { __GRB_DEV__: dev ? "true" : "false", "import.meta.GRB_SITE": "false" },
	};
}

/** The game page alone, for a web host: no test pages, no source maps, about a third of the size. */
export function siteOptions(outdir) {
	return {
		...gameOptions(),
		define: { __GRB_DEV__: "false", "import.meta.GRB_SITE": "true" },
		entryPoints: PAGE_SCRIPTS,
		sourcemap: false,
		minifyWhitespace: true,
		minifySyntax: true,
		legalComments: "inline",
		outdir: join(outdir, "dist"),
	};
}
/** What the page needs besides its script. Everything else in the repository stays off the web. */
const manifest = "manifest.webmanifest";
const { icons } = JSON.parse(readFileSync(join(GAME, manifest), "utf8"));
/** The pictures of the welcome screen. The manifest names eight of them for the browser's install dialog. */
export const previewsOf = (html) =>
	[...html.matchAll(/<img src="\.\/(previews\/[^"]+)"/g)].map((match) => match[1]);
export const SITE_FILES = [
	"index.html",
	"styles/base.css",
	"styles/bar.css",
	"styles/stage.css",
	"styles/welcome.css",
	"styles/library.css",
	"styles/dialogs.css",
	"styles/debug.css",
	"gem.svg",
	"dusk.svg",
	"social.jpg",
	manifest,
	"apple-touch-icon.png",
	...icons.map(({ src }) => src.slice(2)),
	...previewsOf(readFileSync(join(GAME, "index.html"), "utf8")),
];
/**
 * Fetched only when they are needed, so not a part of what works without a network connection: the numbers of the networks, by address.
 * They belong to packages; the addresses never change, since installed pages ask for them.
 */
export const SITE_EXTRAS = new Map([
	[
		"networks/real-esrgan-general-x4v3.bin",
		"packages/upscalers/networks/real-esrgan-general-x4v3.bin",
	],
	["networks/LICENSE.txt", "packages/upscalers/networks/LICENSE.txt"],
	["networks/shadow-finder.bin", "packages/shadow-finder/networks/shadow-finder.bin"],
]);

/** A new worker and cache for any change to the page, its bundle or the worker itself. */
export function siteWorker(read) {
	const source = readFileSync(join(GAME, "service-worker.js"), "utf8");
	const assets = {};
	for (const file of [...SITE_FILES, ...SITE_SCRIPTS]) {
		if (file === "social.jpg") continue; // link previews only
		assets[file] = `sha256-${createHash("sha256").update(read(file)).digest("base64")}`;
	}
	const version = createHash("sha256").update(source).update(JSON.stringify(assets)).digest("hex");
	return `self.shell = ${JSON.stringify({ version, assets })};\n${source}`;
}

export async function buildSite() {
	const out = join(ROOT, "dist", "site");
	rmSync(out, { recursive: true, force: true });
	await esbuild.build(siteOptions(out));
	for (const file of SITE_FILES) cpSync(join(GAME, file), join(out, file));
	for (const [address, file] of SITE_EXTRAS) cpSync(join(ROOT, file), join(out, address));
	writeFileSync(
		join(out, "sw.js"),
		siteWorker((file) => readFileSync(join(out, file))),
	);
	return out;
}

// CLI mode only when executed directly (server.mjs imports this module).
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
	const watch = process.argv.includes("--watch");
	const dev = process.argv.includes("--dev");
	if (process.argv.includes("--site")) {
		const out = await buildSite();
		console.log(`GemRB.js site: ${out}`);
	} else if (watch) {
		const ctx = await esbuild.context(gameOptions({ dev }));
		await ctx.watch();
		console.log("GemRB.js web build: watching apps/game");
	} else {
		await esbuild.build(gameOptions({ dev }));
	}
}
