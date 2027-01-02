#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Keeps what was taken apart from growing together again (docs/engine/plans/threads-and-structure-plan.md § Structure).
//
//   globals:    `let` at the top of an engine or formats module. Each stands for a global of GemRB or of a GUI script, outlives a game and
//               has to be reset by hand. Members of a running game belong in an object that is made anew, as `newMembers` of Interface.js.
//   functions:  the lines of the longest functions. Closures inside one share everything, and none can be tested alone.
//
// Both may only fall. Lower a number here when one does; never raise it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { portFiles } from "./port-roots.mjs";

const ROOT = join(import.meta.dirname, "..");
const MOST_GLOBALS = 444;
const MOST_LINES = 600;
/** Functions that are longer, with some room for everyday work. */
const LONG = new Map([
	["packages/engine/src/boot.js bootEngine", 5100],
	["packages/engine/src/boot/gui-script-services.js createGuiScriptServices", 950],
	["packages/engine/src/GUIScripts/ActionsWindow.js bindActionsWindow", 800],
	["packages/engine/src/plugins/AREImporter/AREFormat.js parseAreEntities", 700],
]);
/** A function that has lost this many lines lowers its number. */
const ROOM = 200;

/** The variables at the top of a module that can be set again. */
export const globalsOf = (source) => source.match(/^(?:export )?let \w+/gm)?.length ?? 0;

/** The functions at the top of a module, with their lines: [name, lines]. They end where a brace stands alone at the left edge. */
export function functionsOf(source) {
	const lines = source.split("\n");
	const found = [];
	let open = null;
	lines.forEach((line, i) => {
		const name = /^(?:export )?(?:default )?(?:async )?function\*? (\w+)/.exec(line)?.[1];
		if (name) open = { name, from: i };
		if (open && /^\}/.test(line)) {
			if (line !== "}") return; // the end of its parameters
			found.push([open.name, i - open.from + 1]);
			open = null;
		}
	});
	return found;
}

/** @param {{ path: string, source: string }[]} files */
export function problemsOf(files, { mostGlobals, mostLines, long }) {
	const problems = [];
	const globals = files.reduce((sum, { source }) => sum + globalsOf(source), 0);
	if (globals > mostGlobals)
		problems.push(
			`${globals} variables at the top of modules, ${mostGlobals} allowed: keep it in an object of the running game`,
		);
	if (globals < mostGlobals)
		problems.push(`MOST_GLOBALS can fall from ${mostGlobals} to ${globals}`);
	const seen = new Set();
	for (const { path, source } of files)
		for (const [name, lines] of functionsOf(source)) {
			const key = `${path} ${name}`;
			const most = long.get(key) ?? mostLines;
			if (long.has(key)) seen.add(key);
			if (lines > most)
				problems.push(
					`${key}: ${lines} lines, ${most} allowed: give a subject of it a module of its own`,
				);
			if (long.has(key) && lines < most - ROOM)
				problems.push(`${key}: LONG can fall from ${most} to ${lines}`);
		}
	for (const key of long.keys())
		if (!seen.has(key)) problems.push(`${key} is gone: remove it from LONG`);
	return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const files = portFiles(ROOT).map((path) => ({
		path,
		source: readFileSync(join(ROOT, path), "utf8"),
	}));
	const problems = problemsOf(files, {
		mostGlobals: MOST_GLOBALS,
		mostLines: MOST_LINES,
		long: LONG,
	});
	for (const problem of problems) console.error(`check-structure: ${problem}`);
	console.log(`check-structure: ${files.length} files, ${problems.length} problem(s)`);
	process.exitCode = problems.length ? 1 : 0;
}
