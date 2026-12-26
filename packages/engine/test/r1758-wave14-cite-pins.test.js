// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-14 closure pins (r1758). Three families of row were fixed without a behavioural
// test because the defect was not in behaviour:
//
//   S1-06, S1-07, S4-01, S5-10 — rule-1 cites pointed at neighbouring code. A cite is the
//     port's own claim about upstream, so the pin is mechanical in both directions: the
//     oracle line must actually start the limb the port names, and the port must still
//     carry that exact range (r1719-actor-cites.test.js is the same shape).
//   S6-08 — three placeholder module headers claimed an upstream file whose behaviour
//     lives elsewhere. The fix made them explicit redirect stubs; the law that can break
//     is "a stub carries no code" (a stray export would silently fork the behaviour).
//   S3-05 — a recorded deviation: upstream aborts on a malformed outline (Polygon.cpp
//     asserts >= 3 vertices and a non-empty bbox), the port keeps the object and drops
//     only the outline. Pinned through `importArea`, the site that decides it.
//
// The oracle checkout is local-only (`_refs_/gemrb-master`, never shipped), so the cite
// half skips without it — exactly as r1719's cite test does.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { portFile } from "../../../scripts/port-roots.mjs";
import { TileMap } from "../src/core/TileMap.js";
import { parseAre, parseAreEntities } from "../src/plugins/AREImporter/AREFormat.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import {
	Cre,
	importCreature,
	parseCre,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

