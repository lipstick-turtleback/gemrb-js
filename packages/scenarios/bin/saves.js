#!/usr/bin/env node
// Prepared saves on the command line:
//
//   npm run saves -- list
//   npm run saves -- build [id…]     every recipe when no id is given
//   npm run saves -- show <id>       load the save (built when missing) and print what is in it
// SPDX-License-Identifier: GPL-2.0-or-later

import { join, resolve } from "node:path";
import { findDebugSave, findRecipe, SAVE_RECIPES, snapshotGame } from "@gemrb-js/scenarios";
import { BG2EE, bootOnSaves, loadDebugSave, writeDebugSave } from "@gemrb-js/scenarios/node";

const FOLDER = resolve(import.meta.dirname, "../../../grb-tmp/debug-saves");

async function main([command = "list", ...ids]) {
	if (command === "list") {
		for (const { id, about } of SAVE_RECIPES) console.log(`${id.padEnd(18)} ${about}`);
		return;
	}
	if (command !== "build" && !(command === "show" && ids.length === 1))
		throw new Error("usage: npm run saves -- list | build [id…] | show <id>");
	for (const id of ids) findRecipe(id);
	const eng = await bootOnSaves(FOLDER, { game: resolve(process.env.GRB_DEV_GAME ?? BG2EE) });
	if (command === "show") {
		const recipe = await loadDebugSave(eng, FOLDER, ids[0]);
		console.log(JSON.stringify(snapshotGame(eng, recipe), null, "\t"));
		return;
	}
	for (const id of ids.length ? ids : SAVE_RECIPES.map((recipe) => recipe.id)) {
		await writeDebugSave(eng, id);
		console.log(`saved ${id} in ${join(FOLDER, findDebugSave(eng, id).getPath())}`);
	}
}

try {
	await main(process.argv.slice(2));
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
