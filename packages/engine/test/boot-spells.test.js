// Boot spell pins (packages/engine-docs/mechanics/runtime/boot-order.md "spellcasting"): the ported cast
// chain (Spell action → castSpell → spellCast → projectile → payload) driven on
// the real demo disc — Magic Missile damages and depletes, Bless buffs the party
// through an area projectile, and the chargen spellbook/slots are rule-derived.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { importSpell } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { setUpdateScripts } from "../src/core/Interface.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

async function bootSpellArena() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0;
	map.Scripts.fill(null); // isolate from the intro script
	const pump = (ticks) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
		}
	};
	return { eng, map, pump };
}

const usable = (book, type, level) =>
	book.spells[type][level].memorizedSpells.filter((m) => m.Flags).length;

test("importSpell maps the SPL record onto the engine Spell (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootSpellArena();
	const spl = eng.gameData.getSpell("SPWI112", true);
	assert.ok(spl, "engine Spell object (not the raw parsed record)");
	assert.equal(spl.SpellType, 1, "wizard");
	assert.equal(spl.SpellLevel, 1);
	assert.notEqual(spl.SpellDesc, 0xffffffff, "description strref imported");
	assert.ok(eng.getString(spl.SpellDesc).length > 0, "description resolves to text");
	assert.equal(spl.ext_headers.length, 5, "one header per caster-level band");
	// "for some odd reasons 0 and 1 are the same" — the single decrement happens once
	// in GetExtHeader (SPLImporter.cpp:171): disk raw 68 → engine 67 (r1621: the
	// parse-level decrement was removed; decrementing in both places gave 66)
	assert.equal(spl.ext_headers[0].ProjectileAnimation, 67, "disk 68 → engine 67, decremented once");
	const fx = spl.ext_headers[0].features[0];
	assert.equal(fx.Opcode, 12, "damage feature mapped");
	assert.equal(fx.DiceThrown, 2);
	assert.equal(fx.DiceSides, 2);
	assert.equal(fx.Target, 2, "FX_TARGET_PRESET");
	// ITM feature blocks ride the same mapper
	const sword = eng.gameData.getItem("SW1H01", true);
	assert.ok(sword.equipping_features.length > 0, "equipping feature block imported");
});

test("chargen spellbook: wizard slots + known/memorized starting spells (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootSpellArena();
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		name: "MAGE",
		abilities: { int: 17, con: 12 },
	});
	assert.equal(mage.spellbook.getMemorizableSpellsCount(1, 0), 4, "MXSPLWIZ level 7 → 4 L1 slots");
	assert.equal(mage.spellbook.getKnownSpellsCount(1, 0), 2);
	assert.equal(usable(mage.spellbook, 1, 0), 2, "both starting spells memorized usable");
	assert.ok(mage.spellbook.haveSpell("SPWI112", 0));
	const cleric = eng.createPartyMember({
		classId: 3,
		level: 7,
		name: "CLERIC",
		abilities: { wis: 17, con: 14 },
	});
	assert.ok(cleric.spellbook.getMemorizableSpellsCount(0, 0) >= 3, "MXSPLPRS priest slots");
	assert.ok(cleric.spellbook.haveSpell("SPPR101", 0));
});

test("Magic Missile: cast → projectile → damage, spell depletes (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootSpellArena();
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		name: "MAGE",
		abilities: { int: 17, con: 12 },
	});
	mage.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(mage, true);
	eng.game.joinParty(mage);
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3720, y: 2878 }, true);
	map.addActor(foe, true);
	foe.Scripts.fill(null);
	const hp0 = foe.getStat(IE.IE_HITPOINTS);
	assert.ok(eng.castSpellCommand(mage, "SPWI112", foe));
	pump(100);
	assert.ok(foe.getStat(IE.IE_HITPOINTS) < hp0, "Magic Missile damaged the target");
	assert.ok(foe.LastDamage >= 2, "2d2 damage dice rolled (EFFECT_DICED)");
	assert.equal(usable(mage.spellbook, 1, 0), 1, "one memorization depleted");
});

test("Cure Light Wounds: touch-range heal without a bogus approach (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootSpellArena();
	const cleric = eng.createPartyMember({
		classId: 3,
		level: 7,
		animId: 0x6003,
		name: "CLERIC",
		abilities: { wis: 17, con: 14 },
	});
	cleric.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(cleric, true);
	eng.game.joinParty(cleric);
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3700, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	fighter.damage(10, 0, null, 0, 0, 0, 0);
	const hpBefore = fighter.getStat(IE.IE_HITPOINTS);
	assert.ok(hpBefore < fighter.getStat(IE.IE_MAXHITPOINTS), "fighter wounded");
	// 34px apart: both-circles PersonalDistance (Core.cpp:84–98) is already within
	// the 1ft touch range — the cast must not demand an approach (the one-circle
	// overload sent the caster into a blocked-goal pathfind and abandoned the action).
	eng.castSpellCommand(cleric, "SPPR103", fighter);
	pump(200);
	assert.ok(fighter.getStat(IE.IE_HITPOINTS) > hpBefore, "Cure Light Wounds healed");
	assert.equal(cleric.Pos.x, 3666, "caster stayed put (touch range already met)");
	assert.equal(usable(cleric.spellbook, 0, 0), 1, "one priest memorization depleted");
});

test("Bless: area projectile buffs the party, bonus does not accumulate (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootSpellArena();
	const cleric = eng.createPartyMember({
		classId: 3,
		level: 7,
		animId: 0x6003,
		name: "CLERIC",
		abilities: { wis: 17, con: 14 },
	});
	cleric.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(cleric, true);
	eng.game.joinParty(cleric);
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3700, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	const before = fighter.ToHit.total;
	eng.castSpellCommand(cleric, "SPPR101", fighter);
	pump(250); // the Bless explosion carries a 100-tick animation delay
	assert.equal(fighter.ToHit.total, before - 1, "Bless gives +1 to hit (THAC0 -1)");
	assert.ok(fighter.Modified[IE.IE_STATE_ID] & IE.STATE_BLESS, "blessed state set");
	assert.equal(usable(cleric.spellbook, 0, 0), 1, "one priest memorization depleted");
	// ResetStats resets ToHit boni each refresh — the bonus must not stack
	pump(100);
	assert.equal(fighter.ToHit.total, before - 1, "bonus stable across refreshes");
});
