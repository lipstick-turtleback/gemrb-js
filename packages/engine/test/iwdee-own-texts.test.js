// SPDX-License-Identifier: GPL-2.0-or-later
// IWD:EE was told in the words of BG2:EE: a hero was the child of a god (CLASSBIO-1), a shaman's dance and a wild
// mage had no name (IWDTEXT-1). With the game itself, GRB_TEST_IWDEE=1, the numbers are read from its own dialog.tlk.
import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { LSR_FULL } from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import { OVERRIDE_BY_TYPE } from "../src/data/installations.js";
import { UNHARDCODED_BG2EE, UNHARDCODED_IWDEE } from "../src/data/unhardcoded/index.js";
import {
	bioStrRefSlot,
	classBiographyRef,
	defaultBiographyRef,
} from "../src/GUIScripts/GUIRECCommon.js";
import { scrollFailureRef } from "../src/GUIScripts/InventoryCommon.js";
import { gameProfile, textRef } from "../src/games/index.js";

const ClassText = new Table(`2DA V1.0
-1
                CLASSID KITID  BIOGRAPHY FALLEN
FIGHTER         2       16384  11        0
KENSAI          2       3      12        0
WIZARD_SLAYER   2       2      -1        0
PALADIN         6       16384  21        0
FALLEN_PALADIN  6       16384  22        1
INVOKER         1       2048   31        0
MAGE            1       16384  32        0
BARBARIAN       2       1073741824 41    0
SHAMAN          21      16384  -1        0`);
const KitList = new Table(`2DA V1.0
*
ROWNAME UNUSABLE
0 RESERVE *
1 BERSERKER 0x1
2 WIZARD_SLAYER 0x2
3 KENSAI 0x4
4 INVOKER 0x800
5 BARBARIAN 0x40000000`);
const hero = (CLASS, KIT = 0x4000) => ({
	getStat: (stat) => ({ [IE.IE_CLASS]: CLASS, [IE.IE_KIT]: KIT })[stat] ?? 0,
});
const story = (...who) => classBiographyRef(hero(...who), { ClassText, KitList });

test("CLASSBIO-1: the story is that of the kit, else of the class, never of the fallen", () => {
	assert.equal(story(2), 11);
	assert.equal(story(2, 0x4003), 12, "a kit by its row");
	assert.equal(story(2, 0x4002), 11, "a kit without one");
	assert.equal(story(2, 0x40000000), 41, "the barbarian by the value");
	assert.equal(story(6), 21);
	assert.equal(story(1, 0x800), 31, "a school, though its class comes later");
	assert.equal(story(1), 32);
	assert.equal(story(21), 0);
});

test("CLASSBIO-1: the other games keep their one story, and it is kept in slot 74", () => {
	assert.equal(defaultBiographyRef({ gameType: "bg2ee" }, hero(2)), 33347);
	assert.equal(defaultBiographyRef({ gameType: "bgee" }, hero(2)), 24415);
	assert.equal(bioStrRefSlot({ gameType: "iwdee" }), 74);
});

test("SURGETEXT-1: BG1:EE and IWD:EE name their own text for every surge that BG2:EE has", () => {
	const numbers = (game) =>
		OVERRIDE_BY_TYPE[game]["wildmag.2da"]
			.split("\n")
			.map((line) => /^\d+\s+\S+\s+(\S+)/.exec(line)?.[1])
			.filter(Boolean)
			.map(Number);
	assert.equal(numbers("bg2ee").length, 100);
	for (const [game, low, high] of [
		["bgee", 31718, 31807],
		["iwdee", 35547, 37820],
	]) {
		const own = numbers(game);
		assert.equal(own.length, 100);
		assert.ok(own.every((ref) => ref >= low && ref <= high));
	}
});

test("RECORDROWS-1, FIRSTHP-1: IWD:EE takes what BG1:EE needed for its thieves and its first level", () => {
	for (const id of ["RECORDROWS-1", "FIRSTHP-1"])
		assert.ok(gameProfile({ gameType: "iwdee" }).corrections.has(id), id);
});

