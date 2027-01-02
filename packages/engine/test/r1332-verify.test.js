// r1332 verification pins: GameControl SelectActor bool→int type, MoveViewportTo/
// MoveViewportUnlockedTo C int division, TryToPick/TryToCast rule-12 logs, and Map's
// DrawDebugOverlay call-site gate + host-seam reports. Audited against GameControl.cpp
// and Map.cpp (see decisions.md r1332).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { AreaMap, MapDebugFlags } from "../src/core/Map.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
}

// --- GameControl::SelectActor (GameControl.cpp:828–845) ------------------------------

test("SelectActor: bool type converts like C++ (true→1 add, false→0 deselect), not SELECT_REPLACE", () => {
	const calls = [];
	const actor = { isSelected: () => false };
	const ctx = {
		screenFlags: 0,
		services: {
			game: {
				findPC: (slot) => (slot === 1 ? actor : null),
				selectActor: (a, select, type) => calls.push([a, select, type]),
			},
		},
	};
	// GameControl.cpp:836 — type==1 selects without replacing
	GameControl.prototype.selectActor.call(ctx, 1, true);
	assert.deepEqual(calls, [[actor, true, 0]], "true → type 1 → SELECT_NORMAL add");
	// GameControl.cpp:832 — type==0 deselects
	GameControl.prototype.selectActor.call(ctx, 1, false);
	assert.deepEqual(calls[1], [actor, false, 0], "false → type 0 → SELECT_NORMAL remove");
	// default branch: SELECT_REPLACE
	GameControl.prototype.selectActor.call(ctx, 1);
	assert.deepEqual(calls[2], [actor, true, 1], "undefined type → SELECT_REPLACE");
});

// --- GameControl::MoveViewportTo / MoveViewportUnlockedTo (GameControl.cpp:1749–1828) --

function gcWithViewport(w, h, mapW, mapH) {
	const area = { getSize: () => ({ w: mapW, h: mapH }) };
	const gc = Object.create(GameControl.prototype);
	gc.services = { game: { getCurrentArea: () => area }, setMoveViewPort: () => {} };
	gc.currentArea = () => area;
	gc.viewport = new Region(0, 0, w, h);
	gc.updateVPTimer = false;
	gc.getScalePercent = () => 100;
	return gc;
}

test("MoveViewportTo centres a small map with C trunc-toward-zero division (GameControl.cpp:1795)", () => {
	// map 101 wide, viewport 200 wide: (101-200)/2 = -49.5 → C int -49 (Math.floor would give -50)
	const gc = gcWithViewport(200, 100, 101, 1000);
	gc.moveViewportTo(new Point(500, 500), false);
	assert.equal(gc.viewport.x, -49, "trunc, not floor, on the negative numerator");
	assert.equal(gc.viewport.y, 500);
});

test("MoveViewportUnlockedTo uses an integer Point half (GameControl.cpp:1751)", () => {
	const positions = [];
	const gc = gcWithViewport(201, 101, 5000, 5000);
	gc.services.setListenerPosition = (p) => positions.push(p);
	gc.moveViewportUnlockedTo(new Point(1000, 1000), true);
	// half = (100, 50) exactly; with float halves the origin would be 900.5/949.5
	assert.deepEqual([gc.viewport.x, gc.viewport.y], [900, 950]);
	assert.deepEqual(positions[0], { x: 1000, y: 1000 }, "listener at pp + half");
});

// --- GameControl::TryToPick / TryToCast rule-12 logs -----------------------------------

test("TryToPick logs an invalid target type (GameControl.cpp:1869–1871)", () => {
	const src = { setModal() {}, commandActor() {} };
	const ctx = {
		services: { generateActionDirect: () => ({}) },
	};
	const { lines } = captureLogs(() =>
		GameControl.prototype.tryToPick.call(ctx, src, { Type: 7 /* ST_REGION? no — invalid here */ }),
	);
	// r1444: message is now upstream-verbatim (no "TryToPick:" prefix)
	assert.ok(
		lines.some((l) => l.includes("Invalid pick target of type 7")),
		`logged: ${lines.join(" | ")}`,
	);
});

