#!/usr/bin/env node

// Minimal web dev server: esbuild watch-mode bundling + a tiny static server
// for apps/web (esbuild's JS API has servedir; its CLI cannot bind a host).
//   node scripts/dev-web.js [port=8080]
// SPDX-License-Identifier: GPL-2.0-or-later

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

import esbuild from "esbuild";

const ROOT = resolve(import.meta.dirname, "..");
const WEB = join(ROOT, "apps", "web");
const PORT = Number(process.argv[2] ?? 8080);

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".map": "application/json",
	".css": "text/css; charset=utf-8",
	".json": "application/json",
	".png": "image/png",
	".svg": "image/svg+xml",
	".ico": "image/x-icon",
};

const ctx = await esbuild.context({
	entryPoints: [join(WEB, "main.js")],
	bundle: true,
	format: "esm",
	sourcemap: true,
	outfile: join(WEB, "dist", "main.js"),
	target: "es2022",
});
await ctx.watch();

const server = createServer(async (req, res) => {
	let path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
	if (path === "/") path = "/index.html";
	const file = normalize(join(WEB, path));
	if (!file.startsWith(WEB)) {
		res.writeHead(403).end("forbidden");
		return;
	}
	try {
		const body = await readFile(file);
		res.writeHead(200, {
			"content-type": MIME[extname(file).toLowerCase()] ?? "application/octet-stream",
			"cache-control": "no-cache",
		});
		res.end(body);
	} catch {
		res.writeHead(404).end("not found");
	}
});

server.listen(PORT, "127.0.0.1", () => {
	console.log(`GemRB.js web host: http://127.0.0.1:${PORT}/ (esbuild watching, Ctrl-C to stop)`);
});

process.on("SIGINT", () => {
	ctx.dispose();
	server.close();
	process.exit(0);
});
