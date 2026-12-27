// SPDX-License-Identifier: GPL-2.0-or-later
// The engine's picture check: 167 named moments of two real games, opened and photographed the same way every
// time, measured, and set beside the pictures approved last time.
//
//   npm run release:check                    all four sets
//   npm run release:check -- --short         a dozen that touch every part of the drawing
//   npm run release:check -- windows         one set: windows, gameplay, spells or bg1
//   npm run release:check -- <id>…           only these (a trailing * takes every id that starts so)
//   npm run release:check -- --list          what there is
//   npm run release:check -- --report        compare again, without new pictures
//   npm run release:check -- --url URL       on a page that is already served, such as the web page (npm run dev)
//   npm run release:check -- --since TIME    leave out what was drawn after this moment, to go on after a stop
//   npm run release:check -- --jobs N        games at once (2; three can pass the guard's 4 GB)
//
// Every picture goes into `approved/` as soon as it is drawn, with the setup of its scene beside it. The committed picture
// is the expected one: the check fails when a new one differs, git shows both, and committing the new one approves it.
// `_tmp_/release-check/index.html` has all of them on one page. The guide is ../README.md.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BG1EE, serveBarePage } from "../page/server.js";
import { takeGroup } from "./photographer.js";
import { failureOf, PICTURES, ROOT, SHEET } from "./places.js";
import { report } from "./report.js";
import { SETS, SHORT } from "./scenes.js";
import { chooseScenes, shares } from "./setup.js";

const OPTIONS = /** @type {const} */ ({
	short: { type: "boolean" },
	list: { type: "boolean" },
	report: { type: "boolean" },
	url: { type: "string" },
	since: { type: "string" },
	jobs: { type: "string", default: "2" },
	game: { type: "string", default: "/game" }, // where the page has the files of the group's game
	group: { type: "boolean" }, // what this program starts itself with, for the scenes of one save
});

/** What a group that broke down leaves without a new picture has failed, though an old picture lies there. */
export function markFailed(group, began, why) {
	mkdirSync(SHEET, { recursive: true });
	for (const scene of group.filter(olderThan(began))) {
		const file = failureOf(scene.id);
		if (!existsSync(file)) writeFileSync(file, why);
	}
}

/** One save and its scenes, in a process of its own: a game takes much of the guard's 4 GB. */
function startGroup(group, url, game) {
	const began = Date.now();
	return new Promise((done) => {
		const args = ["--max-old-space-size=1024", fileURLToPath(import.meta.url), "--group"];
		args.push(...group.map(({ id }) => id), "--url", url, "--game", game);
		const end = (why) => {
			if (why) {
				console.error(`release check: the group of ${group[0].id} ${why}`);
				markFailed(group, began, `its group ${why}`);
			}
			done();
		};
		spawn(process.execPath, args, { cwd: ROOT, stdio: "inherit" })
			.on("error", (error) => end(`did not start: ${error.message}`))
			.on("close", (code) => end(code ? `ended with ${code}; the reason is in the output` : null));
	});
}

/** Draw the scenes, `jobs` games at a time. */
async function draw(scenes, url, jobs, gameOf) {
	const waiting = shares(scenes);
	const worker = async () => {
		// bound: each turn takes one group away
		while (waiting.length) {
			const group = waiting.shift();
			await startGroup(group, url, gameOf(group[0]));
		}
	};
	await Promise.all(Array.from({ length: jobs }, worker));
}

/** The scenes whose game is here. A page served by somebody else has one game, BG2:EE unless only BG1:EE is asked for. */
function atHand(scenes, url) {
	const absent = url
		? scenes.some(({ game }) => game !== "bg1") && "the page has another game"
		: !existsSync(BG1EE) && `BG1:EE is not in ${BG1EE}`;
	if (!absent) return scenes;
	const here = scenes.filter(({ game }) => game !== "bg1");
	if (here.length < scenes.length)
		console.warn(`release check: ${scenes.length - here.length} scenes left out: ${absent}`);
	return here;
}

/** Whether a scene still has no picture younger than `time`, in milliseconds. */
const olderThan = (time) => (scene) => {
	const picture = join(PICTURES, `${scene.id}.webp`);
	return !existsSync(picture) || statSync(picture).mtimeMs <= time;
};

/** The moment that `--since` names; without one no picture is young enough. */
function since(text) {
	if (text === undefined) return Number.POSITIVE_INFINITY;
	const time = Date.parse(text);
	if (Number.isNaN(time))
		throw new Error("release check: --since takes a time like 2026-12-25T19:43");
	return time;
}

async function main(args) {
	const { values: options, positionals } = parseArgs({
		args,
		options: OPTIONS,
		allowPositionals: true,
	});
	const chosen = chooseScenes([...positionals, ...(options.short ? SHORT : [])]);
	const scenes = options.group || options.list ? chosen : atHand(chosen, options.url);
	if (options.list) {
		for (const { set, id, title } of scenes)
			console.log(`${set.padEnd(9)} ${id.padEnd(30)} ${title}`);
		console.log(`${scenes.length} scenes in ${SETS.join(" and ")}`);
		return;
	}
	mkdirSync(SHEET, { recursive: true });
	if (options.group) return takeGroup(options.url, options.game, scenes);
	if (!options.report) {
		const waiting = scenes.filter(olderThan(since(options.since)));
		for (const { id } of waiting) rmSync(failureOf(id), { force: true });
		const jobs = Math.max(1, Math.min(4, Number(options.jobs) || 1));
		const server = options.url ? null : await serveBarePage();
		try {
			const gameOf = ({ game }) => (server && game === "bg1" ? "/bg1" : "/game");
			await draw(waiting, options.url ?? server.url, jobs, gameOf);
		} finally {
			await server?.stop();
		}
	}
	const results = await report(scenes);
	if (results.some(({ state }) => state !== "same")) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
