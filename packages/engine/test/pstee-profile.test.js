// SPDX-License-Identifier: GPL-2.0-or-later
// The PST:EE game profile (port extension, decisions.md 2026-12-14; audit
// docs/engine/archive/audits/audit-pstee-boot-2026-12-14.md). GemRB has no pstee type
// (GameCheck.py:48–49 names it, nothing else does), so the port composes one from classic pst:
// engine.lua engine_mode 3, pst's unhardcoded set, pst/clastext.2da above the game's own
// CLASTEXT (PSTEE-1), and the pst GUI scripts.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import {
	getBeastsIni,
	getMusicPlaylist,
	getProjectileServer,
	getQuestsIni,
	hasFeature,
} from "../src/core/Interface.js";
import {
	detectGameType,
	OVERRIDE_BY_TYPE,
	UNHARDCODED_BY_TYPE,
} from "../src/core/Resources/game-sources.js";
import { GUI_SCRIPT_GAME_DIR } from "../src/data/installations.js";
import { UNHARDCODED_BG2EE, UNHARDCODED_PST } from "../src/data/unhardcoded/index.js";
import { isAnyEE, isPST, isPSTEE } from "../src/GUIScripts/GameCheck.js";
import { createScrollbarArgs } from "../src/GUIScripts/GUIClasses.js";
import { GFFlags, MemoryStream, ParseBCS } from "../src/index.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

function installWith(engineLua) {
	const bytes = new TextEncoder().encode(engineLua);
	return {
		existsSync: (name) => name === "engine.lua",
		openSync: () => ({
			size: bytes.length,
			readSync: (offset, length) => bytes.subarray(offset, offset + length),
			close() {},
		}),
	};
}

test("PST:EE: engine_mode 3 selects pstee (its engine.lua:2)", () => {
	assert.equal(
		detectGameType(
			installWith('engine_name="Planescape Torment - Enhanced Edition"\nengine_mode=3\n'),
		),
		"pstee",
	);
});

test("PST:EE: pst's tables, pst's GUI scripts, and the pst + EE GameCheck answers", () => {
	assert.equal(UNHARDCODED_BY_TYPE.pstee["classes.2da"], UNHARDCODED_PST["classes.2da"]);
	for (const name of Object.keys(UNHARDCODED_PST)) {
		// PSTEE-6 adapts gemrb.ini and effects.ids; PSTEE-14 gemprjtl.ids, PSTEE-4 script.2da,
		// PSTEE-17 slottype.2da (its own 39-slot layout, pstee-slottype.test.js), PSTEE-21 the two
		// animation tables (r2192-pstee-first-area.test.js), PSTEE-30 randitem.2da (r2195).
		const adapted = ["gemrb.ini", "effects.ids", "gemprjtl.ids", "script.2da", "slottype.2da"];
		if ([...adapted, "avatars.2da", "stances.2da", "randitem.2da"].includes(name)) continue;
		assert.equal(UNHARDCODED_BY_TYPE.pstee[name], UNHARDCODED_PST[name], name);
	}
	assert.deepEqual(
		Object.keys(UNHARDCODED_BY_TYPE.pstee).sort(),
		[...Object.keys(UNHARDCODED_PST), "keymap.ini"].sort(), // PSTEE-8
	);
	assert.equal(GUI_SCRIPT_GAME_DIR.pstee, "pst");
	for (const module of ["Start", "GUIREC", "Game"]) {
		assert.equal(
			resolveGuiScriptModule("pstee", module),
			resolveGuiScriptModule("pst", module),
			module,
		);
	}
	const svc = { gameType: "pstee" };
	assert.equal(isPST(svc), true, "pstee takes every pst branch");
	assert.equal(isPSTEE(svc), true);
	assert.equal(isAnyEE(svc), true, "GameCheck.py:51–52");
	assert.equal(isPSTEE({ gameType: "pst" }), false);
	// GUIClasses.py:14–24 has no pstee row; PST:EE ships pst's CGSCRL1 (6 frames), so the port's
	// own row keeps pst's BAM and default order instead of the demo's absent scrlbar1.
	assert.deepEqual(createScrollbarArgs(svc), { bam: "CGSCRL1", frames: [0, 1, 2, 3, 4, 5] });
});

