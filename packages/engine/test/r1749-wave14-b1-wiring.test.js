// r1749 — wave-14 batch B1 pins: the dead-wiring rows, each fixed by making the law reachable.
//  S1-02 getSkillStat reads the InitActorTables table (Actor.cpp:72–73, 10391–10395)
//  S1-03 pcf_stat (Actor.cpp:1196–1207): MinimumBaseStats immunity asks the EffectQueue
//  S1-04 svc().hasPlayerClass delegates to the actor (Actor.cpp:2808–2810, 11742–11749)
//  S1-05 GetNumberOfAttacks' 3ed base is the actor's SetBaseAPRandAB (Actor.cpp:6731–6784)
//  S5-01 WillDraw's key-scroll cancel is View::IsReceivingEvents (GameControl.cpp:431–435)
//  S5-07 WillDraw calls UpdateCursor unconditionally (GameControl.cpp:419)
//  S6-03 a runtime built outside boot fills its core seams from the game's services
//  S2-04 GSUpdate cannot report "advanced" without a timer (Interface.cpp:2466–2474)
//  S2-07 boot's audio steps go through their InitAudio laws (Interface.cpp:1095–1148)
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { GameData } from "../src/core/GameData.js";
import { fillCoreSeams } from "../src/core/GameScript/GameScript.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { gsUpdate } from "../src/core/Interface.js";
import { Actor, pcf_stat, skillStatsTable } from "../src/core/Scriptable/Actor.js";
import { IE } from "../src/index.js";

