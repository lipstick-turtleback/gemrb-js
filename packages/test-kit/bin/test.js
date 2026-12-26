#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Runs tests, always inside the memory guard.
//
//   gemrb-test                       everything
//   gemrb-test --changed             what the changes since `main` can break: the changed projects and all that use them
//   gemrb-test --changed --only      the changed projects alone, for while you work
//   gemrb-test --project upscalers   a project and all that use it; with --only the project alone
//   gemrb-test <file> …              these files
//
// More: --since <branch>, --list (say what would run), --verbose (name every test), --demo (the classic demo's
// checks), --public (without any game).

import { spawnSync } from "node:child_process";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { choose, commandFor, Refusal } from "../src/run.js";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const say = (line) => console.log(`gemrb-test: ${line}`);

/** Files are named from the folder where the command was typed; npm runs it at the root and says where that was. */
const typedIn = process.env.INIT_CWD ?? process.cwd();
const inside = relative(root, typedIn);
const fromRoot = (arg) =>
	inside && !inside.startsWith("..") && /\.js$/.test(arg) && !arg.startsWith(inside)
		? `${inside}/${arg}`
		: arg;

/** @returns {number} the exit code */
function main(argv) {
	const choice = choose(argv.map(fromRoot), root);
	for (const line of choice.says) say(line);
	if (!choice.files.length) {
		say("no test to run");
		return 0;
	}
	if (choice.options.list) {
		say(`${choice.files.length} files`);
		for (const file of choice.files) console.log(file);
		return 0;
	}
	const { status, signal, error } = spawnSync(process.execPath, commandFor(choice, root), {
		cwd: root,
		stdio: "inherit",
		env: { GRB_MEM_GUARD_MAX_MS: "2700000", ...process.env, ...choice.env },
	});
	if (error) throw error;
	if (status === null) say(`stopped by ${signal}`);
	return status ?? 1;
}

try {
	process.exitCode = main(process.argv.slice(2));
} catch (error) {
	const known = error instanceof Refusal || String(error.code).startsWith("ERR_PARSE_ARGS");
	console.error(`gemrb-test: ${known ? error.message : error.stack}`);
	process.exitCode = 64;
}
