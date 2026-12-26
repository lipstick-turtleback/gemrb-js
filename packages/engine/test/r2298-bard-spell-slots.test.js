// SPDX-License-Identifier: GPL-2.0-or-later
// r2298 (MECH-1): the facade's chargen and level-up slot law reads the MXSPL tables by row
// *label*, as SetupSpellLevels (Spellbook.py:648, bg2/CharGen6.py:49,89) and GetNewSpells
// (LevelUp.py:638–639) do. MXSPLBRD has no row "1" (bards cast from level 2). The old wizard
// branch read `GetValue(Level-1, i)` by index, the ReactivateBaseClass addressing
// (LevelUp.py:572), so it handed a bard the next level's slots.
import assert from "node:assert/strict";
import test from "node:test";
import { setupSpellSlots } from "../src/core/CharGen.js";
import { IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";

// a two-column wizard table that, like MXSPLBRD, starts at level 2
const MXSPLTST = new Table("2DA V1.0\n0\n1 2\n2 1 0\n3 2 0\n4 2 1\n", "MXSPLTST");
const CLSKILLS = new Table(
	"2DA V1.0\n*\nDRUIDSPELL CLERICSPELL MAGESPELL\nBARD * * MXSPLTST\n",
	"CLSKILLS",
);

const fakeBard = () => {
	const counts = new Map();
	return {
		counts,
		spellbook: {
			getMemorizableSpellsCount: (type, level) => counts.get(`${type}:${level}`) ?? 0,
			setMemorizableSpellsCount: (n, type, level) => counts.set(`${type}:${level}`, n),
		},
	};
};
const gameData = {
	loadTable: (name) => ({ clskills: CLSKILLS, MXSPLTST })[name] ?? null,
};

test("the wizard slot table is read by row label, so a missing low row means no slots", () => {
	const want = { 1: [0, 0], 2: [1, 0], 3: [2, 0], 4: [2, 1], 9: [0, 0] };
	for (const [level, [first, second]] of Object.entries(want)) {
		const bard = fakeBard();
		setupSpellSlots(bard, gameData, {}, [{ name: "BARD", level: Number(level) }]);
		assert.deepEqual(
			[
				bard.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0),
				bard.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 1),
			],
			[first, second],
			`level ${level}: the row labelled "${level}" (absent rows read the default 0)`,
		);
		// only the table's own columns are written (no reads past column 2)
		assert.ok(
			[...bard.counts.keys()].every((k) => k === "1:0" || k === "1:1"),
			`level ${level}: wrote ${[...bard.counts.keys()]}`,
		);
	}
});

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("a created BG2:EE bard gets MXSPLBRD's slots for its level", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/index.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	const brd = eng.gameData.loadTable("mxsplbrd", true);
	assert.equal(brd.getRowIndex("1"), -1, "MXSPLBRD has no level-1 row");
	for (const level of [1, 2, 5, 9, 13, 20]) {
		const pc = eng.createPartyMember({ classId: 5 /* BARD */, level, name: "B" });
		for (let i = 0; i < brd.getColumnCount(); i++) {
			const r = brd.getRowIndex(String(level));
			const want = r < 0 ? 0 : brd.queryFieldSigned(r, i);
			assert.equal(
				pc.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, i, false),
				want,
				`bard level ${level}, spell level ${i + 1}`,
			);
		}
	}
});
