#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Keeps what is special to one game out of the shared code
// (packages/engine-docs/mechanics/runtime/per-game-corrections.md).
//
//   game checks:  `isBG2EE(…)`, `isBGEE(…)` and `isIWDEE(…)` are upstream's own, and upstream keeps them in the
//                 GUI scripts. A file may have as many as today (`GAME_CHECKS`), never more, and the engine's
//                 core and plugins may have none at all: a correction of ours goes in the profile of its game and
//                 is asked for with `corrects(svc, "ID")`.
//   game names:   a game named in the code of `core/` or `plugins/` (a `"bg2ee"` compared, returned or looked up)
//                 is the other way one game gets written into the shared engine. `GAME_NAMES` holds the few
//                 places that must, with the reason, and a count that can only fall.
//   families:     `isAnyEE(…)`, `isPST(…)` and the like outside the GUI scripts (`FAMILY_CHECKS`), with a count that can
//                 only fall. boot.js fills the facade that the scripts read.
//   folders:      the scripts and tables of one game are reached through their registries, GUIScripts/modules.js and
//                 data/installations.js, so that a new game needs no line in the shared code.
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
const ENGINE = "packages/engine/src/";
const SCRIPTS = "packages/engine/src/GUIScripts/";

/** Checks for one Enhanced Edition in the shared scripts today. Lower a number when one goes; never raise it. */
const GAME_CHECKS = new Map(
	Object.entries({
		"CharGenEnd.js": 2,
		"GUIMG.js": 1,
		"GUIOPTExtra.js": 1,
		"GUIPR.js": 1,
		"Game.js": 2,
		"LoadScreen.js": 1,
		"Start.js": 3,
		"Start2.js": 1,
	}).map(([file, count]) => [SCRIPTS + file, count]),
);
// boot.js assembles the GameCheck facade the GUI scripts read (`isBG2EE: isBG2EE(probe)`), which is
// what GemRB's own GUIScript init does. It is the one place outside the scripts that may ask.
GAME_CHECKS.set(ENGINE + "boot.js", 2);

/** Checks for a family of games outside the scripts today. Lower a number when one goes; never raise it. */
const FAMILY_CHECKS = new Map([
	[`${ENGINE}boot.js`, 13],
	[`${ENGINE}games/index.js`, 1],
]);
const FAMILY = /\bis(?:AnyEE|IWD|IWD1|IWD2|PST|PSTEE|BG1|BG2|BG2OrEE)\(/g;

const uncommented = (text) => text.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, "");

/**
 * Game names the engine's core and plugins may still say, and why.
 *
 * Seeded from the code as it stands (2026-12-30) so that only a fall is possible. Each entry is a
 * place where the name is *data*, not a decision about a game: the registry's own table, and the
 * GAM format's extended-header variant, which the format defines and upstream compares to as well.
 * @type {Map<string, {most: number, why: string}>}
 */
const GAME_NAMES = new Map(
	Object.entries({
		"packages/engine/src/data/installations.js": {
			most: 7,
			why: "GUI directory aliases and fallback identities in the installation registry",
		},
		"packages/engine/src/plugins/GAMImporter/GAMImporter.js": {
			most: 2,
			why: "`extended` is a GAM format field upstream compares to as well (GAMImporter.cpp)",
		},
		"packages/engine/src/data/unhardcoded/iwdee.js": {
			most: 1,
			why: "a data pack naming the game whose tables it holds; the name is its subject",
		},
		"packages/engine/src/data/unhardcoded/pstee.js": {
			most: 2,
			why: "as above: the corrections of one game's tables say which game they differ from",
		},
	}),
);

/** The type strings a game is known by. Anything else is a resource name, not a game. */
const GAME_NAME = /\b(?:bg1|bg2|bgee|bg1ee|bg2ee|iwd|iwd2|iwdee|iwd2ee|pst|pstee|tob)\b/;

/**
 * @param {{path: string, text: string}[]} files sources, with their path in the repository
 * @param {Map<string, number>} [allowed] file → the game checks it may have
 * @param {Map<string, number>} [families] file → the checks for a family it may have
 * @returns {string[]} what is wrong
 */
export function problems(files, allowed = GAME_CHECKS, families = FAMILY_CHECKS) {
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
		for (const [, id] of code.matchAll(/\bcorrects\(\s*(?:[\w.]+|\{ gameType \}),\s*"([^"]+)"/g))
			asked.set(id, path);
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
		// A game named in the engine's own core or plugins: the shared engine, not one game's corner.
		if (path.startsWith(ENGINE) && !path.startsWith(SCRIPTS)) {
			// An exact type string (`=== "bg2ee"`, `return "bg2"`), not a path that happens to
			// contain one: a resource name is not a decision about a game.
			const named = [...code.matchAll(/"([a-z0-9]{3,7})"/g)]
				.map(([, text]) => text)
				.filter((text) => GAME_NAME.test(text));
			const allowedNames = GAME_NAMES.get(path)?.most ?? 0;
			if (named.length > allowedNames) {
				found.push(
					`${path} names a game ${named.length} times (${[...new Set(named)].join(", ")}), ${allowedNames} allowed: the shared engine asks the profile, it does not name the game`,
				);
			} else if (named.length < allowedNames) {
				found.push(
					`${path} names a game ${named.length} times: lower its number from ${allowedNames}`,
				);
			}
		}
		if (path.endsWith("/GameCheck.js")) continue;
		if (!path.startsWith(SCRIPTS)) {
			for (const [, file] of code.matchAll(/from\s+"([^"]*GUIScripts\/\w+\/\w+\.js)"/g))
				found.push(
					`${path} imports a script of one game (${file}); use plugins/GUIScript/ScriptModules.js`,
				);
			for (const [name] of code.matchAll(
				/(?<=import[^;]*)\b(?:UNHARDCODED|OVERRIDE)_(?!SHARED|BY_TYPE)\w+/g,
			))
				if (!path.startsWith(`${ENGINE}data/`))
					found.push(`${path} imports ${name}, the tables of one game; use data/installations.js`);
		}
		if (!path.startsWith(ENGINE)) continue;
		if (!path.startsWith(SCRIPTS)) {
			const family = code.match(FAMILY)?.length ?? 0;
			const top = families.get(path) ?? 0;
			if (family > top)
				found.push(
					`${path} asks ${family} times for a family of games, ${top} allowed: put the difference in the profiles and ask for it by name`,
				);
			else if (family < top)
				found.push(
					`${path} asks ${family} times for a family of games: lower its number from ${top}`,
				);
		}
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