test("TryToCast logs a failed action compile (rule 12 port addition)", () => {
	const src = {
		stop() {},
		getStat: () => 1,
		spellbook: { getMemorizedSpell: () => ({ SpellResRef: "SPWI101" }) },
		addAction() {},
	};
	const tgt = { getStat: () => 1, untargetable: () => false };
	// a real instance: tryToCast reaches the private #tryToCastActor overload
	const gc = new GameControl(new Region(0, 0, 200, 100), {
		generateActionDirect: () => null,
	});
	gc.spellCount = 1;
	gc.spellOrItem = 0;
	gc.spellIndex = 0;
	gc.spellSlot = 0;
	gc.spellName = "SPWI101";
	const { lines } = captureLogs(() => gc.tryToCast(src, tgt));
	assert.ok(
		lines.some((l) => l.includes("GenerateActionDirect") && l.includes("failed")),
		`logged: ${lines.join(" | ")}`,
	);
});

// --- Map debug-overlay gate + host-seam reports (Map.cpp:1137–1139, 1178–1180) --------

function mapWith(video, services = {}) {
	const map = new AreaMap(
		"TEST",
		{ XCellCount: 20, YCellCount: 20, getContainers: () => [] },
		{
			videoDriver: video,
			...services,
		},
	);
	map.wallGroups = [[], [], [], []];
	map.services.game = {
		gameTime: 10,
		isTimestopActive: () => false,
		drawWeather: () => {},
	};
	map.tileMap = { drawOverlays: () => {}, getMapSize: () => ({ w: 1280, h: 1280 }) };
	map.isExplored = () => true;
	map.isVisible = () => true;
	map.getLighting = () => ({ r: 255, g: 255, b: 255, a: 255 });
	map.animations = [];
	map.displayQueue = [];
	map.runQueue = [];
	map.drawHighlightables = () => {};
	map.exploredBitmap = {};
	map.visibleBitmap = {};
	map.fogMapSize = () => ({ w: 1, h: 1 });
	return map;
}

const nullVideo = {
	drawingBuffers: [],
	createBuffer: (r) => ({ rect: r, size: () => r.size, origin: () => r.origin, clear() {} }),
	destroyBuffer() {},
	pushDrawingBuffer() {},
	popDrawingBuffer() {},
	setStencilBuffer() {},
	drawPolygon() {},
	drawRect() {},
	blitSprite() {},
};

test("DrawMap draws the debug overlay between weather and fog when map flags are set (Map.cpp:1137–1139)", () => {
	const order = [];
	const video = { ...nullVideo, drawRect: () => order.push("rect") };
	const map = mapWith(video);
	map.services.game.drawWeather = () => order.push("weather");
	const fog = { drawFog: () => order.push("fog") };
	map.drawMap(new Region(0, 0, 640, 480), fog, MapDebugFlags.SHOW_SEARCHMAP);
	// r1817: the overlay is engine code now (Map.cpp:1446–1566), so its tiles are real
	// drawRect calls between the weather and the fog pass.
	assert.equal(order[0], "weather");
	assert.equal(order.at(-1), "fog");
	assert.ok(order.includes("rect"), "the debug tiles reached the video driver");
	// without the flags the gate stays shut
	order.length = 0;
	map.drawMap(new Region(0, 0, 640, 480), fog, 0);
	assert.deepEqual(order, ["weather", "fog"]);
});

test("DrawMap wall-polygon gate calls the raster only with wall debug flags (Map.cpp:1160–1162)", () => {
	const calls = [];
	const map = mapWith(nullVideo);
	// r1817: the raster is engine code; the gate is what this test owns.
	map.drawWallPolygons = () => calls.push(true);
	const fog = { drawFog: () => {} };
	map.drawMap(new Region(0, 0, 640, 480), fog, 0);
	assert.equal(calls.length, 0);
	map.drawMap(new Region(0, 0, 640, 480), fog, MapDebugFlags.SHOW_WALLS);
	assert.equal(calls.length, 1);
});

test("missing host seams are reported once, not silently dropped (rule 12)", () => {
	const map = mapWith(nullVideo);
	const { lines } = captureLogs(() => {
		// r1817: the two debug rasters are engine code now — this is the remaining
		// host seam on the draw path (Map.cpp:2802–2810).
		map.loadIniSpawn();
		map.loadIniSpawn();
	});
	const ini = lines.filter((l) => l.includes("LoadIniSpawn"));
	assert.equal(ini.length, 1, "PST/IWD-only seam still visible when reached");
});

test("present host seams are called without logging", () => {
	const seen = [];
	const map = mapWith(nullVideo, {
		// r1708: LoadIniSpawn is engine code (Map.cpp:2802–2810); its services bundle,
		// not a host hook, drives it — openIni is the first thing IniSpawn asks for.
		iniSpawnServices: { openIni: () => (seen.push("ini"), null) },
	});
	const { lines } = captureLogs(() => {
		map.loadIniSpawn();
	});
	assert.deepEqual(seen, ["ini"]);
	assert.equal(
		lines.filter((l) => l.includes("no host") || l.includes("no IniSpawn services")).length,
		0,
	);
});