test("DMGTEXT-1, IWDPRO-1: no history of Halruaa in a fight, and the game's own projectiles", () => {
	const row = (tables, key) =>
		new RegExp(`^${key}\\s+(-?\\d+)`, "m").exec(tables["strings.2da"])?.[1];
	assert.equal(row(UNHARDCODED_BG2EE, "DMG_MAGICFIRE"), "103092");
	assert.equal(row(UNHARDCODED_BG2EE, "DMG_MAGICCOLD"), "103093");
	assert.equal(row(UNHARDCODED_BG2EE, "TRACKINGFAILED"), "72749");
	assert.equal(row(UNHARDCODED_IWDEE, "DMG_MAGICFIRE"), "25016");
	assert.equal(row(UNHARDCODED_IWDEE, "DMG_MAGICCOLD"), "25015");
	const rows = (tables) => tables["gemprjtl.ids"].match(/^\d+(?=\s)/gm).map(Number);
	const own = rows(UNHARDCODED_IWDEE);
	const shared = rows(UNHARDCODED_BG2EE);
	assert.deepEqual(
		shared.filter((number) => !own.includes(number)),
		[22, 39, 98, 108, 205, 206],
	);
});

test("IWDTEXT-1: with the numbers of the game itself", {
	skip: process.env.GRB_TEST_IWDEE !== "1" && "GRB_TEST_IWDEE",
}, async (t) => {
	const { bootInstall } = await import("@gemrb-js/zone-check/boot");
	const engine = await bootInstall(gameFolder("Icewind Dale Enhanced Edition"));
	t.after(() => engine.close?.());
	const say = (ref) => engine.getString(Number(ref));
	const row = (file, key) =>
		UNHARDCODED_IWDEE[file]
			.split("\n")
			.map((line) => line.trim().split(/\s+/))
			.find(([name]) => name === key);
	assert.equal(say(row("guibtact.2da", "Dance")[5]), "Shamanic Dance");
	const [, name, description, title] = row("magesch.2da", "WILDMAGE");
	assert.equal(say(name), "wild mage");
	assert.match(say(description), /^WILD MAGE: /);
	assert.equal(say(title), "Wild Mage");
	const [, , , starts, ends] = row("modal.2da", "SHAMANDANCE");
	assert.match(say(starts), /^Dancing Shamanic Dance/);
	assert.match(say(ends), /^Stopped Dancing/);
	assert.match(say(scrollFailureRef({ gameType: "iwdee" }, LSR_FULL)), /maximum number of spells/);
	assert.equal(engine.gameData.getSurgeSpell(0).message, 37735);
	for (let row = 0; row < 100; row++) {
		const text = say(engine.gameData.getSurgeSpell(row).message);
		assert.ok(text && text.length < 60, `surge ${row + 1}: ${text}`);
	}
	for (const [key, text] of [
		["DMG_MAGICFIRE", "magical fire"],
		["DMG_MAGICCOLD", "magical cold"],
		["CONTROLLED", "Controlled by Cleric"],
		["SNAREFAILED", "Set snare failed."],
		["SNARESUCCEED", "Set Snare Succeeded"],
		["SONG_SILENCED", "Bard Song Silenced"],
	])
		assert.equal(say(row("strings.2da", key)[1]), text);
	// IWDPRO-1: a wall of moonlight has a size, and is drawn
	const wall = engine.projectileServer.getProjectileByIndex(98);
	assert.equal(wall.projectileName.toLowerCase(), "womoon");
	assert.deepEqual([wall.Extension.TriggerRadius, wall.Extension.ExplosionRadius], [20, 70]);
	assert.match(say(textRef({ gameType: "iwdee" }, 62024)), /cannot change armor during combat/);
	assert.ok(gameProfile({ gameType: "iwdee" }).armourLock);
	const pc = engine.createPartyMember({ classId: 20 });
	assert.match(say(pc.getVerbalConstant(74)), /monastic order/);
});