test("PSTEE-1/18: the override set is pst/clastext.2da plus the itemtype matrix", () => {
	// PSTEE-18 mounts a slot matrix above the install's own EE-format ITEMTYPE.2DA, the way
	// upstream's `override/bg2ee/itemtype.2da` shadows it for bgee/iwdee (game-sources.js r2280);
	// its rows are pinned by pstee-slottype.test.js.
	assert.deepEqual(Object.keys(OVERRIDE_BY_TYPE.pstee), ["clastext.2da", "itemtype.2da"]);
	assert.ok(parse2da(OVERRIDE_BY_TYPE.pstee["itemtype.2da"]).rowNames.length > 77);
	assert.equal(OVERRIDE_BY_TYPE.pstee["clastext.2da"], UNHARDCODED_PST["clastext.2da"]);
	// InitActorTables indexes levelStats (sized by classes.2da's rows) with CLASSID-1
	// (Actor.cpp:1980–1998): every classes.2da row must read a CLASSID in 0..rowCount.
	const classes = parse2da(UNHARDCODED_PST["classes.2da"]);
	const clastext = parse2da(OVERRIDE_BY_TYPE.pstee["clastext.2da"]);
	const id = clastext.columns.indexOf("CLASSID");
	for (const [row, name] of classes.rowNames.entries()) {
		const at = clastext.rowNames.indexOf(name);
		assert.ok(at >= 0, `${name} has a clastext row`);
		const value = Number(clastext.rowValues[at][id]);
		assert.ok(
			value >= 0 && value <= classes.rowNames.length,
			`${name} CLASSID ${value} (row ${row})`,
		);
	}
});

const path = gameFolder("Planescape Torment Enhanced Edition/");
test("PSTEE-1: a real PST:EE install boots as pstee", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`),
}, async () => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	assert.equal(eng.gameType, "pstee", "engine.lua engine_mode=3");
	// The mounted CLASTEXT is GemRB's pst table (LOWER = 19748 "Fighter"), not the game's.
	const clastext = eng.gameData.loadTable("clastext", true);
	assert.equal(clastext.queryField("FIGHTER", "LOWER"), "19748");
	assert.equal(clastext.queryField("BARD", "CLASSID"), "5");
	// PSTEE-6: the registry binds PST:EE's own numbers.
	assert.equal(eng.registry.opcodes[12]?.name, "Damage");
	assert.equal(eng.registry.opcodes[347]?.name, "MoveView");
	assert.equal(eng.registry.opcodes[383]?.name, "TransferHP");
	assert.equal(eng.registry.opcodes[354]?.name, "FlashScreen", "PSTEE-10");
	assert.equal(eng.registry.opcodes[375]?.name, "Overlay", "PSTEE-10");
	assert.equal(eng.registry.opcodes[358], null, "PSTEE-12: no upstream handler");
	// PSTEE-2/3: projectl.ids rows carry `// comment` tails; the names are the bare ResRefs.
	// PSTEE-14: where PST:EE ships its own .PRO, its projectl row stands (23 spwi101, 220 spwi207);
	// gemprjtl still wins everywhere else (ProjectileServer.cpp:50–55): 1 arrow, and 223, which
	// PST:EE names spwi301 but ships no .PRO for.
	const projectiles = getProjectileServer()?.projectiles ?? [];
	assert.equal(projectiles[23]?.resname, "spwi101");
	assert.equal(projectiles[220]?.resname, "spwi207");
	assert.equal(projectiles[189]?.resname, "ntoken");
	assert.equal(projectiles[1]?.resname, "arrow");
	assert.equal(projectiles[223]?.resname, "blight");
	// The loaded file is PST:EE's: no classic-PST implicit spell (GemRB's chromorb fired ORB).
	const orb = getProjectileServer().getProjectileByIndex(23);
	assert.equal(orb.successSpell?.toString() ?? "", "");
	assert.equal(String(orb.BAMRes1 ?? orb.bamRes1 ?? "").toUpperCase(), "S006CMBO");
	// PSTEE-15: PST:EE's own 0x54–0x63 words reach the projectile (copyProjectile carries them).
	assert.equal(orb.psteeFields?.thac0Bonus, 3);
	assert.equal(orb.psteeFields?.thac0BonusNonActor, -127);
	assert.deepEqual([orb.psteeFields?.angleMin, orb.psteeFields?.curveMax], [15, 2]);
	assert.equal(projectiles[270]?.resname, "spwi001");
	assert.equal(projectiles[298]?.resname, "spwi010");
	assert.ok(projectiles.every((p) => p.resname.length <= 8 && !p.resname.includes("/")));
	// PSTEE-11: the music list is the game's SONGLIST.2DA column 1 (Interface.cpp:1116–1117).
	assert.equal(getMusicPlaylist(1).toUpperCase(), "MAIN.MUS");
	assert.equal(getMusicPlaylist(35).toUpperCase(), "END_02.MUS");
	// PSTEE-7: the beast/quest INI feature is off, so neither file is looked for (Interface.cpp:588).
	assert.equal(hasFeature(GFFlags.HAS_BEASTS_INI), false);
	assert.equal(getBeastsIni(), null);
	assert.equal(getQuestsIni(), null);
});

