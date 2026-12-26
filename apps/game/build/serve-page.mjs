// SPDX-License-Identifier: GPL-2.0-or-later
// The web page with a game, for tools that open it in a browser of their own.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

/**
 * Serves the page on a port that nobody uses, so that two runs, or a developer's own server, do not meet.
 * @param {string} game the folder with the game, which the page then finds at `?game=/game`
 * @returns {Promise<{ url: string, stop: () => Promise<void> }>}
 */
export async function servePage(game) {
	const program = fileURLToPath(new URL("./server.mjs", import.meta.url));
	const server = spawn(process.execPath, [program, "0"], {
		env: { ...process.env, GRB_DEV_GAME: game },
		stdio: ["ignore", "pipe", "inherit"],
	});
	let url = null;
	for await (const line of createInterface(server.stdout)) {
		url = line.match(/http:\/\/[\d.:]+/)?.[0];
		if (url) break;
	}
	if (!url) throw new Error("the server of the page ended before it said its address");
	server.stdout.resume(); // nobody reads the rest, and a full pipe would stop it
	const stop = async () => {
		server.kill();
		await once(server, "exit"); // a server left behind counts as a failed run,
		await new Promise((done) => setTimeout(done, 1000)); // and so does its bundler, a moment longer
	};
	return { url, stop };
}
