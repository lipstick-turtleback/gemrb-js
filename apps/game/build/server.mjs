#!/usr/bin/env node
// The development server: serves the page at the root, a real game folder read-only at /game/** when GRB_DEV_GAME is
// set, and tells open pages to reload after each build. It listens on this computer alone.
//
//   GRB_DEV_GAME=/path/to/bg2 node apps/game/build/server.mjs [port=8080]
//   then open http://127.0.0.1:8080/?game=/game   (auto-load)  or  /  (folder picker)
//
// SPDX-License-Identifier: GPL-2.0-or-later

import http from "node:http";
import { join, resolve } from "node:path";
import { findInside, sendFile, serveGameFiles } from "@gemrb-js/platform-web/game-files";
import esbuild from "esbuild";
import { buildSite, gameOptions, SITE_EXTRAS, SITE_FILES, SITE_SCRIPTS } from "./build-page.mjs";

const HOST = resolve(import.meta.dirname, "..");
const ROOT = resolve(HOST, "../..");
const GAME = process.env.GRB_DEV_GAME ? resolve(process.env.GRB_DEV_GAME) : null;
// Keep the installed site's worker on a separate origin from live reload and game mounts.
const preview = process.argv[2] === "--site";
const port = Number(preview ? (process.argv[3] ?? 4173) : (process.argv[2] ?? 8080));
const site = preview ? await buildSite() : null;

/** @type {Set<import("node:http").ServerResponse>} */
const sseClients = new Set();
const { promise: firstBuild, resolve: built } = Promise.withResolvers();

// Watch the host bundle; notify connected pages to reload after each successful rebuild.
const base = gameOptions({ dev: true });
const ctx = preview
	? null
	: await esbuild.context({
			...base,
			plugins: [
				{
					name: "live-reload",
					setup(build) {
						build.onEnd((result) => {
							built();
							if (result.errors.length) return;
							for (const res of sseClients) res.write("event: change\ndata: change\n\n");
						});
					},
				},
			],
		});
if (ctx) {
	await ctx.watch();
	await firstBuild; // a page opened before it would find no scripts
}

const answerForGame = serveGameFiles(GAME);

const server = http.createServer((req, res) => {
	const run = async () => {
		const url = new URL(req.url, "http://localhost");

		if (site) {
			const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
			if (![...SITE_SCRIPTS, "sw.js", ...SITE_FILES].includes(file)) {
				res.writeHead(404).end();
				return;
			}
			await sendFile(res, join(site, file), req);
			return;
		}

		// Live-reload SSE stream (the host page listens on /esbuild).
		if (url.pathname === "/esbuild") {
			res.writeHead(200, {
				"Content-Type": "text/event-stream",
				"Cache-Control": "no-cache",
				Connection: "keep-alive",
			});
			res.write("retry: 1000\n\n");
			sseClients.add(res);
			req.on("close", () => sseClients.delete(res));
			return;
		}

		if (await answerForGame(req, res)) return;

		// Everything else is the boot host (apps/game); "/" -> index.html.
		const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
		const extra = SITE_EXTRAS.get(rel); // of another package
		const abs = extra ? join(ROOT, extra) : await findInside(HOST, rel);
		await sendFile(res, abs, req);
	};
	run().catch((err) => {
		res.writeHead(500).end(String(err?.message ?? err));
	});
});

await new Promise((done) => server.listen(port, "127.0.0.1", done));
const address = `http://127.0.0.1:${server.address().port}/`; // port 0 takes a free one
console.log(`GemRB.js — ${address}`);
if (GAME && !preview) {
	console.log(`Open the mounted game at ${address}?game=/game`);
} else {
	console.log("Choose the folder containing chitin.key in the browser.");
}
console.log("Press Ctrl+C to stop the local server.");

process.on("SIGINT", () => {
	server.close();
	ctx?.dispose();
	process.exit(0);
});
