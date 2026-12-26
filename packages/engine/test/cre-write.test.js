// SPDX-License-Identifier: GPL-2.0-or-later
// CREImporter::PutActor: a loaded BG2 creature written back from the live actor.

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import {
	decodeCreEffect,
	encodeCreEffectV2,
} from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { CREVersion } from "../src/core/versions.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";
import {
	Cre,
	exportCreature,
	importCharacter,
	importCreature,
	parseCre,
	putActor,
	putCharacter,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

const slottype = parse2da(UNHARDCODED_BG2EE["slottype.2da"], "slottype");
const services = { gameData: { loadTable: (name) => (name === "slottype" ? slottype : null) } };

function sameBytes(actual, expected) {
	const n = Math.max(actual.length, expected.length);
	for (let i = 0; i < n; i++) {
		if (actual[i] !== expected[i])
			assert.fail(
				`byte 0x${i.toString(16)}: ${actual[i]} !== ${expected[i]} (lengths ${actual.length}/${expected.length})`,
			);
	}
}

/** A BG2 creature written the way PutActor lays it out. */
function creature() {
	const cre = new Cre();
	Object.assign(cre, {
		longStrRef: 12345,
		shortStrRef: 12346,
		flags: 0x8000,
		xpValue: 420,
		xp: 9000,
		gold: 77,
		state: 0,
		hp: 31,
		maxHp: 40,
		animId: 0x6200,
		colors: [1, 2, 3, 4, 5, 6, 7],
		totSceff: 1,
		smallPortrait: "NIMOENS",
		largePortrait: "NIMOENL",
		reputation: 12,
		hideInShadows: 15,
		naturalAc: 6,
		effectiveAc: 6,
		acMods: [0, -1, 2, 0],
		thac0: 17,
		numAttacks: 6, // 1.5 APR: stored 6, live 1, written back as 6
		saves: [11, 12, 13, 14, 15],
		resistances: [0, 0, 0, 0, 5, 0, 0, -10, 0, 0, 0],
		skills: [10, 20, 30, 40, 50, 60, 70, 3, 0, -2],
		tracking: 4,
		turnUndead: 9,
		level: 5,
		level2: 4,
		level3: 0,
		sexByte: 2,
		strength: 17,
		strengthExtra: 50,
		intelligence: 14,
		wisdom: 12,
		dexterity: 18,
		constitution: 10,
		charisma: 15,
		morale: 10,
		moraleBreak: 5,
		racialEnemy: 112,
		moraleRecovery: 60,
		kit: 0x4000,
		scripts: ["IMOENO", "", "", "", "DPLAYER2"],
		ea: 2,
		general: 1,
		race: 1,
		class: 13, // MAGE_THIEF
		specific: 2,
		sex: 2,
		alignment: 0x22,
		globalId: 7,
		localId: 9,
		dialogResRef: "IMOEN2J",
	});
	cre.proficiencies = Array.from({ length: 20 }, (_, i) => i % 3);
	cre.strrefs = Uint32Array.from({ length: 100 }, (_, i) => (i % 7 ? 0xffffffff : 1000 + i));
	cre.scriptNameRaw = new Uint8Array(32);
	new TextEncoder().encodeInto("Imoen2", cre.scriptNameRaw);
	cre.scriptName = "Imoen2";
	// every BG2 page (priest 7, wizard 9, innate 1), in PutSpellPages order
	const pages = [
		...Array.from({ length: 7 }, (_, level) => ({ type: 0, level })),
		...Array.from({ length: 9 }, (_, level) => ({ type: 1, level })),
		{ type: 2, level: 0 },
	];
	cre.knownSpells = [
		{ resRef: "SPWI112", level: 0, type: 1 },
		{ resRef: "SPWI110", level: 0, type: 1 },
		{ resRef: "SPWI211", level: 1, type: 1 },
		{ resRef: "SPIN101", level: 0, type: 2 },
	];
	cre.memorizedSpells = [
		{ resRef: "SPWI112", flags: 1 },
		{ resRef: "SPWI110", flags: 0 },
		{ resRef: "SPWI211", flags: 1 },
	];
	let index = 0;
	cre.spellPages = pages.map(({ type, level }) => {
		const count = type === 1 && level === 0 ? 2 : type === 1 && level === 1 ? 1 : 0;
		const slots = type === 1 && level < 2 ? 3 - level : 0;
		const page = {
			type,
			level,
			slotCount: slots,
			afterEffects: slots,
			memorizedIndex: index,
			memorizedCount: count,
		};
		index += count;
		return page;
	});
	// slottype rows 2 (armor, SAVEORDER 1), 18 (cloak, 9) and 10 (weapon 1, 10)
	cre.items = [
		{ resRef: "LEAT04", expiredDays: 0, charge1: 0, charge2: 0, charge3: 0, flags: 1 },
		{ resRef: "CLCK02", expiredDays: 0, charge1: 0, charge2: 0, charge3: 0, flags: 0 },
		{ resRef: "SW1H04", expiredDays: 0, charge1: 3, charge2: 0, charge3: 0, flags: 0 },
	];
	cre.itemSlots.fill(0xffff);
	cre.itemSlots[1] = 0;
	cre.itemSlots[17] = 1;
	cre.itemSlots[9] = 2;
	cre.itemSlots[38] = 0;
	cre.itemSlots[39] = 0;
	// a permanent strength bonus, written the way PutEffectV2 writes it
	cre.effects = [
		encodeCreEffectV2({
			opcode: 44,
			target: 1,
			parameter1: 1,
			timingMode: 9,
			probabilityMax: 100,
			resource: "SPWI112",
			sourceRef: "RING05",
			sourceX: 0xffffffff,
			sourceY: 0xffffffff,
			posX: 0xffffffff,
			posY: 0xffffffff,
			inventorySlot: 0xffffffff,
		}),
	];
	cre.emptyOffsets = { known: 0, memorization: 0, memorized: 0, items: 0, effects: 0 };
	return serializeCre(cre);
}

function load(bytes) {
	return importCreature(parseCre({ name: "IMOEN2", bytes }), services);
}

test("a loaded BG2 creature writes back to the same CRE bytes from the live actor", () => {
	const bytes = creature();
	const actor = load(bytes);
	assert.equal(actor.creVersion, CREVersion.V1_1, "TotSCEFF marks BG2's V1.0");
	assert.equal(actor.BaseStats[IE.IE_UNDEADLEVEL], 9, "the 21st proficiency byte");
	assert.equal(actor.BaseStats[IE.IE_LEVEL2], 4);
	assert.equal(actor.BaseStats[IE.IE_MORALEBREAK], 5);
	assert.equal(actor.BaseStats[IE.IE_HATEDRACE], 112);
	assert.equal(actor.BaseStats[IE.IE_MORALERECOVERYTIME], 60);
	sameBytes(putActor(actor, services), bytes);
});

test("PutActor follows live changes: locals become variable effects, BG1 skips V2", () => {
	const actor = load(creature());
	actor.BaseStats[IE.IE_GOLD] = 5;
	actor.locals.set("Imoen_talked", 3);
	const cre = exportCreature(actor, services);
	assert.equal(cre.gold, 5);
	const variable = decodeCreEffect(cre.effects.at(-1).bytes);
	assert.equal(cre.effects.length, 2);
	assert.equal(variable.opcode, 187);
	assert.equal(variable.parameter1, 3);
	assert.equal(variable.timingMode, 1, "HoW needs a nonzero timing");
	assert.equal(variable.variableName, "IMOEN_TALKED");
	// once the var effect exists, the local is not duplicated
	const parsed = parseCre({ name: "x", bytes: serializeCre(cre) });
	const reloaded = importCreature(parsed, services);
	reloaded.locals.set("IMOEN_TALKED", 3);
	assert.equal(exportCreature(reloaded, services).effects.length, 2);

	// LOCALS-1: a record that already ran is spent; the local itself is written instead, so a second
	// save before the map's clean-up does not lose the variable, and a changed value wins.
	const spent = reloaded.fxqueue.effects.find((fx) => fx.Opcode === 187);
	spent.TimingMode = FX_DURATION.JUST_EXPIRED;
	reloaded.locals.set("IMOEN_TALKED", 4);
	const again = exportCreature(reloaded, services);
	const records = again.effects
		.map((e) => decodeCreEffect(e.bytes))
		.filter((e) => e.opcode === 187);
	assert.deepEqual(
		records.map((e) => [e.parameter1, e.timingMode]),
		[[4, 1]],
	);
	// an older save already holds the spent timing: it is revived on load
	const old187 = again.effects.at(-1);
	new DataView(old187.bytes.buffer, old187.bytes.byteOffset).setUint16(0x1c, 11, true);
	assert.equal(decodeCreEffect(old187.bytes).timingMode, FX_DURATION.JUST_EXPIRED);
	const revived = importCreature(parseCre({ name: "x", bytes: serializeCre(again) }), services);
	assert.equal(revived.fxqueue.effects.find((fx) => fx.Opcode === 187).TimingMode, 1);

	// A BG1 creature (no TotSCEFF) keeps 48-byte effects and writes NONE for no dialog.
	const bg1 = load(creature());
	bg1.creVersion = CREVersion.V1_0;
	bg1.setDialog("");
	bg1.Dialog = "";
	const old = exportCreature(bg1, services);
	assert.equal(old.totSceff, 0);
	assert.equal(old.effects[0].bytes.length, 48);
	assert.equal(old.dialogResRef, "NONE");

	bg1.creVersion = CREVersion.V9_0;
	assert.throws(() => exportCreature(bg1, services), /Cannot write CRE version/);
});

test("PutInventory lists items in slottype SAVEORDER whatever the loaded order", () => {
	const parsed = parseCre({ name: "IMOEN2", bytes: creature() });
	// the cloak first, then the weapon, then the armor
	parsed.items = [parsed.items[1], parsed.items[2], parsed.items[0]];
	parsed.itemSlots[17] = 0;
	parsed.itemSlots[9] = 1;
	parsed.itemSlots[1] = 2;
	const cre = exportCreature(importCreature(parsed, services), services);
	assert.deepEqual(
		cre.items.map((item) => item.resRef),
		["LEAT04", "CLCK02", "SW1H04"],
	);
	assert.deepEqual([cre.itemSlots[1], cre.itemSlots[17], cre.itemSlots[9]], [0, 1, 2]);
});

test("PutActor character mode keeps the BG headers, names and quick slots", () => {
	const actor = importCreature(parseCre({ name: "IMOEN2", bytes: creature() }), services);
	actor.createStats();
	actor.PCStats.QuickWeaponSlots[1] = 12;
	actor.PCStats.QuickWeaponHeaders[1] = 3;
	actor.PCStats.QuickSpells[1] = "SPWI105";
	actor.PCStats.QuickItemSlots[1] = 20;
	actor.PCStats.QuickItemHeaders[1] = 2;
	for (const [version, signature, name, encoding] of [
		[CREVersion.V1_0, "CHR V1.0", "Élodie", "windows-1252"],
		[CREVersion.V1_1, "CHR V2.0", "章子", "utf-8"],
	]) {
		actor.creVersion = version;
		actor.setName(name, 0);
		const bytes = putCharacter(actor, services, encoding);
		const header = new DataView(bytes.buffer);
		assert.equal(new TextDecoder().decode(bytes.subarray(0, 8)), signature);
		assert.equal(header.getUint32(40, true), 0x64);
		assert.equal(header.getUint32(44, true), bytes.length - 0x64);
		assert.equal(header.getUint16(50, true), 12);
		assert.equal(header.getUint16(58, true), 3);
		assert.equal(header.getUint16(90, true), 20);
		assert.equal(header.getUint16(96, true), 2);
		sameBytes(bytes.subarray(0x64), putActor(actor, services));
		const restored = importCharacter({ name: "Hero.chr", bytes }, services, 1, encoding);
		assert.equal(restored.getShortName(), name);
		assert.equal(restored.PCStats.QuickSpells[1], "SPWI105");
	}
});
