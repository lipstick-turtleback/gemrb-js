// Area census — what a zone actually contains, so a live probe picks the right one.
//
// Listing every section of an ARE through the engine's own readers keeps the catalogue
// in `docs/engine/verification/test-zones.md` derived from the shipped data instead of memory: doors,
// secret doors, traps (door + info-point flags), containers, info points, actor stubs and
// the area-type bits (AREA_TYPE, AREFormat.js:54–64).
//
//   node scripts/area-census.mjs [--game <root>] [--all] [--actors] [REF…]
//
// `--game` defaults to GRB_DEV_GAME, then GRB_GAME_PATH. `--all` measures every ARE the
// install indexes, which is how a game's whole zone list is counted (IWD:EE has 173);
// without it and without REFs the SoA set the catalogue lists is measured, and extra refs
// are appended. `--actors` also loads each area's CREs to report how many spawned creatures
// carry a dialogue (that needs the CRE IESDP fields, so it is the slow pass and stays opt-in).
// SPDX-License-Identifier: GPL-2.0-or-later

import { bootEngine } from "@gemrb-js/engine";
import {
	AREA_TYPE,
	parseAre,
	parseAreEntities,
} from "@gemrb-js/engine/plugins/AREImporter/AREFormat.js";
import { parseCre } from "@gemrb-js/engine/plugins/CREImporter/CREImporter.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";

// The set the catalogue documents (BG2:EE SoA): the starting dungeon, the Promenade
// shops, the city streets and a few interiors.
const DEFAULT_REFS = [
	"AR0601",
	"AR0602",
	"AR0603",
	"AR0605",
	"AR0606",
	"AR0700",
	"AR0701",
	"AR0702",
	"AR0703",
	"AR0704",
	"AR0705",
	"AR0706",
	"AR0707",
	"AR0708",
	"AR0709",
	"AR0300",
	"AR0301",
	"AR0400",
	"AR0401",
	"AR0406",
	"AR0500",
	"AR0511",
	"AR0800",
	"AR0801",
	"AR1000",
	"AR1300",
	"AR2010",
	"AR2600",
];

const TYPE_BITS = [
	["outdoor", AREA_TYPE.OUTDOOR],
	["daynight", AREA_TYPE.DAYNIGHT],
	["weather", AREA_TYPE.WEATHER],
	["city", AREA_TYPE.CITY],
	["forest", AREA_TYPE.FOREST],
	["dungeon", AREA_TYPE.DUNGEON],
	["ext-night", AREA_TYPE.EXTENDED_NIGHT],
	["rest-indoors", AREA_TYPE.CAN_REST_INDOORS],
];

const argv = process.argv.slice(2);
const gameFlag = argv.indexOf("--game");
const root = (
	gameFlag >= 0 ? argv[gameFlag + 1] : (process.env.GRB_DEV_GAME ?? process.env.GRB_GAME_PATH ?? "")
).replace(/\/+$/u, "");
const withActors = argv.includes("--actors");
const everyArea = argv.includes("--all");
const refs = argv.filter(
	(arg, i) => !arg.startsWith("--") && !(gameFlag >= 0 && i === gameFlag + 1),
);
if (!root) {
	console.error("area-census: no game folder — pass --game <root> or set GRB_DEV_GAME");
	process.exit(2);
}

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};
const eng = await bootEngine({
	filesystem: new NodeFilesystem(`${root}/`),
	compression: nodeCompression,
	config: { gamePath: `${root}/` },
	logger: quiet,
});

/**
 * Every ARE resref the install indexes.
 *
 * Reads the entry field, never the map key: the key format is the engine's own
 * (`keyMapKey`, `@gemrb-js/formats/plugins/KEYImporter`), and parsing it here once silently
 * emptied the host's area picker when it changed from `NAME:TYPE` to NUL-separated.
 *
 * @param {object} key the booted engine's `key` index view
 * @returns {string[]} sorted, unique, upper case
 */
const allAreaRefs = (key) => {
	if (!key?.resources) return [];
	const refs = [];
	for (const [, entry] of key.resources) {
		if (entry.type === TYPE_BY_EXT.are) refs.push(String(entry.resRef).toUpperCase());
	}
	return [...new Set(refs)].sort();
};

const typeText = (bits) =>
	TYPE_BITS.filter(([, bit]) => bits & bit)
		.map(([name]) => name)
		.join("|") || "interior";

const rows = [];
const measured = everyArea ? allAreaRefs(eng.key) : refs.length ? refs : DEFAULT_REFS;
if (everyArea) {
	console.error(`area-census: --all measured ${measured.length} areas from the KEY`);
}
for (const ref of measured) {
	const bytes = eng.scheduler.getBytesSync(ref.toUpperCase(), TYPE_BY_EXT.are);
	if (!bytes) {
		rows.push({ ref: ref.toUpperCase(), missing: true });
		continue;
	}
	const are = parseAre({ name: ref.toUpperCase(), bytes });
	const ent = parseAreEntities(bytes, are);
	const doors = ent.doors ?? [];
	const containers = ent.containers ?? [];
	const infos = ent.infoPoints ?? [];
	const actors = ent.actors ?? [];
	const traps =
		infos.filter((ip) => (ip.flags ?? 0) & 1).length + // info-point trap bit
		doors.filter((d) => (d.flags ?? 0) & 2).length; // door trap bit
	const secret = doors.filter((d) => (d.flags ?? 0) & 0x8000).length;
	let dialogueActors = null;
	if (withActors) {
		dialogueActors = 0;
		const skipped = new Map();
		for (const a of actors) {
			// the stub's CRE resref (AREImporter.cpp reads it after the actor's name); `a.name` is the
			// 32-byte display name, which only matched a resref by accident
			const creRef = (a.creResRef ?? "").toUpperCase();
			const creBytes = creRef ? eng.scheduler.getBytesSync(creRef, TYPE_BY_EXT.cre) : null;
			if (!creBytes) {
				// rule 12: a stub whose CRE is not in the install must not read as "no dialogue".
				// AR0706's stubs are the shop keeps (Storekeep/Arnolinus), which ship in no BIF.
				skipped.set(`${a.name} (${creRef || "no resref"})`, "no CRE in the install");
				continue;
			}
			let cre;
			try {
				cre = parseCre({ name: creRef, bytes: creBytes });
			} catch (err) {
				skipped.set(`${a.name} (${creRef})`, `refused by the parser (${err?.message ?? err})`);
				continue;
			}
			const dlg = (cre.dialogResRef ?? "").toUpperCase();
			if (dlg && dlg !== "NONE") dialogueActors++;
		}
		for (const [name, why] of skipped) {
			console.error(`area-census: ${ref.toUpperCase()}: actor stub ${name} skipped — ${why}`);
		}
	}
	rows.push({
		ref: ref.toUpperCase(),
		doors: doors.length,
		secret,
		traps,
		containers: containers.length,
		infos: infos.length,
		actors: actors.length,
		dialogueActors,
		type: typeText(are.areaType ?? 0),
	});
}

const header = ["area", "doors", "secret", "traps", "chests", "infopts", "actors"];
if (withActors) header.push("dlg-actors");
header.push("type");
console.log(header.join("\t"));
for (const row of rows) {
	if (row.missing) {
		console.log(`${row.ref}\tMISSING`);
		continue;
	}
	const cells = [row.ref, row.doors, row.secret, row.traps, row.containers, row.infos, row.actors];
	if (withActors) cells.push(row.dialogueActors);
	cells.push(row.type);
	console.log(cells.join("\t"));
}
