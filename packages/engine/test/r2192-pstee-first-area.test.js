// SPDX-License-Identifier: GPL-2.0-or-later
// PSTEE-8, PSTEE-21…24 and AVT-1 — what stopped a PST:EE game between the menu and the first
// area: bodies, their colours, the keymap behind the option wheel, and New Life's Accept.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import {
	avatarTablesFromUnhardcoded,
	findAvatarRow,
	parseAvatarTables,
} from "../src/core/Avatars.js";
import { CharAnimations, PaletteType } from "../src/core/CharAnimations.js";
import { UNHARDCODED_PST, UNHARDCODED_PSTEE } from "../src/data/unhardcoded/index.js";
import { dispatchGuiScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

test("AVT-1: side tables are read by row index, so repeated row names all count", () => {
	const head = "2DA V1.0\n*\n";
	const row = (id) => `${id} A B C D 5 1 0 *`;
	const rows = parseAvatarTables({
		avatarsText: `${head}AT1 AT2 AT3 AT4 TYPE CIRCLE PALETTE SIZE\n${row("0x10")}\n${row("0x20")}\n`,
		// one id, two overrides: 0x2e does this in pst's own table (CharAnimations.cpp:170–192)
		stancesText: `${head}FROM TO\n0x10 1 2\n0x10 3 4\n`,
		// ranges that start at the same id (:128–156, :101–127)
		walksndText: `${head}SOUND COUNT MAX\n* WAL_A 1 0x10\n* WAL_B 2 0x20\n`,
	});
	assert.equal(rows[0].stanceOverride[1], 2);
	assert.equal(rows[0].stanceOverride[3], 4, "the second row of the same name");
});

test("PSTEE-21: PST:EE's 0xF0xx ids find the classic body with that low byte", () => {
	const table = (set) =>
		parseAvatarTables({ avatarsText: set["avatars.2da"], stancesText: set["stances.2da"] });
	const rows = table(UNHARDCODED_PSTEE);
	const classic = table(UNHARDCODED_PST);
	const prefixes = (from, id) => findAvatarRow(from, id, { oneByteAnimId: true }).prefixes;
	for (const id of [0x2a, 0x40, 0x59, 0x5c])
		assert.deepEqual(prefixes(rows, 0xf000 + id), prefixes(classic, id), id.toString(16));
	assert.deepEqual(prefixes(rows, 0xf100), prefixes(classic, 0xf000), "the Pillar of Skulls");
	assert.notDeepEqual(prefixes(rows, 0xf040), prefixes(rows, 0xf100), "not everybody is one");
});

test("PSTEE-23: the animation's own slot count wins over the missing COLORCOUNT", () => {
	const recoloured = (getColorSlots) => {
		const anims = new CharAnimations({
			getColorSlots,
			getPalette32: (i) => new Array(32).fill(i),
		});
		anims.AvatarsRowNum = 0;
		anims.AvatarTable = [{ AnimID: 0xf040, AnimationType: 56, PaletteType: "*" }];
		const at = [];
		anims.PartPalettes[PaletteType.MAIN] = { copyColors: (dest, pal) => at.push([dest, pal[0]]) };
		anims.Colors = [0x12121212, 0x41414141, 0x28282828, 0x55555555, 0, 0, 0];
		anims.setupColors(PaletteType.MAIN);
		return at;
	};
	assert.deepEqual(
		recoloured((id) => (id === 0xf040 ? 4 : 0)),
		[
			[128, 0x12],
			[160, 0x41],
			[192, 0x28],
			[224, 0x55],
		],
	);
	assert.deepEqual(
		recoloured(() => null),
		[],
		"no answer: the creature's own count, 0 here",
	);
});

test("PSTEE-24: PST's journal and spell books take the facade first, as the keymap calls them", () => {
	for (const [module, fn, pack] of [
		["GUIJRNL", "ToggleJournalWindow", "GUIJRNL"],
		["GUIMG", "ToggleSpellWindow", "GUIMG"],
		["GUIPR", "TogglePriestWindow", "GUIPR"],
		["GUIMA", "ToggleMapWindow", "GUIMA"],
		["GUIINV", "ToggleInventoryWindow", "GUIINV"],
		["GUIREC", "ToggleRecordsWindow", "GUIREC"],
		["GUIOPT", "ToggleOptionsWindow", "GUIOPT"],
	]) {
		const opened = [];
		const svc = {
			isPST: true,
			loadWindow(_id, name) {
				opened.push(name);
				return null;
			},
		};
		dispatchGuiScriptFunction(module, fn, "pst", svc);
		assert.deepEqual(opened, [pack], `${module}.${fn}`);
	}
});

const path = gameFolder("Planescape Torment Enhanced Edition/");
test("PSTEE-8, 22, 23: the real PST:EE install has its keys, its slots and a hero", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`),
}, async () => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	for (const [name, key, module] of [
		["inventory", "i", "GUIINV"],
		["journal", "j", "GUIJRNL"],
		["map", "m", "GUIMA"],
		["mage_spells", "w", "GUIMG"],
		["priest_spells", "p", "GUIPR"],
		["options", "o", "GUIOPT"],
		["character_stats", "s", "GUIREC"],
	]) {
		const bound = eng.keyMap.lookupFunction(name);
		assert.equal(bound?.key, key.charCodeAt(0), name);
		assert.equal(bound.moduleName, module);
	}

	// The host binds BG2's pages; PST has its own scripts for these rows.
	const host = [];
	eng.guiHooks.runKeymapFunction = (module) => {
		host.push(module);
		return true;
	};
	eng.guiHooks.resolveKey("m".charCodeAt(0), 0);
	eng.guiHooks.resolveKey("c".charCodeAt(0), 0); // MenuWindow: shared, so the host's
	assert.deepEqual(host, ["MenuWindow"]);

	// NewLife.py:53, :219 — both take the party slot.
	const svc = eng.guiScriptSvc();
	svc.createPlayer("charbase", 1);
	svc.fillPlayerInfo(1);
	const pc = eng.game.getPC(0, false);
	assert.ok(pc.anims, "the Nameless One has a body");

	const slots = pc.anims.services.getColorSlots;
	// F040.INI: clown=1 and four colours; F000: none; F00B: 144 twice; F03E: three -1 fillers.
	assert.deepEqual([0xf040, 0xf000, 0xf00b, 0xf03e].map(slots), [4, 0, 3, 4]);
});
