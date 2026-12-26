// SPDX-License-Identifier: GPL-2.0-or-later
// r2103 — round 13 (audit: docs/engine/archive/audits/audit-round13-records-spellbook-travel-2026-12-16.md).
// WMT-1 (the ambush icon's ieDword sentinel), WMT-2/WMT-3 (the world-map service bags), LUREC-1 (the
// save row's seed stat), LUREC-2 (Table.GetValue's strtol base 0) and SPBK-2 (the CRE's resref bytes).
// SPBK-1 is already pinned behaviourally by gui-spellbook-window.test.js ("Erase removes the displayed
// spell"); this round only records that deviation.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { WMPAreaEntry, WMPAreaLink, WorldMap } from "@gemrb-js/formats/core/WorldMap.js";
import { bootEngine } from "../src/boot.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

// --- WMT-1 -------------------------------------------------------------------------------------

test("WMT-1: the ambush entry stores the ieDword sentinel, so the map icon stays drawable (WorldMap.cpp:431,44)", () => {
	// the guard compares the *pattern* (`IconSeq == (ieDword) -1`, WorldMap.cpp:44), so a JS
	// -1 walks into the animation factory and throws on cycles[-1]
	const bam = {
		getCycleSize: (seq) => {
			if (seq === -1) throw new TypeError("cycles[-1]");
			return seq === 0xffffffff ? 0 : 5;
		},
		getFrame: () => ({ FramesCount: 5 }),
	};
	const stale = new WMPAreaEntry();
	stale.IconSeq = -1;
	assert.throws(() => stale.getMapIcon(bam), /cycles\[-1\]/, "the JS -1 is the defect");
	const fixed = new WMPAreaEntry();
	fixed.IconSeq = 0xffffffff;
	assert.equal(fixed.getMapIcon(bam), null, "the ieDword sentinel answers no icon");
	// and SetEncounterArea stores that pattern (WorldMap.cpp:431 writes -1 into an ieDword)
	const src = readFileSync(new URL("../../formats/src/core/WorldMap.js", import.meta.url), "utf8");
	assert.match(src, /ae\.IconSeq = 0xffffffff;/);
});

// --- WMT-2 / WMT-3 --------------------------------------------------------------------------

test("WMT-2/WMT-3: the world-map bags carry the gamedata and the global reader", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const svc = eng.guiScriptSvc();
	// WorldMapControl.cpp:35 reads gamedata->GetAreaAlias off the control's service object,
	// which is this bag (createView's `svc`).
	assert.equal(typeof svc.getGameData, "function", "the alias probe has a GameData seam");
	assert.ok(svc.getGameData(), "…and the object itself");
	// WorldMap.cpp:520–541 needs Game::GetGlobal for the WORLDE rows.
	assert.equal(typeof eng.game?.getGlobal, "function", "the game answers GetGlobal");
});