function captureLogs() {
	const lines = [];
	const writer = {
		writeLogMessage(entry) {
			lines.push(entry);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	return {
		lines,
		stop() {
			setMainLogLevel(previous);
			removeLogWriter(writer);
		},
	};
}

test("r1749/S1-02: getSkillStat reads the skillsta.2da table, not an instance field", () => {
	const saved = skillStatsTable.slice();
	try {
		skillStatsTable.length = 0;
		skillStatsTable.push([IE.IE_STR, IE.IE_DEX], [IE.IE_CON, IE.IE_WIS]);
		const a = new Actor({});
		assert.equal(a.getSkillStat(0), IE.IE_STR);
		assert.equal(a.getSkillStat(1), IE.IE_CON);
		assert.equal(a.getSkillStat(2), -1, "out of range → −1 (Actor.cpp:10393)");
	} finally {
		skillStatsTable.length = 0;
		for (const row of saved) skillStatsTable.push(row);
	}
});

test("r1749/S1-03: pcf_stat honours MinimumBaseStats when DEATH_ON_ZERO_STAT is on", () => {
	let died = 0;
	const mk = (hasImmunity) => {
		const a = new Actor({ hasFeature: (flag) => flag === GFFlags.DEATH_ON_ZERO_STAT });
		a.die = () => {
			died++;
		};
		a.fxqueue = { hasEffectWithParam: (ref, param) => (hasImmunity ? { ref, param } : null) };
		return a;
	};

	const immune = mk(true);
	pcf_stat(immune, 0, IE.IE_STR);
	assert.equal(died, 0, "the immunity effect keeps the actor alive");
	assert.equal(immune.Modified[IE.IE_STR], 1, "and the stat is floored to 1 (Actor.cpp:1203)");

	const mortal = mk(false);
	pcf_stat(mortal, 0, IE.IE_STR);
	assert.equal(died, 1, "without the effect the actor dies");
});

test("r1749/S1-04: svc().hasPlayerClass is the actor's own HasPlayerClass", () => {
	const player = new Actor({ gameData: { getClassLevelInfo: () => ({ playerClass: 1 }) } });
	const monster = new Actor({ gameData: { getClassLevelInfo: () => ({ playerClass: 0 }) } });
	assert.equal(player.hasPlayerClass(), true);
	assert.equal(player.svc().hasPlayerClass(player), true, "the seam default must be the law");
	assert.equal(monster.svc().hasPlayerClass(monster), false);
});

test("r1749/S1-05: GetNumberOfAttacks' 3ed base falls back to the actor's SetBaseAPRandAB", () => {
	const a = new Actor({});
	a.third = 1;
	a.getStat = () => 0;
	a.isDualWielding = () => false;
	a.fxqueue = { hasEffectWithParam: () => null };
	a.setBaseAPRandAB = () => 3;
	assert.equal(a.getNumberOfAttacks(), 3, "base APR from the actor, not from a missing seam");
});

test("APR-1: IWD2 actors count their off-hand weapon using the live actor path (Actor.cpp:6689–6714)", () => {
	const gameData = new GameData();
	gameData.ItemCache.setAt("DAGGER", { Name: "DAGGER" });
	gameData.ItemCache.setAt("SHIELD", { Name: "SHIELD" });
	const actor = new Actor({ gameData, checkItemType: (item) => (item.Name === "DAGGER" ? 1 : 0) });
	actor.third = true;
	actor.setBaseAPRandAB = () => 3;
	actor.setStat(IE.IE_NUMBEROFATTACKS, 4);
	let resref = "DAGGER";
	actor.inventory.getUsedWeapon = () => ({ item: { ItemResRef: resref }, slot: 123 });
	assert.equal(actor.getNumberOfAttacks(), 6);

	resref = "SHIELD";
	actor.setStat(IE.IE_NUMBEROFATTACKS, -2);
	assert.equal(actor.getNumberOfAttacks(), 3, "the native signed comparison keeps base APR");
	assert.deepEqual(
		[gameData.ItemCache.refCount("DAGGER"), gameData.ItemCache.refCount("SHIELD")],
		[1, 1],
	);
});

test("APR-1: IWD2 returns doubled APR at the native unsigned width (Actor.cpp:6702–6714)", () => {
	const actor = new Actor({});
	actor.third = true;
	actor.setBaseAPRandAB = () => 1;
	actor.isDualWielding = () => false;
	actor.fxqueue = { hasEffectWithParam: () => true };
	assert.equal(actor.getNumberOfAttacks(), 0xfffffffd);
});

test("r1749/S5-07: WillDraw calls UpdateCursor unconditionally", () => {
	const gc = new GameControl(new Region(), {});
	let cursors = 0;
	gc.updateCursor = () => {
		cursors++;
	};
	gc.pointerOverWorld = false; // the host flag is not the gate (GameControl.cpp:419)
	gc.getDialogueFlags = () => 0;
	gc.willDraw();
	assert.equal(cursors, 1);
});

test("r1749/S5-01: a closed event channel cancels held key scrolling (View::IsReceivingEvents)", () => {
	const gc = new GameControl(new Region(), { isReceivingEvents: () => true });
	gc.updateCursor = () => {};
	gc.getDialogueFlags = () => 0;
	gc.moveViewportTo = () => false;
	gc.scrollKeysActive = 1;
	gc.scrollKeysDown = 2;
	gc.vpVector = { x: 3, y: 0 };
	// the inherited View law says the view is silenced; the service key must not answer for it
	gc.isReceivingEvents = () => false;
	gc.willDraw();
	assert.equal(gc.scrollKeysDown, 0);
	assert.equal(gc.scrollKeysActive, 0);
	assert.equal(gc.vpVector.x, 0);
	assert.equal(gc.vpVector.y, 0);
});

test("r1749/S6-03: a harness runtime fills its core seams from the game services", () => {
	const displayMessage = { displayStringRef: () => {} };
	const gameData = { loadTable: () => null };
	const services = { displayMessage, gameData, gameControl: { getDialogueFlags: () => 0 } };
	const runtime = { variables: { game: { services } } };
	const missing = fillCoreSeams(runtime);
	assert.equal(runtime.displaymsg, displayMessage, "displaymsg ← the engine DisplayMessage");
	assert.equal(runtime.gameData, gameData);
	assert.ok(!missing.includes("displaymsg"));
	assert.ok(missing.includes("timer"), "the absent seams are reported, not silent");
});

test("r1749/S6-03: a seam the boot already supplied is never overwritten", () => {
	const bootMsg = { name: "boot" };
	const runtime = {
		displaymsg: bootMsg,
		variables: { game: { services: { displayMessage: {} } } },
	};
	fillCoreSeams(runtime);
	assert.equal(runtime.displaymsg, bootMsg);
});

test("r1749/S2-04: GSUpdate refuses to report a frozen clock as advanced", () => {
	const captured = captureLogs();
	try {
		assert.equal(gsUpdate(true, undefined), false);
		assert.ok(
			captured.lines.some(
				(entry) =>
					entry.level === LogLevel.WARNING && String(entry.message).includes("no timer seam"),
			),
			"the missing seam is logged (rule 12)",
		);
		assert.equal(gsUpdate(true, { update: () => true }), true, "a live timer still advances");
	} finally {
		captured.stop();
	}
});

test("r1749/S2-07: boot's audio steps run through the InitAudio laws", () => {
	const boot = fs.readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	assert.match(boot, /initAudioSoundChannels\(\{/);
	assert.match(boot, /initAudioMusicManager\(\{\s*\n\s*makeMusicMgr:/);
	assert.match(boot, /initAudioResdata\(\{/);
	assert.match(boot, /initAudioMusicList\(\{/);
	assert.doesNotMatch(
		boot,
		/\bif \(!readSoundChannelsTable\(/,
		"the channel table goes through its law",
	);
});
