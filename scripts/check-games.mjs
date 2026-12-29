#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Keeps what is special to one game out of the shared code
// (packages/engine-docs/mechanics/runtime/per-game-corrections.md).
//
//   game checks:  `isBG2EE(…)`, `isBGEE(…)` and `isIWDEE(…)` in the GUI scripts are upstream's own. A file may
//                 have as many as today (`GAME_CHECKS`), never more: a correction of ours goes in the profile of its
//                 game and is asked for with `corrects(svc, "ID")`.
//   profiles:     code outside the profile package imports `games/index.js` only, never the profile of one game.
//   corrections:  an id that the code asks for is in a profile, and an id in a profile is asked for.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCES = [
	"packages/game-profiles/src",
	"packages/engine/src",
	"packages/host/src",
	"apps/game",
];
const GAMES = "packages/game-profiles/src/";
const SCRIPTS = "packages/engine/src/GUIScripts/";

/** Checks for one Enhanced Edition in the shared scripts today. Lower a number when one goes; never raise it. */
const GAME_CHECKS = new Map(
	Object.entries({
		"ActionsWindow.js": 1,
		"CharGenEnd.js": 4,
		"GUIClasses.js": 1,
		"GUIMG.js": 1,
		"GUIOPTExtra.js": 1,
		"GUIPR.js": 1,
		"GUIREC.js": 7,
		"GUIRECCommon.js": 5,
		"Game.js": 2,
		"InventoryCommon.js": 2,
		"LUHLASelection.js": 1,
		"LUSpellSelection.js": 1,
		"LevelUp.js": 2,
		"LoadScreen.js": 3,
		"PortraitWindow.js": 1,
		"Start.js": 4,
		"Start2.js": 1,
		"StartOpt.js": 3,
	}).map(([file, count]) => [SCRIPTS + file, count]),
);

const uncommented = (text) => text.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, "");

/**
 * @param {{path: string, text: string}[]} files sources, with their path in the repository
 * @param {Map<string, number>} [allowed] file → the game checks it may have
 * @returns {string[]} what is wrong
 */
export function problems(files, allowed = GAME_CHECKS) {
	const found = [];
	const asked = new Map();
	const listed = new Map();
	for (const { path, text } of files) {
		const code = uncommented(text);
		if (path.startsWith(GAMES) && !path.endsWith("/index.js")) {
			for (const [, id] of code.matchAll(/"([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+)"/g))
				listed.set(id, path);
			continue;
		}
		for (const [, id] of code.matchAll(/\bcorrects\(\s*[\w.]+,\s*"([^"]+)"/g)) asked.set(id, path);
		if (path.startsWith(GAMES)) continue;
		if (
			/["']@gemrb-js\/game-profiles(?:\/|["'])/.test(code) &&
			path !== "packages/engine/src/games/index.js"
		)
			found.push(`${path} imports game-profiles directly; use games/index.js`);
		for (const [, file] of code.matchAll(/from\s+"[^"]*\/games\/([\w-]+)\.js"/g)) {
			if (file !== "index")
				found.push(`${path} imports games/${file}.js; ask games/index.js instead`);
		}
		if (!path.startsWith(SCRIPTS) || path.endsWith("/GameCheck.js")) continue;
		const count = [...code.matchAll(/\b(?:isBG2EE|isBGEE|isIWDEE)\(/g)].length;
		const most = allowed.get(path) ?? 0;
		if (count > most) {
			found.push(
				`${path} asks ${count} times for one Enhanced Edition, ${most} allowed: put the correction in game-profiles/ and ask corrects(svc, "ID")`,
			);
		} else if (count < most) {
			found.push(
				`${path} asks ${count} times for one Enhanced Edition: lower its number from ${most}`,
			);
		}
	}
	for (const [id, path] of asked)
		if (!listed.has(id)) found.push(`${path} asks for ${id}, which no profile has`);
	for (const [id, path] of listed)
		if (!asked.has(id)) found.push(`${path} lists ${id}, which nothing asks for`);
	return found;
}

function sources() {
	return SOURCES.flatMap((folder) =>
		readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
			.filter((e) => e.isFile() && /\.jsx?$/.test(e.name))
			.map((e) => join(e.parentPath, e.name))
			.filter((file) => !/\/(?:node_modules|dist|out)\//.test(file))
			.map((file) => ({
				path: relative(ROOT, file).split("\\").join("/"),
				text: readFileSync(file, "utf8"),
			})),
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const files = sources();
	const found = problems(files);
	for (const line of found) console.error(`check-games: ${line}`);
	if (found.length) process.exit(1);
	console.log(
		`check-games: ${files.length} files, the shared code asks no more for one game than upstream does.`,
	);
}
