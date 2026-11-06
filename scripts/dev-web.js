#!/usr/bin/env node

// Minimal web dev server on esbuild's own serve API: watch + HTTP + SSE live
// reload (/esbuild) from one context — no separate static server needed.
//
// Game data needs no HTTP serving (and must not get one here): the browser
// host reads the user-picked folder through the File System Access API, so
// only apps/web — never the repo root, never _blobs_ — is ever served.
//   node scripts/dev-web.js [port=8080]
// SPDX-License-Identifier: GPL-2.0-or-later

import { join, resolve } from "node:path";

import esbuild from "esbuild";

const ROOT = resolve(import.meta.dirname, "..");
const WEB = join(ROOT, "apps", "web");
const port = Number(process.argv[2] ?? 8080);

const ctx = await esbuild.context({
	entryPoints: [join(WEB, "main.js")],
	bundle: true,
	format: "esm",
	sourcemap: true,
	outfile: join(WEB, "dist", "main.js"),
	target: "es2022",
	define: { __GRB_DEV__: "true" },
});

// host: 127.0.0.1 only — this is a loopback dev tool, not a LAN server.
const served = await ctx.serve({ servedir: WEB, host: "127.0.0.1", port });
await ctx.watch(); // rebuilds broadcast a "change" event on /esbuild

console.log(`GemRB.js web host: http://127.0.0.1:${served.port}/ (watch + live reload)`);
process.on("SIGINT", () => {
	ctx.dispose();
	process.exit(0);
});