/** effects.ids text → Map(opcode → name), the IDS reader's view (IDSImporter.cpp:21–33). */
function ids(text) {
	const out = new Map();
	for (const line of text.split("\n")) {
		const m = /^(0x[0-9a-f]+|\d+)\s+(\S+)/i.exec(line.trim());
		if (m) out.set(Number(m[1]), m[2]);
	}
	return out;
}

test("PSTEE-6/7/11: gemrb.ini is pst's with five keys changed", () => {
	const pst = parseIni(UNHARDCODED_PST["gemrb.ini"]);
	const pstee = parseIni(UNHARDCODED_BY_TYPE.pstee["gemrb.ini"]);
	const key = (ini, name) => ini.getKeyAsString("resources", name, "");
	assert.equal(
		key(pstee, "HasEEEffects"),
		"1",
		"PVRZ TIS, GAM V2.0 EE fields (TISImporter.cpp:45)",
	);
	assert.equal(key(pstee, "MaxFXOpcode"), "383", "bg2ee/gemrb.ini:64 says 383 in pstee");
	// PSTEE-11: PST:EE ships SONGLIST.2DA (Interface.cpp:1116–1122); PSTStateFlags stays below.
	assert.equal(key(pst, "HasSongList"), "0");
	assert.equal(key(pstee, "HasSongList"), "1", "the game's own SONGLIST.2DA");
	// PSTEE-7: no beast.ini/quests.ini in PST:EE, and its V2.0 saves have no room for GemRB's bestiary.
	assert.equal(key(pst, "HasBeastsINI"), "1");
	assert.equal(key(pstee, "HasBeastsINI"), "0");
	for (const name of [
		"HasKaputz",
		"OneByteAnimationID",
		"PSTStateFlags",
		"TextFont",
		"StepTime",
		"SoundFolders",
	]) {
		assert.equal(key(pstee, name), key(pst, name), `${name} stays pst's`);
	}
});

// The ParseBCS layout a script.2da selects (GameScript.cpp:1666–1696).
function bcsLayout(text) {
	const t = parse2da(text);
	const at = (row) => Number(t.rowValues[t.rowNames.indexOf(row)][0]);
	return {
		objectIDSCount: at("OBJECT_IDS_COUNT"),
		maxObjectNesting: at("MAX_OBJECT_NESTING"),
		extraParametersCount: at("EXTRA_PARAMETERS_COUNT"),
		hasAdditionalRect: at("ADDITIONAL_RECT") !== 0,
		hasTriggerPoint: at("TRIGGER_POINT") !== 0,
	};
}