const ORACLE_ROOT = new URL("../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const oracleFile = (rel) => new URL(rel, ORACLE_ROOT);
const hasOracle = existsSync(new URL("core/Scriptable/Actor.cpp", ORACLE_ROOT));

/**
 * The cites wave-14 repaired: `[row, oracle path, 1-based anchor line, needle, port file,
 * exact cite text the port must carry]`. The needle is the definition the cite claims to
 * point at — never a comment, so a range that drifts onto a neighbour fails.
 */
const REPAIRED = [
	// S1-06 — five Actor.cpp ranges re-derived (r1755).
	[
		"S1-06",
		"core/Scriptable/Actor.cpp",
		2365,
		"Actor::GetDexterityAC",
		"core/Scriptable/Actor.js",
		"GetDexterityAC (Actor.cpp:2365–2391)",
	],
	[
		"S1-06",
		"core/Scriptable/Actor.cpp",
		2394,
		"Actor::GetWisdomAC",
		"core/Scriptable/Actor.js",
		"GetWisdomAC (Actor.cpp:2394–2406)",
	],
	[
		"S1-06",
		"core/Scriptable/Actor.cpp",
		3031,
		"Actor::RefreshPCStats",
		"core/Scriptable/Actor.js",
		"RefreshPCStats (Actor.cpp:3031–3156)",
	],
	[
		"S1-06",
		"core/Scriptable/Actor.cpp",
		10397,
		"Actor::GetSkill",
		"core/Scriptable/Actor.js",
		"GetSkill (Actor.cpp:10397–10419)",
	],
	[
		"S1-06",
		"core/Scriptable/Actor.cpp",
		11751,
		"Actor::GetArmorCode",
		"core/Scriptable/Actor.js",
		"GetArmorCode (Actor.cpp:11751–11763)",
	],
	// S1-07 — the PCStatStruct.cpp block shifted 4–8 lines early (r1755).
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		33,
		"PCStatsStruct::SetQuickItemSlot",
		"core/Scriptable/PCStatStruct.js",
		"SetQuickItemSlot (PCStatStruct.cpp:33–39)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		41,
		"PCStatsStruct::InitQuickSlot",
		"core/Scriptable/PCStatStruct.js",
		"InitQuickSlot (PCStatStruct.cpp:41–128)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		131,
		"PCStatsStruct::GetSlotAndIndex",
		"core/Scriptable/PCStatStruct.js",
		"GetSlotAndIndex (PCStatStruct.cpp:131–168)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		172,
		"PCStatsStruct::GetHeaderForSlot",
		"core/Scriptable/PCStatStruct.js",
		"GetHeaderForSlot (PCStatStruct.cpp:172–182)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		192,
		"RegisterFavorite",
		"core/Scriptable/PCStatStruct.js",
		"RegisterFavorite (PCStatStruct.cpp:192–223)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		225,
		"PCStatsStruct::RegisterFavourite",
		"core/Scriptable/PCStatStruct.js",
		"RegisterFavourite (PCStatStruct.cpp:225–236)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		238,
		"PCStatsStruct::GetStateString",
		"core/Scriptable/PCStatStruct.js",
		"GetStateString (PCStatStruct.cpp:238–248)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		250,
		"PCStatsStruct::EnableState",
		"core/Scriptable/PCStatStruct.js",
		"EnableState (PCStatStruct.cpp:250–262)",
	],
	[
		"S1-07",
		"core/Scriptable/PCStatStruct.cpp",
		264,
		"PCStatsStruct::DisableState",
		"core/Scriptable/PCStatStruct.js",
		"DisableState (PCStatStruct.cpp:264–272)",
	],
	// S4-01 — the Spellbook.h header constants (r1755). A header cite names a declaration.
	["S4-01", "core/Spellbook.h", 27, "MAX_SPELL_LEVEL 16", "core/Spellbook.js", "Spellbook.h:27"],
	["S4-01", "core/Spellbook.h", 30, "HS_DEPLETE 1", "core/Spellbook.js", "Spellbook.h:30"],
	["S4-01", "core/Spellbook.h", 32, "LearnSpell flags", "core/Spellbook.js", "Spellbook.h:32–37"],
	[
		"S4-01",
		"core/Spellbook.h",
		39,
		"LearnSpell return values",
		"core/Spellbook.js",
		"Spellbook.h:39–46",
	],
	[
		"S4-01",
		"core/Spellbook.h",
		48,
		"Keep these synchronized with GUIDefines.py",
		"core/globals.js",
		"Spellbook.h:48–54",
	],
	["S4-01", "core/Spellbook.h", 56, "NUM_SPELLTYPES 3", "core/globals.js", "Spellbook.h:56"],
	[
		"S4-01",
		"core/Spellbook.h",
		58,
		"using ieIWD2SpellType",
		"core/Spellbook.js",
		"Spellbook.h:58–70",
	],
	[
		"S4-01",
		"core/Spellbook.h",
		72,
		"NUM_IWD2_SPELLTYPES 11",
		"core/Spellbook.js",
		"Spellbook.h:72",
	],
	[
		"S4-01",
		"core/Spellbook.h",
		74,
		"struct CREKnownSpell",
		"core/Spellbook.js",
		"Spellbook.h:74–78",
	],
	[
		"S4-01",
		"core/Spellbook.h",
		80,
		"struct CREMemorizedSpell",
		"core/Spellbook.js",
		"Spellbook.h:80–83",
	],
	["S4-01", "core/Spellbook.h", 87, "ieWord SlotCount", "core/Spellbook.js", "Spellbook.h:87–88"],
	// S5-10 — the DrawCursor cite had to include the assert it names (r1754).
	[
		"S5-10",
		"core/GUI/WindowManager.cpp",
		499,
		"WindowManager::DrawCursor",
		"core/GUI/WindowManager.js",
		"WindowManager.cpp:499–529",
	],
];

/** The three placeholder modules S6-08 turned into redirect stubs. */
const REDIRECTS = [
	["core/GameScript/Objects.js", "ScriptLinks.js"],
	["core/GameScript/Actions.js", "ActionLinks.js"],
	["core/GameScript/Triggers.js", "StatTriggerLinks.js"],
];

const portText = (rel) =>
	readFileSync(new URL(`../../../${portFile(rel)}`, import.meta.url), "utf8");

test("every wave-14 repaired cite starts the limb it names (S1-06, S1-07, S4-01, S5-10)", {
	skip: hasOracle ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent",
}, () => {
	/** @type {Map<string, string[]>} file → lines, read once per oracle file */
	const lines = new Map();
	for (const [row, oracle, line, needle] of REPAIRED) {
		if (!lines.has(oracle)) {
			lines.set(oracle, readFileSync(oracleFile(oracle), "utf8").split("\n"));
		}
		const text = lines.get(oracle)[line - 1] ?? "";
		assert.ok(
			text.includes(needle),
			`${row}: ${oracle}:${line} should name «${needle}», got: ${text.trim()}`,
		);
	}
});

test("the port still carries those exact cite ranges (S1-06, S1-07, S4-01, S5-10)", () => {
	const texts = new Map();
	for (const [row, , , , port, cite] of REPAIRED) {
		if (!texts.has(port)) texts.set(port, portText(port));
		assert.ok(texts.get(port).includes(cite), `${row}: ${port} should carry «${cite}»`);
	}
});

