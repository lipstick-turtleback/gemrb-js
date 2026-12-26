#!/usr/bin/env node
// GemRB.js web server — recreated from zero (the old scripts/dev-web.js lived in the
// deleted _archive_/scripts/, last in 26dbfabf). Serves the engine-driven boot host (apps/game) at the root, mounts
// a real game folder read-only at /game/** when GRB_DEV_GAME is set, and watches the
// esbuild bundle with a live-reload SSE stream. Loopback-only dev tool, not a LAN server.
//
//   GRB_DEV_GAME=/path/to/bg2 node scripts/server.mjs [port=8080]
//   then open http://127.0.0.1:8080/?game=/game   (auto-load)  or  /  (folder picker)
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import http from "node:http";
import { extname, join, resolve, sep } from "node:path";
import esbuild from "esbuild";
import { buildSite, gameOptions, SITE_EXTRAS, SITE_FILES, SITE_SCRIPTS } from "./build-web.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const HOST = join(ROOT, "apps", "game");
const GAME = process.env.GRB_DEV_GAME ? resolve(process.env.GRB_DEV_GAME) : null;
// Keep the installed site's worker on a separate origin from live reload and game mounts.
const preview = process.argv[2] === "--site";
const port = Number(preview ? (process.argv[3] ?? 4173) : (process.argv[2] ?? 8080));
const site = preview ? await buildSite() : null;

/** @type {Set<import("node:http").ServerResponse>} */
const sseClients = new Set();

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
							if (result.errors.length) return;
							for (const res of sseClients) res.write("event: change\ndata: change\n\n");
						});
					},
				},
			],
		});
await ctx?.watch();

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".map": "application/json; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".png": "image/png",
	".jpg": "image/jpeg",
	".gif": "image/gif",
	".svg": "image/svg+xml",
	".json": "application/json; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".2da": "text/plain; charset=utf-8",
	".ids": "text/plain; charset=utf-8",
	".tlk": "application/octet-stream",
	".key": "application/octet-stream",
	".bif": "application/octet-stream",
	".wbm": "video/webm",
	".wav": "audio/wav",
	".ogg": "audio/ogg",
	".mp3": "audio/mpeg",
};

/**
 * Case-insensitive, traversal-guarded path resolution under `root`. Game installs mix
 * file case while engine resrefs are upper-case, so each segment is matched by lowercase.
 * Returns an absolute path or null (missing / escapes root).
 */
async function resolveCase(root, rel) {
	let cur = root;
	for (const part of rel.split("/")) {
		if (!part || part === ".") continue;
		if (part === "..") return null;
		let entries;
		try {
			entries = await readdir(cur);
		} catch {
			return null;
		}
		const match = entries.find((e) => e.toLowerCase() === part.toLowerCase());
		if (!match) return null;
		cur = join(cur, match);
	}
	if (cur !== root && !cur.startsWith(root + sep)) return null;
	return cur;
}

async function sendFile(res, abs, method, range = null) {
	let st;
	try {
		st = await stat(abs);
	} catch {
		res.writeHead(404).end();
		return;
	}
	if (st.isDirectory()) {
		res.writeHead(404).end();
		return;
	}
	const type = MIME[extname(abs).toLowerCase()] ?? "application/octet-stream";
	const m = /^bytes=(\d+)-(\d*)$/.exec(range ?? "");
	if (m && method !== "HEAD") {
		const start = Number(m[1]);
		const end = Math.min(m[2] === "" ? st.size - 1 : Number(m[2]), st.size - 1);
		if (start > end) {
			res.writeHead(416, { "Content-Range": `bytes */${st.size}` }).end();
			return;
		}
		res.writeHead(206, {
			"Content-Type": type,
			"Content-Length": end - start + 1,
			"Content-Range": `bytes ${start}-${end}/${st.size}`,
			"Accept-Ranges": "bytes",
		});
		createReadStream(abs, { start, end }).pipe(res);
		return;
	}
	res.writeHead(200, {
		"Accept-Ranges": "bytes",
		"Content-Type": type,
		"Content-Length": st.size,
		"Cache-Control": "no-cache",
	});
	if (method === "HEAD") {
		res.end();
		return;
	}
	createReadStream(abs).pipe(res);
}

const server = http.createServer((req, res) => {
	const run = async () => {
		const url = new URL(req.url, `http://127.0.0.1:${port}`);

		if (site) {
			const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
			if (![...SITE_SCRIPTS, "sw.js", ...SITE_FILES].includes(file)) {
				res.writeHead(404).end();
				return;
			}
			await sendFile(res, join(site, file), req.method);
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

		// Read-only game-data mount (only when GRB_DEV_GAME is set).
		if (url.pathname.startsWith("/game/")) {
			if (!GAME) {
				res.writeHead(404).end("game mount disabled (set GRB_DEV_GAME)");
				return;
			}
			// Directory listing for HttpFilesystem.list() (game mount only).
			if (url.pathname === "/game/-/ls") {
				const dir = url.searchParams.get("dir") ?? "";
				const abs = await resolveCase(GAME, dir);
				let entries = [];
				if (abs) {
					try {
						entries = await readdir(abs);
						// long=1: [{name, dir, size, mtimeMs}] for the synchronous filesystem.
						if (url.searchParams.get("long") === "1") {
							entries = await Promise.all(
								entries.map(async (name) => {
									const st = await stat(join(abs, name)).catch(() => null);
									return {
										name,
										dir: Boolean(st?.isDirectory()),
										size: st?.size ?? 0,
										mtimeMs: st?.mtimeMs ?? null,
									};
								}),
							);
						}
					} catch {
						entries = [];
					}
				}
				const body = JSON.stringify(entries);
				res.writeHead(200, {
					"Content-Type": "application/json; charset=utf-8",
					"Content-Length": Buffer.byteLength(body),
				});
				res.end(body);
				return;
			}
			let rel;
			try {
				rel = decodeURIComponent(url.pathname.slice("/game/".length));
			} catch {
				res.writeHead(400).end();
				return;
			}
			const abs = rel.includes("\\") || rel.includes("\0") ? null : await resolveCase(GAME, rel);
			if (!abs) {
				res.writeHead(404).end();
				return;
			}
			await sendFile(res, abs, req.method, req.headers.range);
			return;
		}

		// Everything else is the boot host (apps/game); "/" -> index.html.
		const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
		const extra = SITE_EXTRAS.get(rel); // of another package
		const abs = extra ? join(ROOT, extra) : await resolveCase(HOST, rel);
		if (!abs) {
			res.writeHead(404).end();
			return;
		}
		await sendFile(res, abs, req.method);
	};
	run().catch((err) => {
		res.writeHead(500).end(String(err?.message ?? err));
	});
});

await new Promise((done) => server.listen(port, "127.0.0.1", done));
console.log(`GemRB.js — http://127.0.0.1:${port}/`);
if (GAME && !preview) {
	console.log(`Open the mounted game at http://127.0.0.1:${port}/?game=/game`);
} else {
	console.log("Choose the folder containing chitin.key in the browser.");
}
console.log("Press Ctrl+C to stop the local server.");

process.on("SIGINT", () => {
	server.close();
	ctx?.dispose();
	process.exit(0);
});
