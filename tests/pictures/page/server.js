// SPDX-License-Identifier: GPL-2.0-or-later
// Serves the bare page and a game on this computer.
//
//   node tests/pictures/page/server.js [port]     to look at it: http://127.0.0.1:8092/?scenario=fight-7
//                                              or, for BG1:EE, /?game=/bg1&scenario=bg1-gnolls

import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sendFile, serveGameFiles } from "@gemrb-js/platform-web/game-files";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import esbuild from "esbuild";

const here = import.meta.dirname;
export const IWDEE = gameFolder("Icewind Dale Enhanced Edition");
export const BG1EE = gameFolder("Baldur's Gate Enhanced Edition");

/** The page's script with all it uses, in memory: nothing lies about that could be old. */
async function bundle() {
	const { outputFiles } = await esbuild.build({
		entryPoints: [join(here, "bare-page.js")],
		bundle: true,
		format: "esm",
		target: "es2022",
		sourcemap: "inline",
		write: false,
	});
	return outputFiles[0].contents;
}

/**
 * @param {{ port?: number, game?: string, bg1?: string, iwdee?: string }} [options] any free port, and where the games are
 * @returns {Promise<{ url: string, stop: () => Promise<void> }>}
 */
export async function serveBarePage({
	port = 0,
	game = process.env.GRB_DEV_GAME ?? gameFolder("Baldur's Gate II Enhanced Edition"),
	bg1 = BG1EE,
	iwdee = IWDEE,
} = {}) {
	const script = await bundle();
	const games = [
		serveGameFiles(game),
		serveGameFiles(bg1, "/bg1"),
		serveGameFiles(iwdee, "/iwdee"),
	];
	const answer = async (request, response) => {
		for (const answerForGame of games) if (await answerForGame(request, response)) return;
		const { pathname } = new URL(request.url, "http://localhost");
		if (pathname === "/bare-page.js")
			response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(script);
		else await sendFile(response, pathname === "/" ? join(here, "index.html") : null, request);
	};
	const server = createServer((request, response) => {
		answer(request, response).catch((error) => {
			console.error(`bare page: ${request.url}: ${error.stack}`);
			response.writeHead(500).end();
		});
	});
	await new Promise((done, fail) => {
		server.once("error", fail).listen(port, "127.0.0.1", done);
	});
	return {
		url: `http://127.0.0.1:${server.address().port}`,
		async stop() {
			server.closeAllConnections();
			await new Promise((done) => server.close(done));
			await esbuild.stop();
		},
	};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const { url } = await serveBarePage({ port: Number(process.argv[2] ?? 8092) });
	console.log(`The game alone: ${url}`);
}
