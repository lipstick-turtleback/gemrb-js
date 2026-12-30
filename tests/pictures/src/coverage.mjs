// SPDX-License-Identifier: GPL-2.0-or-later
// Which zones of an install the picture set actually draws, and which none of its scenes has ever
// opened: the question "does the check cover the game's places", answered from the install itself.
//
//   npm run pictures:coverage -- --game iwdee
//   npm run pictures:coverage -- --game "Icewind Dale Enhanced Edition" --undrawn
//   npm run pictures:coverage -- --game bg2ee --json _tmp_/coverage.json
//
// The zone list comes from the mounted KEY (`areaRefs`, @gemrb-js/zone-check), never from a table to
// keep up to date; a scene is credited with the area of the save it starts from
// (packages/scenarios recipes). A scene that starts from the menu (no save) draws no zone.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { findRecipe } from "@gemrb-js/scenarios";
import { areaRefs, bootInstall, resolveInstall } from "@gemrb-js/zone-check";
import { selectScenes } from "./check.js";

/** The set name the check uses for each game, and the install folder that answers for it. */
const INSTALLS = {
	bgee: "Baldur's Gate Enhanced Edition",
	bg2ee: "Baldur's Gate II Enhanced Edition",
	iwdee: "Icewind Dale Enhanced Edition",
};

const OPTIONS = /** @type {const} */ ({
	game: { type: "string" }, // bgee, bg2ee, iwdee, or a folder name
	undrawn: { type: "boolean", default: false }, // print the undrawn zones only
	json: { type: "string" }, // write the whole answer as JSON
});

/**
 * The zones a set draws, and the ones it never opens.
 *
 * @param {string[]} zones every ARE resref of the install, upper case
 * @param {{id: string, save: string|null}[]} scenes the scenes of the set
 * @param {(id: string) => ({area?: string}|null|undefined)} recipeOf the recipe of a save id
 * @returns {{drawn: Map<string, string[]>, undrawn: string[], scenes: number}}
 */
export function coverage(zones, scenes, recipeOf) {
	const drawn = new Map();
	let counted = 0;
	for (const scene of scenes) {
		if (!scene.save) continue;
		const area = String(recipeOf(scene.save)?.area ?? "").toUpperCase();
		if (!area) continue;
		counted++;
		const ids = drawn.get(area) ?? [];
		ids.push(scene.id);
		drawn.set(area, ids);
	}
	const undrawn = zones.filter((zone) => !drawn.has(zone));
	return { drawn, undrawn, scenes: counted };
}

/** A compact table, so a run reads like the zones:audit one. */
export function describe(root, zones, { drawn, undrawn, scenes }) {
	const lines = [
		`pictures:coverage: ${root}`,
		`pictures:coverage: ${zones.length} zones indexed, ${drawn.size} drawn by ${scenes} scene(s) that start from a save`,
	];
	for (const [zone, ids] of [...drawn].sort()) lines.push(`  ${zone.padEnd(8)} ${ids.join(", ")}`);
	lines.push(`pictures:coverage: ${undrawn.length} zone(s) no scene opens`);
	if (undrawn.length) lines.push(`  ${undrawn.join(" ")}`);
	return lines.join("\n");
}

async function main(args) {
	const { values } = parseArgs({ args, options: OPTIONS });
	// `--game iwdee` names both the set and the install, as it does for the picture check itself.
	const root = resolveInstall(INSTALLS[values.game] ?? values.game);
	if (!root) {
		console.error(
			`pictures:coverage: no install${values.game ? ` at '${values.game}'` : ""} — pass --game <name or folder>, or set GRB_DEV_GAME`,
		);
		return 2;
	}
	const engine = await bootInstall(root, {
		logger: {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			event() {},
			getLevel: () => 0,
		},
	});
	const zones = areaRefs(engine.key);
	if (!zones.length) {
		console.error(`pictures:coverage: ${root} indexes no ARE resource`);
		return 1;
	}
	const scenes = selectScenes([], values.game);
	if (!scenes.length) {
		console.error(
			`pictures:coverage: no scene of the set '${values.game}' — pass a game name the check knows`,
		);
		return 2;
	}
	const answer = coverage(zones, scenes, findRecipe);
	if (values.json) {
		mkdirSync(dirname(values.json), { recursive: true });
		writeFileSync(
			values.json,
			JSON.stringify(
				{
					game: values.game,
					root,
					zones: zones.length,
					scenes: answer.scenes,
					drawn: Object.fromEntries([...answer.drawn].sort()),
					undrawn: answer.undrawn,
				},
				null,
				1,
			),
		);
		console.log(`pictures:coverage: wrote ${values.json}`);
	}
	console.log(values.undrawn ? answer.undrawn.join("\n") : describe(root, zones, answer));
	return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	process.exitCode = await main(process.argv.slice(2));
}