test("PSTEE-4: pstee reads PST:EE's BG2-layout compiled scripts (audit-pstee-script-objects)", () => {
	assert.equal(UNHARDCODED_BY_TYPE.pstee["script.2da"], UNHARDCODED_BG2EE["script.2da"]);
	// The shapes every PST:EE BCS uses: 7 IDS fields (ea general race class specific gender
	// alignmen) + 5 filters, no rect; triggers without classic PST's [x,y] point.
	const object = '2 9 59 0 107 0 0 0 0 0 0 0 "Dhall"OB';
	const trigger = [
		"TR",
		'16399 0 0 0 0 "LOCALSsome_var" "" OB',
		'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
		"TR",
	];
	const read = (layout) => {
		const messages = [];
		const parser = new ParseBCS({ ...layout, log: (level, m) => messages.push(m) });
		const o = parser.decodeObject(object);
		const t = parser.readTrigger(
			new MemoryStream("t.bcs", new TextEncoder().encode(trigger.join("\r\n"))),
		);
		return { o, t, messages };
	};
	const ee = read(bcsLayout(UNHARDCODED_BY_TYPE.pstee["script.2da"]));
	assert.deepEqual(
		ee.o.objectFields.slice(0, 7),
		[2, 9, 59, 0, 107, 0, 0],
		"ea general race class specific",
	);
	assert.equal(ee.o.objectName, "Dhall");
	assert.equal(ee.t.string0Parameter, "localssome_var");
	assert.deepEqual(ee.messages, []);
	// Classic pst's table on the same lines: fields shift and the trigger strings are lost.
	const classic = read(bcsLayout(UNHARDCODED_PST["script.2da"]));
	// 9 fields are read where 7 are present: the first two filters are swallowed as gender/align.
	assert.deepEqual(classic.o.objectFields.slice(0, 9), [2, 9, 59, 0, 107, 0, 0, 0, 0]);
	assert.equal(classic.t.string0Parameter, "", "the [x,y] scan stops at the quote");
	assert.ok(classic.messages.some((m) => m.includes("confused parsing object")));
});

test("PSTEE-14: gemprjtl drops the 50 rows PST:EE ships its own .PRO for, and nothing else", () => {
	const rows = (text) =>
		new Map(
			text
				.split("\n")
				.filter((l) => /^\d+\s/.test(l))
				.map((l) => [Number.parseInt(l, 10), l.trim().split(/\s+/)[1]]),
		);
	const pst = rows(UNHARDCODED_PST["gemprjtl.ids"]);
	const pstee = rows(UNHARDCODED_BY_TYPE.pstee["gemprjtl.ids"]);
	assert.equal(pst.size - pstee.size, 50);
	for (const dropped of [23, 60, 61, 189, 220, 278, 286, 294])
		assert.equal(pstee.has(dropped), false);
	for (const [value, name] of pstee) assert.equal(name, pst.get(value), `row ${value} unchanged`);
	assert.equal(pstee.get(223), "BLIGHT", "no PST:EE .PRO for 223: GemRB's stays");
});

test("PSTEE-6/10: effects follow BG:EE numbering plus the nineteen PST mirrors", () => {
	const bg2ee = ids(UNHARDCODED_BG2EE["effects.ids"]);
	const pstee = ids(UNHARDCODED_BY_TYPE.pstee["effects.ids"]);
	// The 355 shared opcodes are BG:EE's: e.g. 186 is BG:EE's MoveToArea, not classic PST's
	// SetStatus, and 192–212 are BG:EE's effects, not the PST ones classic PST numbered there.
	for (const opcode of [5, 12, 41, 186, 192, 205, 212, 346, 367]) {
		assert.equal(pstee.get(opcode), bg2ee.get(opcode), `opcode ${opcode}`);
	}
	assert.equal(pstee.get(347), "MoveView", "PST:EE 347, not GemRB's Protection:Spell2 extension");
	assert.deepEqual(
		[352, 353, 355, 356, 369, 370, 373, 374, 376, 377, 378, 379, 380, 381, 382, 383].map((o) =>
			pstee.get(o),
		),
		[
			"ChangeBackground",
			"TintScreen",
			"HostileImage",
			"StopAllAction",
			"PlayBAM1",
			"PlayBAM2",
			"PlayBAM5",
			"SpecialEffect",
			"DetectEvil",
			"SpeakWithDead",
			"Prayer",
			"Curse",
			"Embalm",
			"JumbleCurse",
			"IronFist",
			"TransferHP",
		],
	);
	// PSTEE-10: the three in use that mirror a classic handler.
	assert.deepEqual(
		[354, 357, 375].map((o) => pstee.get(o)),
		["FlashScreen", "SetStatus", "Overlay"],
	);
	// 358 has no GemRB handler even for classic PST (PSTOpcodes.cpp:24); 348–351, 368 are unused.
	for (const opcode of [348, 349, 350, 351, 358, 368]) {
		assert.equal(pstee.has(opcode), false, `opcode ${opcode} stays unbound`);
	}
	// The Clashing-Opcodes rule (EffectQueue.cpp:106–109): no name binds twice.
	const names = [...pstee.values()].filter((name) => !name.startsWith("*"));
	assert.equal(new Set(names).size, names.length);
});
