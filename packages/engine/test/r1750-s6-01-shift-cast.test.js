// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-14 S6-01 — ActionsWindow.SpellShiftPressed (ActionsWindow.py:1074–1127) hands
// GemRB.PrepareSpontaneousCast the spell's book type. Python passes Spell['BookType'],
// which ActionsWindow.py:1102 derives with UnshiftBookType(Type); the C++ binding then
// shifts it again (`1 << type`, GUIScript.cpp:11161–11167). The port passed the already
// shifted *mask* (Spellbook.py:32–73's `Type`), so a priest shift-cast rebuilt the
// spellinfo list from the wrong book (mask 1 = wizard book instead of index 0 = priest).
//
// BG2:EE's own clskills.2da sets SPONCAST to `*` (and ships no sponcast.2da), so the arm
// is unreachable on the default target's data. The pin therefore installs the small
// table set the feature needs, exactly as GemRB's own unhardcoded data describes it, and
// drives the real action bar against the real binding seam.

import assert from "node:assert/strict";
import test from "node:test";
import {
	ACT,
	bindActionsWindow,
	bootEngine,
	ControlAction,
	createWindowFromChu,
	extToType,
	IE_SPELL_TYPE_PRIEST,
	parseChu,
	Table,
	WindowManager,
} from "@gemrb-js/engine";
import { ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

/** clskills.2da as GemRB's spontaneous-casting games carry it: the class row names its
 * SPONCAST table. The replacement column for a level-1 priest spell is Cure Light Wounds. */
const CLSKILLS = new Table("2DA V1.0\n*\n\tSPONCAST\nCLERIC\tsponcast\n");
/** clastext.2da: CLASSID 3 (cleric) lives on the row named CLERIC; the class skills table is keyed
 * by that row (GUICommon.py:105–106). */
const CLASTEXT = new Table("2DA V1.0\n*\n\tCLASSID\nCLERIC\t3\n");
const SPONCAST = new Table("2DA V1.0\n*\n\t0\t1\n0\tSPPR103\tSPPR313\n1\tSPPR104\tSPPR319\n");
const EMPTY = new Table("2DA V1.0\n*\n\tVALUE\nROW\t0\n");

async function openClericBar() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember({
		classId: 3,
		level: 7,
		name: "CLERIC",
		abilities: { wis: 17 },
	});
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);
	const book = pc.spellbook;
	book.setMemorizableSpellsCount(4, 0, 0);
	// Bless first in the memorization order, so control 0 is the spell the shift presses;
	// its counterpart is Cure Light Wounds, i.e. replacement != memoized resref.
	assert.equal(eng.memorizeSpell(pc, 0, 0, "SPPR101"), true, "SPPR101 memorized");

	// the two tables the feature reads (CommonTables.py:16–56 loads them once per process)
	resetCommonTables();
	loadCommonTables({
		loadTable: (name) => {
			const n = String(name).toLowerCase();
			if (n === "clskills") return CLSKILLS;
			if (n === "clastext") return CLASTEXT;
			return EMPTY;
		},
		hasResource: (name) => String(name).toLowerCase() === "clastext",
		gameType: "bg2",
	});
	// ActionsWindow.py:1113 `SponCastTable.GetValue(...)` — one table, intercepted only here
	// so the rest of the boot keeps its real data.
	const realLoadTable = eng.gameData.loadTable.bind(eng.gameData);
	eng.gameData.loadTable = (name, silent) =>
		String(name).toLowerCase() === "sponcast" ? SPONCAST : realLoadTable(name, silent);

	let chu = null;
	for (const name of ["GUIW13", "GUIW10", "GUIW"]) {
		const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
		if (bytes) {
			chu = parseChu(bytes, name);
			break;
		}
	}
	assert.ok(chu, "the BG2:EE action-bar CHU resolves");
	const manager = new WindowManager();
	const win = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 3),
		{
			windowManager: manager,
			getString: eng.getString,
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
		},
	);
	const casts = [];
	const spontaneous = [];
	const displayed = [];
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		getFont: eng.cache.peekBamFont,
		gc: eng.control,
		vars: eng.dictionary,
		spellCast: (a, t, s) => {
			casts.push([t, s]);
			return eng.spellCast(a, t, s);
		},
		UseItem: (a, s, h, f) => eng.useItem(a, s, h, f),
		playSound: () => {},
		// GemRB.PrepareSpontaneousCast (GUIScript.cpp:11148–11168) — the port answers the
		// replacement's spellinfo index; capture the arguments the bar hands it.
		PrepareSpontaneousCast: (_pc, ref, type, level, replacement) => {
			spontaneous.push({ ref, type, level, replacement });
			return 0;
		},
		DisplayString: (ref, color, actor) => displayed.push({ ref, color, actor }),
	};
	bindActionsWindow(win, svc);
	return {
		svc,
		displayed,
		eng,
		pc,
		win,
		casts,
		spontaneous,
		restore: () => (eng.gameData.loadTable = realLoadTable),
	};
}