// --- Actor::PerformAttack critical out-param (Actor.cpp:7686) ---------------------------

import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor, CFGCache, UI_CRITICAL, UI_NOAURA } from "../src/core/Scriptable/Actor.js";
import { HCStrings } from "../src/includes/strrefs.js";

function attackCtx({ modifyResult }) {
	const used = [];
	const displayed = [];
	const target = {
		getStat: (s) => (s === IE.IE_ETHEREALNESS ? 0 : 0),
		getDefense: () => 10,
		immobile: () => false,
		isInExtendedParty: () => false,
		attackedBy() {},
		getCurrentArea: () => "area",
		getScriptName: () => "TGT",
		getShortName: () => "Tgt",
	};
	const ctx = {
		Modified: {},
		BaseStats: {},
		InParty: 1,
		objects: { LastTarget: 7 },
		area: { getActorByGlobalID: (id) => (id === 7 ? target : null) },
		third: false,
		attackcount: 1,
		attacksperround: 1,
		usedLeftHand: false,
		weaponInfo: [
			{
				extHeader: { Speed: 0, DamageType: 0, DiceThrown: 1, DiceSides: 8, DamageBonus: 0 },
				wflags: 0,
				slot: 0,
			},
			{ extHeader: null },
		],
		Timers: { nextAttack: 0, roundStart: 0, lastAttack: 0 },
		AttackStance: 6,
		fxqueue: {
			hasEffectWithParam: () => false,
			hasEffect: () => false,
			removeAllEffects: () => {},
		},
		PCStats: null,
		getStat: (s) => 0,
		getShortName: () => "atk",
		getScriptName: () => "ATK",
		isDualWielding: () => false,
		getCombatDetails: () => ({ ok: true, toHit: 10, damageBonus: 0, speed: 0, criticalBonus: 0 }),
		// initiative roll (1d6) → 1 so nextAttack stays 0; crit roll (1d20) → 20 = critical
		luckyRoll: (min, size) => (size === 6 ? 1 : size),
		setStance() {},
		playSwingSound() {},
		initRound() {},
		getCurrentArea: () => "area",
		getWeaponRange: () => 100,
		hasSpellState: () => false,
		hasFeat: () => false,
		verbalConstant() {},
		resetState() {},
		svc: () => ({ getTime: () => ({ round_size: 6 }) }), // coreTime(actor)
		useItem(slot, flags, tgt, uiFlags, damage) {
			used.push({ uiFlags, damage });
		},
		modifyWeaponDamage: () => modifyResult,
		services: {
			game: {},
			gameData: { getMiscRule: () => 20, getVBData: () => 0 },
			attackRoundSize: 6,
			withinPersonalRange: () => true,
			fxPuppetmarkerRef: -1,
			fxSmiteEvilRef: -1,
			getTokenDictionary: () => new Map(),
			hasFeedback: () => true,
			displayConstantStringName: (s) => displayed.push(s),
			// Actor.cpp:7697 calls displaymsg->DisplayMsgAtLocation (r1477)
			displaymsg: {
				displayMsgAtLocation: (s) => displayed.push(s),
				displayStringName: () => {}, // the to-hit roll line (Actor.cpp:7641)
			},
		},
	};
	return { ctx, used, displayed, target };
}

test("PerformAttack: a critical cleared by ModifyWeaponDamage degrades to a normal hit (Actor.cpp:7686)", () => {
	// weapon immunity inside modifyWeaponDamage clears `critical` (Actor.cpp:9748–9751)
	const { ctx, used, displayed } = attackCtx({ modifyResult: { damage: 0, critical: false } });
	Actor.prototype.performAttack.call(ctx, 1); // gameTime 1: 0 === Timers.lastAttack 0 would early-return
	assert.equal(used.length, 1);
	assert.equal(used[0].uiFlags & UI_CRITICAL, 0, "no UI_CRITICAL when immunity cleared the crit");
	assert.equal(used[0].uiFlags & UI_NOAURA, UI_NOAURA);
	assert.ok(!displayed.includes(HCStrings.CriticalHit), "no CriticalHit feedback");
});

