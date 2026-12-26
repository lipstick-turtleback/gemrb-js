// SPDX-License-Identifier: GPL-2.0-or-later
// The served page is complete as soon as its address is known.

import assert from "node:assert/strict";
import { test } from "node:test";
import { servePage } from "./serve-page.mjs";

test("two servers stand side by side, each with its scripts and the game", async () => {
	const servers = await Promise.all([
		servePage(import.meta.dirname),
		servePage(import.meta.dirname),
	]);
	try {
		assert.notEqual(servers[0].url, servers[1].url);
		for (const { url } of servers) {
			const html = await (await fetch(url)).text();
			const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(([, src]) => src);
			assert.ok(scripts.length > 0, "the page starts a script");
			// It was not there yet once, and a tool that opened the page waited three minutes for nothing.
			for (const src of scripts) assert.equal((await fetch(new URL(src, url))).status, 200, src);
			assert.equal((await fetch(`${url}/game/server.mjs`)).status, 200);
		}
	} finally {
		await Promise.all(servers.map((server) => server.stop()));
	}
});
