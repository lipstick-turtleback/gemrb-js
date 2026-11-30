// r1626 wave-6 audit pins — fixes verified against the GemRB oracle this round
// (consolidated report: docs/engine/audit-wave6-report.md, raw: grb-tmp/audit-w6-*.md):
//  - w6-gamescript2 W6-A1: givepartygoldglobal passes the ieDword gold to AddGold as a
//    SIGNED int (Game.cpp:1414) — gold | 0, same law as givepartygold (Actions.cpp:2864–2877).
//  - w6-core2 W6-1: badSpellProtEntry.stat is USHRT_MAX (GameData.h:43), not 0 — the
//    checkIWDTargeting STI.INVALID guard depends on it.
//  - w6-core2 W6-2: Explode(s,'*',1) drops a trailing empty token (String.h:121–157).
//  - w6-guiopt F1/F2/F5/F12 + w6-guimg G1 step 1: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/
//    GUICommon/GUIMG registered in GUI_SCRIPT_MODULES; GUIOPT.openQuitMsgWindow exported
//    (Interface.cpp:1102 RunFunction target).
//  - w6-saveload SL-3: AnotherArea follows CurrentArea only when the NPCAreaViewed PC
//    overrides it, never for PST (GAMImporter.cpp:179–182).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { resolveGUIScriptFunction } from "../src/boot.js";
import { explodeStar, GameData } from "../src/core/GameData.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { GAMVersion } from "../src/core/versions.js";
import { IE } from "../src/includes/ie_stats.js";
import { Actor, Game } from "../src/index.js";
import { importSavedGame } from "../src/plugins/GAMImporter/GAMImporter.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

// --- W6-A1: GivePartyGoldGlobal signed wrap --------------------------------------

test("r1626 W6-A1: givepartygoldglobal wraps the ieDword to signed for AddGold (Game.cpp:1414)", () => {
	let added = null;
	const runtime = {
		variables: { checkVariable: () => -5 },
		matching: { game: { addGold: (g) => (added = g) } },
	};
	// no actor: the full (negative) variable reaches AddGold as a signed int
	handlers.givepartygoldglobal(
		{ Type: 6 },
		{ string0Parameter: "G", string1Parameter: "GLOBAL" },
		runtime,
	);
	assert.equal(added, -5, "ieDword 0xfffffffb passed as int -5, not 4294967291");

	// actor with 50 gold: caps at the actor's gold, then signed 50
	const set = [];
	const act = { Type: 0, getStat: () => 50, getBase: () => 50, setBase: (_s, v) => set.push(v) };
	const rt2 = {
		variables: { checkVariable: () => -10 },
		matching: { game: { addGold: (g) => (added = g) } },
	};
	handlers.givepartygoldglobal(act, { string0Parameter: "G", string1Parameter: "GLOBAL" }, rt2);
	assert.deepEqual(set, [0]);
	assert.equal(added, 50);
});

// --- W6-1: bad spell-prot entry --------------------------------------------------

test("r1626 W6-1: out-of-range splprot index returns the USHRT_MAX bad entry (GameData.h:43)", () => {
	const gd = new GameData({ loadTable: () => null });
	const bad = gd.getSpellProt(999);
	assert.equal(bad.stat, 0xffff, "value-initialized stat = USHRT_MAX, so STI.INVALID fires");
	assert.equal(bad.value, 0);
	assert.equal(gd.getSpellProt(-1).stat, 0xffff, "negative idx misses too (unsigned upstream)");
});

// --- W6-2: Explode trailing '*' --------------------------------------------------

test("r1626 W6-2: explodeStar drops the trailing empty token (String.h:121–157)", () => {
	assert.deepEqual(explodeStar("ABC"), ["ABC"]);
	assert.deepEqual(explodeStar("A*B"), ["A", "B"]);
	assert.deepEqual(explodeStar("ABC*"), ["ABC"], "trailing '*' → one element, no RAND(1,0)");
	assert.deepEqual(explodeStar("*"), [""], "lone '*' → [''], the last empty is popped");
});

// --- module registry (guiopt F1/F2/F5, guimg G1 step 1) --------------------------

test("r1626: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/GUIMG are registered and resolvable", () => {
	for (const [mod, fn] of [
		["GUIOPT", "OpenQuitMsgWindow"],
		["GUIOPT", "OpenOptionsWindow"],
		["GUIMOVIE", "PlayPress"],
		["GUISAVE", "OpenSaveWindow"],
		["MenuWindow", "RestPress"],
		["GUIMG", "OpenMageWindow"],
	]) {
		assert.equal(typeof resolveGUIScriptFunction(mod, fn), "function", `${mod}.${fn} resolvable`);
	}
});

// --- SL-3: AnotherArea law --------------------------------------------------------

function gamWith(over = {}) {
	return {
		party: [],
		npcs: [],
		gameTimeSeconds: 0,
		whichFormation: 0,
		formations: [],
		partyGold: 0,
		npcAreaViewed: -1,
		weatherBits: 0,
		worldMapArea: "",
		currentLink: -1,
		reputation: 100,
		controlStatus: 0,
		expansion: 0,
		realTime: 0,
		globals: new Map(),
		kaputz: new Map(),
		journal: [],
		familiar: { resRefs: new Map() },
		beasts: null,
		savedLocations: [],
		planeLocations: [],
		...over,
	};
}

test("r1626 SL-3: AnotherArea follows CurrentArea only for the NPCAreaViewed PC, never PST (GAMImporter.cpp:179–182)", () => {
	const rec = {
		partyOrder: 0,
		creResRef: "C",
		pos: { x: 0, y: 0 },
		orientation: 0,
		talkCount: 0,
		modalState: 0,
		area: "AR0200",
		selected: 0,
	};
	// matching PC in party → override applies
	const g1 = new Game();
	importSavedGame(g1, gamWith({ party: [rec], npcAreaViewed: 0 }), [new Actor({})], [], "AR0200");
	assert.equal(g1.currentArea, "AR0200");
	assert.equal(g1.anotherArea, "AR0200", "viewed PC overrides → AnotherArea follows");

	// no matching PC → AnotherArea untouched
	const g2 = new Game();
	importSavedGame(g2, gamWith({ party: [], npcAreaViewed: 5 }), [], [], "AR0200");
	assert.equal(g2.anotherArea, undefined, "no NPCAreaViewed match → AnotherArea not clobbered");

	// PST: never, even with a match
	const g3 = new Game();
	importSavedGame(
		g3,
		gamWith({ gamVersion: GAMVersion.PST, party: [rec], npcAreaViewed: 0 }),
		[new Actor({})],
		[],
		"AR0200",
	);
	assert.equal(g3.currentArea, "AR0200");
	assert.equal(g3.anotherArea, undefined, "PST never sets AnotherArea here");
});

// --- IE import sanity (used above) ------------------------------------------------

test("r1626: IE.IE_GOLD import present (pin hygiene)", () => {
	assert.equal(typeof IE.IE_GOLD, "number");
});
