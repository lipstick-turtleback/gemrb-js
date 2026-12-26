// The class-skill gate behind the spellbook windows, pinned on the REAL BG2:EE
// tables. This exists because a harness fixture built its "cleric" with `classId: 5`
// and the whole book window silently disabled itself (`AdjustWindowVisibility`,
// `GUICommon.py:734–739`), which made a working panel look broken (the CHU audit's
// LIVE-1, disproven — see found-issues 13 and decisions.md 2026-12-02). The real
// `CLASS.IDS` mapping on BG2:EE is 1 MAGE, 2 FIGHTER, 3 CLERIC, 4 THIEF, 5 BARD, so a
// fixture that must pass a class-skill gate has to use the real id.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Window } from "../src/core/GUI/Window.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	adjustWindowVisibility,
	cantUseSpellbookWindow,
	getClassRowName,
} from "../src/GUIScripts/GUICommon.js";

test("BG2:EE class ids and the class-skill gate that disables a book window", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	resetCommonTables();
	try {
		const tables = loadCommonTables({
			gameType: eng.gameType,
			loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
			hasResource: (name, type) => eng.gameData.exists(name, type, true),
		});
		const svc = { gameType: eng.gameType, isEE: true };

		// GUICommon.py:342–356 resolves through classtext.2da's CLASSID column.
		assert.equal(getClassRowName(1, "class", tables), "MAGE");
		assert.equal(getClassRowName(2, "class", tables), "FIGHTER");
		assert.equal(getClassRowName(3, "class", tables), "CLERIC");
		assert.equal(getClassRowName(5, "class", tables), "BARD");
		assert.equal(getClassRowName(19, "class", tables), "SORCERER");

		// GUICommon.py:99–116 — a class with no book skill cannot use that book: the
		// bard has neither priest nor mage spells, the cleric and mage do.
		const actorOf = (classId) => ({
			getStat: (stat) => (stat === IE.IE_CLASS ? classId : 0),
		});
		const cleric = actorOf(3);
		const mage = actorOf(1);
		const bard = actorOf(5);
		assert.equal(cantUseSpellbookWindow(bard, svc, true, tables), true, "bard: no priest book");
		assert.equal(
			cantUseSpellbookWindow(bard, svc, false, tables),
			false,
			"bard: the shipped clsskill grants the arcane book (MAGESPELL = MXSPLBRD, not *)",
		);
		assert.equal(cantUseSpellbookWindow(cleric, svc, true, tables), false, "cleric casts");
		assert.equal(cantUseSpellbookWindow(mage, svc, false, tables), false, "mage casts");

		// GUICommon.py:734–739 — the gate above is exactly what disables the window,
		// which is why a wrong fixture class makes every click on the page do nothing.
		const win = new Window(new Region(new Point(0, 0), { w: 100, h: 100 }));
		adjustWindowVisibility(win, { validTarget: () => true }, true, svc);
		assert.equal(win.isDisabled(), true, "unusable book window is disabled");
		adjustWindowVisibility(win, { validTarget: () => true }, false, svc);
		assert.equal(win.isDisabled(), false, "usable book window is enabled");
	} finally {
		resetCommonTables();
	}
});