test("PerformAttack: an unmodified critical keeps UI_CRITICAL and the feedback", () => {
	const { ctx, used, displayed } = attackCtx({ modifyResult: { damage: 12, critical: true } });
	Actor.prototype.performAttack.call(ctx, 1); // gameTime 1: 0 === Timers.lastAttack 0 would early-return
	assert.equal(used[0].uiFlags & UI_CRITICAL, UI_CRITICAL);
	assert.ok(displayed.includes(HCStrings.CriticalHit));
});

test("APR-2: the initiative product wraps before dividing and the next swing uses round size (Actor.cpp:7495–7526)", () => {
	const { ctx, used } = attackCtx({ modifyResult: { damage: 12, critical: true } });
	ctx.Timers.roundStart = 1;
	ctx.attackcount = 2;
	ctx.attacksperround = 2;
	ctx.weaponInfo[0].extHeader.Speed = 5;
	ctx.luckyRoll = (_min, size) => (size === 6 ? 0 : size);
	ctx.services.attackRoundSize = 0xffffffff;
	Actor.prototype.performAttack.call(ctx, 1);
	const firstSwing = 214748365;
	assert.equal(ctx.Timers.nextAttack, firstSwing);
	assert.equal(used.length, 0);
	Actor.prototype.performAttack.call(ctx, firstSwing - 1);
	assert.equal(used.length, 0);
	Actor.prototype.performAttack.call(ctx, firstSwing);
	assert.equal(used.length, 1);
	assert.equal(ctx.Timers.nextAttack, firstSwing + 3);
});

test("CRI-1: a stored negative critical bonus leaves ordinary hits in both rulesets (Actor.cpp:7570–7582)", () => {
	for (const third of [false, true]) {
		const { ctx, used } = attackCtx({});
		ctx.third = third;
		ctx.getStat = (stat) => (stat === IE.IE_CRITICALHITBONUS ? 0xfffffffe : 0);
		ctx.weaponInfo[0].critrange = 19;
		ctx.luckyRoll = (_min, size) => (size === 20 ? 19 : 1);
		ctx.modifyWeaponDamage = (_weapon, _target, damage, critical) => ({ damage, critical });
		Actor.prototype.performAttack.call(ctx, 1);
		assert.equal(used.length, 1);
		assert.equal(
			used[0].uiFlags & UI_CRITICAL,
			0,
			third ? "IWD2 threat roll" : "classic critical total",
		);
	}
});

test("CRITCONFIRM-1: a threat of Icewind Dale II is confirmed by a second roll against the armor", () => {
	const swing = (game, first, second, { immune = false, defense = 20 } = {}) => {
		const { ctx, target, used } = attackCtx({});
		ctx.third = true;
		ctx.services.gameType = game;
		ctx.weaponInfo[0].critrange = 19;
		target.getDefense = () => defense;
		target.getStat = (stat) => (immune && stat === IE.IE_SPECFLAGS ? IE.SPECF_CRITIMMUNITY : 0);
		const d20 = [first, second];
		ctx.luckyRoll = (_min, size) => (size === 20 ? d20.shift() : 1);
		ctx.modifyWeaponDamage = (_weapon, _target, damage, critical) => ({ damage, critical });
		Actor.prototype.performAttack.call(ctx, 1);
		return used.length ? (used[0].uiFlags & UI_CRITICAL ? "critical" : "hit") : "miss";
	};
	// +10 to hit
	assert.equal(swing("iwd2", 19, 12), "critical", "a threat that hits twice");
	assert.equal(swing("iwd2", 19, 9), "hit", "the second roll misses");
	assert.equal(swing("iwd2", 12, 20), "hit", "no threat, whatever comes next");
	assert.equal(swing("iwd2", 5, 20), "miss", "a miss stays a miss");
	assert.equal(swing("iwd2", 19, 20, { immune: true }), "hit", "bones and oozes");
	assert.equal(swing("iwd2", 10, 1), "hit", "the armor class itself is enough (TIEHITS-2)");
	assert.equal(swing("iwd2", 20, 2, { defense: 60 }), "hit", "a 20 always hits");
	assert.equal(swing("other", 5, 20), "critical"); // Actor.cpp:7572–7582, where no profile corrects it
});

test("CRI-2: a negative fumble modifier lets a natural one hit an immobile target (Actor.cpp:7606–7613,7644–7650)", () => {
	const { ctx, target, used, displayed } = attackCtx({
		modifyResult: { damage: 4, critical: false },
	});
	target.immobile = () => true;
	ctx.luckyRoll = () => 1;
	ctx.fxqueue.hasEffect = (ref) =>
		ref.name === "CriticalMissModifier" ? { Parameter1: 0xffffffff } : null;
	Actor.prototype.performAttack.call(ctx, 1);
	assert.equal(used.length, 1);
	assert.ok(!displayed.includes(HCStrings.CriticalMiss));
});

