// Saved CRE effects and spellbooks: pin the live import separately from byte codecs.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Effect, SF } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	encodeCreEffectV2,
	importEffect,
} from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { GameData } from "../src/core/GameData.js";
import { setUpdateScripts } from "../src/core/Interface.js";
import { Cre, importCreature } from "../src/plugins/CREImporter/CREImporter.js";

const creature = () => Object.assign(new Cre(), { hp: 10, maxHp: 10, constitution: 10 });

test("CRE inventory separates invalid indices from missing loot, cycles and no-drop rolls", () => {
	const errors = [];
	const gameData = new GameData({ log: (_level, _owner, text) => errors.push(text) });
	gameData.RtRows.set("rndnone", { ResRefs: ["no_drop"], WeightOdds: false });
	gameData.RtRows.set("rndloop", { ResRefs: ["RNDLOOP"], WeightOdds: false });
	const cre = creature();
	cre.scriptName = "testcre";
	cre.items = ["RNDMAG03", "RNDNONE", "RNDLOOP"].map((resRef) => ({ resRef }));
	cre.itemSlots = [0, 1, 2, 9, 0xffff];
	const actor = importCreature(cre, { gameData, log: (_level, text) => errors.push(text) });
	for (let slot = 1; slot <= 5; slot++) assert.equal(actor.inventory.getSlotItem(slot), null);
	assert.deepEqual(errors, [
		"Item RNDMAG03, named by a creature, is not in the game: left out",
		"Loop detected while generating random item: RNDLOOP",
		"CREImporter: Invalid item index (9) in testcre!",
	]);
});

test("CRE spellbook restores page stock, reverse known order and spent memorized flags", () => {
	const cre = creature();
	cre.knownSpells = [
		{ resRef: "A", type: 1, level: 0 },
		{ resRef: "B", type: 1, level: 1 },
		{ resRef: "C", type: 1, level: 0 },
	];
	cre.memorizedSpells = [
		{ resRef: "A", flags: 1 },
		{ resRef: "A", flags: 0 },
		{ resRef: "B", flags: 7 },
	];
	cre.spellPages = [
		{ type: 1, level: 1, slotCount: 1, afterEffects: 99, memorizedIndex: 2, memorizedCount: 1 },
		{ type: 1, level: 0, slotCount: 2, afterEffects: 88, memorizedIndex: 0, memorizedCount: 2 },
	];
	const actor = importCreature(cre);
	const low = actor.spellbook.getSpellMemorization(1, 0);
	assert.deepEqual(
		low.knownSpells.map((s) => s.SpellResRef),
		["C", "A"],
	);
	assert.deepEqual(
		low.memorizedSpells.map((s) => s.Flags),
		[1, 0],
	);
	assert.equal(low.SlotCount, 2);
	assert.equal(low.SlotCountWithBonus, 2, "Number2 is ignored as in GemRB");
	assert.equal(actor.spellbook.getMemorizedSpell(1, 1, 0).Flags, 7);
	assert.equal(cre.knownSpells.length, 3, "restoring does not consume the cached raw CRE");
	assert.equal(importCreature(cre).spellbook.getTotalKnownSpellsCount(), 3);
});

test("CRE spellbook diagnoses shared/dangling entries and rejects out-of-range spans", () => {
	const cre = creature();
	cre.knownSpells = [{ resRef: "ORPHAN", level: 2, type: 1 }];
	cre.memorizedSpells = [
		{ resRef: "SHARED", flags: 1 },
		{ resRef: "UNREFERENCED", flags: 0 },
	];
	cre.spellPages = [0, 1].map((type) => ({
		type,
		level: 0,
		slotCount: 0,
		afterEffects: 0,
		memorizedIndex: 0,
		memorizedCount: 1,
	}));
	const warnings = [];
	const actor = importCreature(cre, { log: (_level, text) => warnings.push(text) });
	assert.equal(actor.spellbook.getTotalMemorizedSpellsCount(), 1);
	assert.ok(warnings.some((s) => s.includes("Duplicate memorized")));
	assert.ok(warnings.some((s) => s.includes("Dangling known spell") && s.includes("ORPHAN")));
	assert.ok(warnings.some((s) => s.includes("Dangling spell") && s.includes("UNREFERENCED")));
	cre.spellPages[0].memorizedCount = 3;
	assert.throws(() => importCreature(cre), /out of bounds/);
});

