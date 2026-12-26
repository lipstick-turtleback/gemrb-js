// SPDX-License-Identifier: GPL-2.0-or-later
// Round r2091 — the PST load-path rows recorded open in found-issues.md.
//
//  - PST-SAVE-5: GAMImporter.cpp:184–188 resets the *global* PST scan range from the
//    protagonist's fighter level on load. Without it the range stays at the boot default
//    34 (Interface.cpp:1593–1596) instead of `(14 + LEVELFIGHTER) * 2`.
//  - PST-SAVE-6: the familiar block's accounting (GAMImporter.cpp:645–654) — PST sizes and
//    writes only the 260-byte bestiary; the 400-byte familiar table belongs to the others.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Game, MAZE_DATA_SIZE_HARDCODED } from "../src/core/Game.js";
import { setBeastsIni } from "../src/core/Interface.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { Scriptable } from "../src/core/Scriptable/Scriptable.js";
import { GAMVersion } from "../src/core/versions.js";
import { importSavedGame, parseGam, serializeGam } from "../src/plugins/GAMImporter/GAMImporter.js";

/** The minimal GAM record `importGame` reads, as r1626's fixture builds it. */
function gamWith(over = {}) {
	return {
		version: "GAMEV1.1",
		gameTimeSeconds: 0,
		whichFormation: 0,
		formations: new Array(5).fill(0),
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
		party: [],
		npcs: [],
		...over,
	};
}

function partyRecord(over = {}) {
	return {
		partyOrder: 0,
		creResRef: "C",
		pos: { x: 0, y: 0 },
		orientation: 0,
		talkCount: 0,
		modalState: 0,
		area: "AR0200",
		selected: 0,
		...over,
	};
}

test("PST-SAVE-5: a PST load takes the protagonist's fighter level into the global scan range (GAMImporter.cpp:184–188)", () => {
	const saved = Scriptable.VOODOO_VISUAL_RANGE;
	try {
		// TNO: IE_SPECIFIC 2, fighter level 13 → (14 + 13) * 2 = 54, the same expression
		// GemRB.SetCreatureStat writes for IE_LEVELFIGHTER (GUIScript.cpp).
		Scriptable.VOODOO_VISUAL_RANGE = 34; // the PST boot default (Interface.cpp:1593–1596)
		const tno = new Actor({});
		// getStat reads Modified (Actor.cpp:441–448), which is where the CRE import leaves the value.
		tno.BaseStats[IE.IE_SPECIFIC] = tno.Modified[IE.IE_SPECIFIC] = 2;
		tno.BaseStats[IE.IE_LEVELFIGHTER] = tno.Modified[IE.IE_LEVELFIGHTER] = 13;
		const game = new Game();
		importSavedGame(
			game,
			gamWith({ gamVersion: GAMVersion.PST, party: [partyRecord()] }),
			[tno],
			[],
			"AR0200",
		);
		assert.equal(
			Scriptable.VOODOO_VISUAL_RANGE,
			54,
			"protagonist resets the range from LEVELFIGHTER",
		);

		// A non-TNO party member (SPECIFIC 0) must not touch it, exactly like the oracle's guard.
		Scriptable.VOODOO_VISUAL_RANGE = 34;
		const other = new Actor({});
		other.BaseStats[IE.IE_SPECIFIC] = other.Modified[IE.IE_SPECIFIC] = 0;
		other.BaseStats[IE.IE_LEVELFIGHTER] = other.Modified[IE.IE_LEVELFIGHTER] = 13;
		const game2 = new Game();
		importSavedGame(
			game2,
			gamWith({ gamVersion: GAMVersion.PST, party: [partyRecord()] }),
			[other],
			[],
			"AR0200",
		);
		assert.equal(
			Scriptable.VOODOO_VISUAL_RANGE,
			34,
			"only SPECIFIC 2 (the PST protagonist) writes it",
		);

		// The arm is PST-only: a BG2 load with the same actor leaves the shared default alone.
		Scriptable.VOODOO_VISUAL_RANGE = 28;
		const bg2 = new Game();
		importSavedGame(
			bg2,
			gamWith({ gamVersion: GAMVersion.BG2, party: [partyRecord()] }),
			[tno],
			[],
			"AR0200",
		);
		assert.equal(Scriptable.VOODOO_VISUAL_RANGE, 28, "BG2 never takes the PST arm");
	} finally {
		Scriptable.VOODOO_VISUAL_RANGE = saved;
	}
});

test("PST-SAVE-6: a PST envelope ends at the 260-byte bestiary, with no 400-byte familiar table (GAMImporter.cpp:645–654,1164–1171)", () => {
	const saved = new Map();
	// A beast.ini (PST-only feature, globals.js:38) makes GetBeastsINI() non-null, which is the
	// only state in which the familiar block exists at all (PutGame :1217).
	setBeastsIni({ queryField: () => "", getRowCount: () => 0, entries: () => [] });
	try {
		const bytes = serializeGam({
			gamVersion: GAMVersion.PST,
			version: "GAMEV1.1",
			globals: new Map(),
			journal: [],
			beasts: null,
		});
		const gam = parseGam({ name: "x.gam", bytes }, { hasFeature: (f) => f === GFFlags.HAS_KAPUTZ });
		assert.equal(gam.gamVersion, GAMVersion.PST);
		// :596 header (0xb8) + :1147–1162 the packed maze + :645–654 the familiar block. For PST
		// PutFamiliars returns right after the bestiary (:1164–1171), so exactly 260 bytes follow.
		const familiarOffset = 0xb8 + MAZE_DATA_SIZE_HARDCODED;
		assert.equal(bytes.length, familiarOffset + 260, "PST familiar block is the bestiary only");
	} finally {
		setBeastsIni(saved.beasts ?? null);
	}
});
