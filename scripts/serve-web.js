#!/usr/bin/env node

// Zero-dependency static server for the browser host: serves the repo so
// apps/web/index.html can import core/platform-web as native ESM.
//   node scripts/serve-web.js [port=8080]
// SPDX-License-Identifier: GPL-2.0-or-later

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.argv[2] ?? 8080);

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json",
	".png": "image/png",
	".svg": "image/svg+xml",
	".ico": "image/x-icon",
};

createServer(async (req, res) => {
	const url = new URL(req.url, "http://localhost");
	let path = decodeURIComponent(url.pathname);
	if (path === "/") path = "/apps/web/index.html";
	const file = normalize(join(ROOT, path));
	if (!file.startsWith(ROOT)) {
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
}).listen(PORT, "127.0.0.1", () => {
	console.log(`GemRB.js web host: http://127.0.0.1:${PORT}/ → apps/web/index.html`);
	console.log(`Serving ${ROOT} — open the page and pick your extracted game root.`);
});