test("CRE saved effects retain order and timing with normal V2 first-apply reset", () => {
	const cre = creature();
	const v1 = new Uint8Array(48);
	const view = new DataView(v1.buffer);
	view.setUint16(0, 18, true);
	view.setUint32(4, 2, true);
	v1[12] = 9;
	v1[18] = 100;
	cre.effects = [
		{ version: 1, bytes: v1 },
		encodeCreEffectV2({
			opcode: 233,
			parameter1: 1,
			parameter2: 96,
			timingMode: 0x1009,
			duration: 9876,
			firstApply: 7,
			sourceX: 0xffffffff,
			sourceY: 0xffffffff,
			posX: 12,
			posY: 34,
		}),
	];
	const actor = importCreature(cre);
	const [first, second] = actor.fxqueue.effects;
	assert.ok(first instanceof Effect && second instanceof Effect);
	assert.deepEqual(
		actor.fxqueue.effects.map((e) => e.Opcode),
		[18, 233],
	);
	assert.equal(first.Source.isInvalid(), true);
	assert.equal(first.Pos.isInvalid(), true);
	assert.equal(second.TimingMode, 0x1009);
	assert.equal(second.Duration, 9876);
	assert.equal(second.FirstApply, 0);
	assert.equal(second.Parameter5, 0);
	assert.deepEqual(
		[second.Source.x, second.Source.y, second.Pos.x, second.Pos.y],
		[-1, -1, 12, 34],
	);
	assert.equal(importCreature(cre, { useAsLibrary: true }).fxqueue.effects[1].Parameter5, 7);
});

test("EFF live imports apply classic save flags, V1 level bounds and legacy V2 opcodes", () => {
	const record = { opcode: 12, savingThrowType: SF.IGNORE_DIFFICULTY, diceSides: 3, diceThrown: 9 };
	const v1 = importEffect(record);
	assert.equal(v1.SavingThrowType, SF.LIMIT_EFFECT_STACKING);
	assert.deepEqual([v1.MinAffectedLevel, v1.MaxAffectedLevel], [3, 9]);
	assert.equal(
		importEffect(record, { hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS }).SavingThrowType,
		SF.IGNORE_DIFFICULTY,
	);
	assert.equal(importEffect({ version: 2, opcode: 458 }).Opcode, 0x24);
	assert.equal(
		importEffect({ version: 2, opcode: 187, variableName: "LOCAL" }).VariableName,
		"LOCAL",
	);
});

const enabled = process.env.GRB_TEST_DATA === "1";
const real = { skip: enabled ? false : "set GRB_TEST_DATA=1 for the BG2 demo disc" };
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(gameFolder("bg2-demo/game/")),
		compression: nodeCompression,
		logger: quiet,
		getMilliseconds: () => clock,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1903–1905)
	const tick = () => {
		clock += 67;
		eng.game.updateScripts();
		eng.timer.update();
	};
	return { eng, tick };
}

test(
	"campaign Imoen restores authored proficiency effects and saved spell stock",
	real,
	async () => {
		const { eng } = await boot();
		await eng.loadCampaignTemplate();
		await eng.cache.prefetchArea("AR0602");
		eng.game.getMap("AR0602", true);
		const imoen = eng.game.npcs.find((actor) => actor.creResRef === "IMOEN10");
		const raw = eng.cache.peekCreature("IMOEN10");
		assert.equal(imoen.spellbook.getTotalKnownSpellsCount(), raw.knownSpells.length);
		assert.equal(imoen.spellbook.getTotalMemorizedSpellsCount(), raw.memorizedSpells.length);
		assert.equal(imoen.getBase(96), 0);
		assert.equal(imoen.getStat(96), 1, "authored op233 proficiency applies on area load");
		assert.ok(imoen.fxqueue.effects.some((fx) => fx.Opcode === 233 && fx.Parameter2 === 96));
		assert.ok(
			eng.cache.peekSpell("SPWI112"),
			"her authored spells are ready before script casting",
		);
	},
);

test("an imported mephit casts a restored innate and spends one saved charge", real, async () => {
	const { eng, tick } = await boot();
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.Scripts.fill(null);
	map.actors.length = 0;
	const pc = eng.createPartyMember({ hp: 60 });
	eng.game.joinParty(pc);
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.Scripts.fill(null);
	foe.setPos({ x: 3700, y: 2878 }, true);
	map.addActor(foe, true);
	const stock = () =>
		foe.spellbook.spells
			.flat()
			.flatMap((page) => page.memorizedSpells)
			.filter((s) => s.SpellResRef.toUpperCase() === "SPIN939" && s.Flags).length;
	assert.equal(stock(), 2);
	const hp = pc.getStat(IE.IE_HITPOINTS);
	assert.equal(eng.castSpellCommand(foe, "SPIN939", pc), true);
	for (let i = 0; i < 300 && pc.getStat(IE.IE_HITPOINTS) === hp; i++) tick();
	assert.equal(stock(), 1, "the cast consumes one usable CRE memorization");
	assert.ok(pc.getStat(IE.IE_HITPOINTS) < hp, "its authored damage reaches the target");
});