test("the GameScript redirect stubs export nothing and name their carrier (S6-08)", async () => {
	for (const [stub, carrier] of REDIRECTS) {
		const mod = await import(new URL(`../src/${stub}`, import.meta.url).href);
		assert.deepEqual(
			Object.keys(mod),
			[],
			`${stub} is a redirect stub — its behaviour lives in ${carrier}`,
		);
		const text = portText(stub);
		assert.ok(
			text.includes(`ported in core/GameScript/${carrier}`),
			`${stub} should say which module carries the behaviour`,
		);
	}
});

/** A parsed demo area plus the deps `importArea` needs, so the test can mutate entities. */
function loadArea() {
	const bytes = new Uint8Array(
		readFileSync(
			new URL("../../formats/test/fixtures/gemrb-demo/override/AR0100.ARE", import.meta.url),
		),
	);
	const header = parseAre({ name: "AR0100", bytes });
	const entities = parseAreEntities(bytes, header);
	const map = importArea(
		{ name: "AR0100", header, entities },
		{
			tileMap: new TileMap({}),
			hasFeature: () => false,
			gameData: {
				getCreature: () =>
					importCreature(parseCre({ name: "STUB", bytes: serializeCre(new Cre()) })),
			},
		},
	);
	return { header, entities, map };
}

/** The import deps `importArea` needs; the caller keeps the tileMap it passes. */
const depsFor = (tileMap) => ({
	tileMap,
	hasFeature: () => false,
	gameData: {
		getCreature: () => importCreature(parseCre({ name: "STUB", bytes: serializeCre(new Cre()) })),
	},
});

test("a malformed container outline is dropped and the container kept (S3-05 deviation)", () => {
	const { header, entities } = loadArea();
	// AREImporter.cpp:766–777 builds a Gem_Polygon for any non-zero vertex count, but
	// Polygon.cpp:14–25 asserts >= 3 vertices and a non-empty bbox — malformed authored
	// data aborts upstream. The port keeps the container and drops only the outline.
	const base = entities.containers[0];
	assert.ok(base, "the demo area carries a container to clone");
	entities.containers = [
		{
			...base,
			name: "BadOutline",
			bbox: { x: 0, y: 0, w: 0, h: 0 },
			polygon: base.polygon.slice(0, 2),
		},
		{ ...base, name: "GoodOutline" },
	];
	const tileMap = new TileMap({});
	importArea({ name: "AR0100", header, entities }, depsFor(tileMap));
	const bad = tileMap.getContainers().find((c) => c.OriginalName === "BadOutline");
	const good = tileMap.getContainers().find((c) => c.OriginalName === "GoodOutline");
	assert.ok(bad, "the container survives a malformed outline");
	assert.equal(bad.outline, null, "the 2-vertex outline is dropped, not constructed");
	assert.ok(good?.outline, "a well-formed outline is still built");
});

test("a malformed door trigger outline is dropped and the door kept (S3-05 deviation)", () => {
	const { header, entities } = loadArea();
	const base = entities.doors[0];
	assert.ok(base, "the demo area carries a door to clone");
	const triangle = [
		{ x: 0, y: 0 },
		{ x: 10, y: 0 },
		{ x: 10, y: 10 },
	];
	entities.doors = [
		{
			...base,
			longName: "BadDoor",
			openPolygon: [
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
			],
			openedBBox: { x: 0, y: 0, w: 0, h: 0 },
		},
		{
			...base,
			longName: "GoodDoor",
			openPolygon: triangle,
			openedBBox: { x: 0, y: 0, w: 10, h: 10 },
		},
	];
	const tileMap = new TileMap({});
	importArea({ name: "AR0100", header, entities }, depsFor(tileMap));
	const bad = tileMap.getDoors().find((d) => d.OriginalName === "BadDoor");
	const good = tileMap.getDoors().find((d) => d.OriginalName === "GoodDoor");
	assert.ok(bad, "the door survives a malformed trigger outline");
	assert.equal(bad.doorTrigger.openTrigger, null, "the empty-bbox open polygon is dropped");
	assert.ok(good?.doorTrigger.openTrigger, "a well-formed open polygon is still built");
});