test("the shift-cast hands PrepareSpontaneousCast the book-type index, not the mask", async () => {
	const { eng, pc, win, casts, spontaneous, displayed, restore } = await openClericBar();
	try {
		const row = pc.getActionButtonRow(new Array(12));
		const castIdx = row.indexOf(ACT.CAST);
		assert.ok(castIdx >= 0, "the cleric row carries Cast");
		win.getControl(castIdx).performAction(ControlAction.Click);

		const spellButton = [...Array(12).keys()]
			.map((i) => win.getControl(i))
			.find((b) => b.picture && b.supportsAction(ControlAction.ShiftClick));
		assert.ok(spellButton, "a memorized priest spell icon is shown");
		// Spellbook.py:32–73 keeps the memorization order, so Bless is the first icon.
		assert.equal(win.getControl(0), spellButton, "Bless (SPPR101) occupies the first slot");
		spellButton.performAction(ControlAction.ShiftClick);

		assert.equal(spontaneous.length, 1, "the arm reached svc.PrepareSpontaneousCast");
		const call = spontaneous[0];
		assert.equal(call.ref.toUpperCase(), "SPPR101", "the memorized spell's resref");
		// GUIScript.cpp:11161–11167 shifts the type itself, so an *index* must arrive.
		assert.equal(
			call.type,
			IE_SPELL_TYPE_PRIEST,
			"the unshifted book-type index (0 = priest), not the 1<<0 mask",
		);
		assert.equal(call.level, 1, "the 1-based spell level (Spell['SpellLevel'])");
		assert.equal(call.replacement, "SPPR103", "the sponcast row for level 1, good column");

		// SpellPressed then casts with the *mask* and the replacement's spellinfo index
		// (ActionsWindow.py:1124–1127 — SpellIndex + 1000 * Type, Type being the mask).
		assert.deepEqual(casts[0], [1, 0], "spellPressed(pc, spell.type, replacementIndex)");
		assert.equal(displayed.length, 0, "only IWD2 announces the swap (ActionsWindow.py:1119)");
	} finally {
		restore();
		resetCommonTables();
		loadCommonTables({
			loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
			hasResource: () => false,
			gameType: "bg2",
		});
	}
});

test("IWD2 announces the spontaneous cast: DisplayString(39742, ColorWhite, pc) (ActionsWindow.py:1119–1120, CHU-72)", async () => {
	const { eng, pc, win, svc, displayed, restore } = await openClericBar();
	try {
		const row = pc.getActionButtonRow(new Array(12));
		win.getControl(row.indexOf(ACT.CAST)).performAction(ControlAction.Click);
		const spellButton = win.getControl(0);
		assert.ok(spellButton.supportsAction(ControlAction.ShiftClick));
		// Only the announcement is under test; the bar was built on the BG2:EE CHU.
		svc.gameType = "iwd2";
		spellButton.performAction(ControlAction.ShiftClick);
		assert.equal(displayed.length, 1);
		assert.equal(displayed[0].ref, 39742);
		assert.equal(displayed[0].actor, pc);
		assert.deepEqual(displayed[0].color, ColorWhite);
	} finally {
		restore();
		resetCommonTables();
		loadCommonTables({
			loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
			hasResource: () => false,
			gameType: "bg2",
		});
	}
});