test("CRI-3: high-bit phasing concealment is evaluated before the attack roll (Actor.cpp:7552–7562)", () => {
	const { ctx, target, used, displayed } = attackCtx({
		modifyResult: { damage: 12, critical: false },
	});
	const diceSizes = [];
	const tokens = new Map();
	ctx.getStat = (stat) => (stat === IE.IE_ETHEREALNESS ? 0x80000000 : 0);
	ctx.luckyRoll = (_min, size) => {
		diceSizes.push(size);
		return size === 6 ? 1 : size;
	};
	target.getDefaultName = () => "Target";
	ctx.services.getTokenDictionary = () => tokens;
	ctx.services.displaymsg.displayConstantStringName = (id) => displayed.push(id);
	Actor.prototype.performAttack.call(ctx, 1);
	assert.deepEqual(diceSizes, [6, 100]);
	assert.equal(used.length, 0);
	assert.equal(tokens.get("TARGETNAME"), "Target");
	assert.deepEqual(displayed, [HCStrings.ConcealedMiss]);
});

// --- Actor::Unusable level/ability tail (Actor.cpp:10364–10401) -------------------------

test("Unusable: MinLevel and ability requirements return CantUseItem (Actor.cpp:10364–10401)", () => {
	const mk = (stats, item) => {
		const ctx = {
			third: false,
			fxqueue: { hasEffectWithSource: () => null },
			getStat: (s) => stats[s] ?? 0,
			getXPLevel: () => 5,
			checkUsability: () => HCStrings.count,
			services: { gameData: null },
		};
		return Actor.prototype.unusable.call(ctx, item);
	};
	const item = {
		Name: "item",
		MinLevel: 6,
		MinStrength: 0,
		MinStrengthBonus: 0,
		MinIntelligence: 0,
		MinDexterity: 0,
		MinWisdom: 0,
		MinConstitution: 0,
		MinCharisma: 0,
	};
	CFGCache.checkAbilities = true;
	assert.equal(mk({}, item), HCStrings.CantUseItem, "MinLevel 6 > level 5");
	item.MinLevel = 5;
	item.MinStrength = 18;
	assert.equal(
		mk({ [IE.IE_STR]: 18, [IE.IE_STREXTRA]: 50 }, item),
		HCStrings.count,
		"18/50 STR ok",
	);
	item.MinStrengthBonus = 100;
	assert.equal(
		mk({ [IE.IE_STR]: 18, [IE.IE_STREXTRA]: 50 }, item),
		HCStrings.CantUseItem,
		"18/100 needed",
	);
	item.MinStrengthBonus = 100;
	assert.equal(
		mk({ [IE.IE_STR]: 17, [IE.IE_STREXTRA]: 100 }, item),
		HCStrings.CantUseItem,
		"STR 17 < 18",
	);
	item.MinStrength = 0;
	item.MinIntelligence = 19;
	assert.equal(mk({ [IE.IE_INT]: 18 }, item), HCStrings.CantUseItem, "INT check");
	CFGCache.checkAbilities = false;
	assert.equal(
		mk({}, item),
		HCStrings.count,
		"checkAbilities off skips the stat checks (cpp:10294)",
	);
	CFGCache.checkAbilities = true;
});

test("HARMLESS-1: a weapon without dice and bonus does no damage, whatever the bearer adds", () => {
	for (const [dice, sides, bonus, launcher, expected] of [
		[0, 2, 0, 0, 0], // the practice swords of the tutorial: 0d2
		[0, 0, 0, 0, 0],
		[0, 0, 0, 2, 12], // the bow has a bonus of its own
		[0, 0, 1, 0, 12],
		[1, 6, 0, 0, 12],
	]) {
		const { ctx, used } = attackCtx({ modifyResult: { damage: 12, critical: true } });
		const [weapon] = ctx.weaponInfo;
		Object.assign(weapon.extHeader, { DiceThrown: dice, DiceSides: sides, DamageBonus: bonus });
		weapon.launcherDmgBonus = launcher;
		Actor.prototype.performAttack.call(ctx, 1);
		assert.equal(used[0].damage, expected, `${dice}d${sides}+${bonus}, launcher ${launcher}`);
	}
});
