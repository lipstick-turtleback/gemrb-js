#!/usr/bin/env node

// Dev server: esbuild watch + bundle, plus a loopback static server for
// apps/web. Game data is served only when GRB_DEV_GAME points at a game root
// (mounted read-only at /game/**, case-insensitive resolution, traversal
// guarded); that mount powers the browser host's `?game=/game` mode used by
// the e2e tests. Without the env var nothing outside apps/web is ever served.
//
//   GRB_DEV_GAME=/path/to/game node scripts/dev-web.js [port=8080]
// SPDX-License-Identifier: GPL-2.0-or-later

import { readdir, readFile, stat } from "node:fs/promises";
import http from "node:http";
import { extname, join, resolve } from "node:path";

import esbuild from "esbuild";
import { gameOptions, webOptions } from "./build-web.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const WEB = join(ROOT, "apps", "web");
const GAME_HOST = join(ROOT, "apps", "game");
const port = Number(process.argv[2] ?? 8080);
const GAME = process.env.GRB_DEV_GAME ? resolve(process.env.GRB_DEV_GAME) : null;

/** @type {Set<import("node:http").ServerResponse>} */
const sseClients = new Set();

const base = webOptions({ dev: true });
const ctx = await esbuild.context({
	...base,
	plugins: [
		...base.plugins,
		{
			// Tells apps/web (EventSource on /esbuild) to reload after each rebuild.
			name: "live-reload",
			setup(build) {
				build.onEnd((result) => {
					if (result.errors.length) return;
					for (const res of sseClients) res.write("event: change\ndata: change\n\n");
				});
			},
		},
	],
});
await ctx.watch(); // keeps dist/main.js up to date
const gameCtx = await esbuild.context(gameOptions({ dev: true }));
await gameCtx.watch(); // keeps apps/game/dist/main.js up to date (boot host)

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".map": "application/json; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".png": "image/png",
	".json": "application/json; charset=utf-8",
};

/** @type {Map<string, Map<string, string>>} dirAbs → lowerName → actual name */
const listings = new Map();

/** Cached, case-insensitive directory listing. */
async function listing(dirAbs) {
	let map = listings.get(dirAbs);
	if (!map) {
		map = new Map();
		for (const name of await readdir(dirAbs)) map.set(name.toLowerCase(), name);
		listings.set(dirAbs, map);
	}
	return map;
}

/** Uncached listing: apps/web/dist is written by esbuild and may appear later. */
async function freshListing(dirAbs) {
	const map = new Map();
	for (const name of await readdir(dirAbs)) map.set(name.toLowerCase(), name);
	return map;
}

/**
 * Resolve a POSIX relative path case-insensitively under `rootAbs`.
 * @returns {Promise<string|null>} absolute path, or null when any part misses
 */
async function resolveCase(rootAbs, relPosix, { cache }) {
	const parts = decodeURIComponent(relPosix).split("/").filter(Boolean);
	let dir = rootAbs;
	for (let i = 0; i < parts.length; i++) {
		if (parts[i] === "..") return null; // traversal guard
		const actual = (cache ? await listing(dir) : await freshListing(dir)).get(
			parts[i].toLowerCase(),
		);
		if (actual === undefined) return null;
		dir = join(dir, actual);
	}
	return dir;
}

/**
 * Serve one file: Content-Length + type, or 404. Directories answer 200 with
 * an empty body so HEAD-based exists() on a game subdirectory works.
 * HEAD gets headers only.
 * @param {import("node:http").ServerResponse} res
 */
async function sendFile(res, absPath, method) {
	let data;
	try {
		const st = await stat(absPath);
		if (st.isDirectory()) {
			data = Buffer.alloc(0);
		} else {
			data = await readFile(absPath);
		}
	} catch {
		res.writeHead(404).end();
		return;
	}
	const headers = {
		"content-type": MIME[extname(absPath).toLowerCase()] ?? "application/octet-stream",
		"content-length": String(data.length),
		"cache-control": "no-store", // dev tool: always the freshest build
	};
	if (method === "HEAD") {
		res.writeHead(200, headers).end();
		return;
	}
	res.writeHead(200, headers).end(data);
}

const server = http.createServer((req, res) => {
	const url = new URL(req.url ?? "/", "http://localhost");
	const run = async () => {
		if (req.method !== "GET" && req.method !== "HEAD") {
			res.writeHead(405).end();
			return;
		}
		if (url.pathname === "/esbuild") {
			// SSE stream matching esbuild's serve API: live-reload client in apps/web.
			res.writeHead(200, {
				"content-type": "text/event-stream",
				"cache-control": "no-store",
				connection: "keep-alive",
			});
			res.write(": open\n\n");
			sseClients.add(res);
			res.on("close", () => sseClients.delete(res));
			return;
		}
		if (url.pathname === "/-/ls") {
			// Directory listing for HttpFilesystem.list() — game mount only.
			if (!GAME) {
				res.writeHead(404).end("game mount disabled");
				return;
			}
			const dir = url.searchParams.get("dir") ?? "";
			const abs = await resolveCase(GAME, dir, { cache: true });
			const entries = abs ? await readdir(abs) : [];
			const body = Buffer.from(JSON.stringify(entries));
			res
				.writeHead(200, {
					"content-type": "application/json",
					"content-length": String(body.length),
				})
				.end(body);
			return;
		}
		if (url.pathname.startsWith("/game/")) {
			if (!GAME) {
				res.writeHead(404).end("game mount disabled");
				return;
			}
			const abs = await resolveCase(GAME, url.pathname.slice("/game/".length), { cache: true });
			if (!abs) {
				res.writeHead(404).end();
				return;
			}
			await sendFile(res, abs, req.method);
			return;
		}
		if (url.pathname === "/boot" || url.pathname.startsWith("/boot/")) {
			const rel =
				url.pathname === "/boot" || url.pathname === "/boot/"
					? "index.html"
					: url.pathname.slice("/boot/".length);
			const abs = await resolveCase(GAME_HOST, rel, { cache: false });
			if (!abs) {
				res.writeHead(404).end();
				return;
			}
			await sendFile(res, abs, req.method);
			return;
		}
		const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
		const abs = await resolveCase(WEB, rel, { cache: false });
		if (!abs) {
			res.writeHead(404).end();
			return;
		}
		await sendFile(res, abs, req.method);
	};
	run().catch((err) => {
		res.writeHead(500).end(String(err.message ?? err));
	});
});

// host: 127.0.0.1 only — this is a loopback dev tool, not a LAN server.
await new Promise((done) => server.listen(port, "127.0.0.1", done));

console.log(`GemRB.js web host: http://127.0.0.1:${port}/ (watch)`);
console.log(`GemRB.js boot host: http://127.0.0.1:${port}/boot (engine boot + render)`);
if (GAME) console.log(`game mount: /game/** ← ${GAME}`);

process.on("SIGINT", () => {
	server.close();
	ctx.dispose();
	gameCtx.dispose();
	process.exit(0);
});
