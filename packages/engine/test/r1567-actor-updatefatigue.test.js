// r1567 — verify UpdateFatigue (Actor.cpp:3174–3229) in Actor.js against upstream:
// guards (!InParty / GameTime 0 / no GameControl / InDialog / cutscene → return);
// first call after load approximates lastRested = GameTime − 2·hour_size·(2·FATIGUE+1)
// (uint32 wrap) and marks updated; later calls add FatigueDiff = trunc((now−rested)/(4·hour))
// − trunc((lastCheck−rested)/(4·hour)) via NewBase(FATIGUE, diff, ADDITIVE); CON fatigue
// bonus (STAT_CON_FATIGUE) subtracted unless AREA_OVERRIDE, floored at 0; luck from
// fatigmod.2da via ResolveStatBonus(this, "luck") — negative → FATIGUE portrait icon +
// staggered complaint (Roll(3, round_size)·5 when updated), else icon cleared unless an
// effect holds it + delay 0; complaint delay counts down → VerbalConstant(Tired, SPECIAL_COUNT).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { signedStat } from "@gemrb-js/formats/core/ie_types.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { PI } from "../src/includes/opcode_params.js";
import { Actor, IE } from "../src/index.js";

const HOUR = 300; // hour_size
const ROUND = 90; // round_size

/** The portrait-icon law (Actor.cpp:2604–2613 → PCStatsStruct::EnableState). */
const hasIcon = (a, icon) =>
	Boolean(a.PCStats?.States.some((state) => state.enabled && state.state === icon));

function mkActor({
	gameTime = 1000,
	inParty = 1,
	inDialog = false,
	cutscene = false,
	areaOverride = false,
	con = 16,
	conFatigueBonus = 2,
	luckMod = -1,
	fatigue = 0,
	hpIconHeld = false,
	rollResult = 1,
} = {}) {
	const verbals = [];
	const a = new Actor({
		game: { gameTime },
		gameControl: { inDialog: () => inDialog },
		inCutSceneMode: () => cutscene,
		hasFeature: (f) => f === GFFlags.AREA_OVERRIDE && areaOverride,
		getConstitutionBonus: (which, _c) => (which === 4 ? conFatigueBonus : 0),
		roll: () => rollResult,
		gameData: {
			resolveStatBonus: (_a, key) => (key === "luck" ? luckMod : 0),
			getVBData: (key) => (key === "SPECIAL_COUNT" ? 2 : 0),
		},
	});
	a.createStats(); // PCStatsStruct keeps the FATIGUE icon (Actor.cpp:6521–6528)
	a.InParty = inParty;
	a.Modified[IE.IE_CON] = con;
	a.BaseStats[IE.IE_CON] = con;
	a.Modified[IE.IE_FATIGUE] = fatigue;
	a.BaseStats[IE.IE_FATIGUE] = fatigue;
	a.Modified[IE.IE_LUCK] = 0;
	a.Timers = { lastRested: 0, lastFatigueCheck: 0 };
	a.svc = () => ({ getTime: () => ({ hour_size: HOUR, round_size: ROUND }) });
	a.fxqueue = { hasEffectWithParam: (_ref, p) => hpIconHeld && p === PI.FATIGUE };
	a.verbalConstant = (v, count) => verbals.push([v, count]);
	return { a, verbals };
}

test("r1567: guards — not in party / time 0 / dialog / cutscene → no-op (:3178–3184)", () => {
	for (const opts of [{ inParty: 0 }, { gameTime: 0 }, { inDialog: true }, { cutscene: true }]) {
		const { a } = mkActor(opts);
		a.updateFatigue();
		assert.equal(a.Timers.lastFatigueCheck, 0, JSON.stringify(opts));
		assert.equal(a.Modified[IE.IE_LUCK], 0);
	}
});

test("r1567: first call after load approximates lastRested and sets lastFatigueCheck (:3186–3190)", () => {
	const { a } = mkActor({ gameTime: 10000, fatigue: 3, luckMod: 0 });
	// lastRested = (10000 − 2*300*(2*3+1)) >>> 0 = 10000 − 4200 = 5800
	a.updateFatigue();
	assert.equal(a.Timers.lastRested, 5800);
	assert.equal(a.Timers.lastFatigueCheck, 10000);
	// con fatigue bonus 2 → FATIGUE 3 − 2 = 1
	assert.equal(a.Modified[IE.IE_FATIGUE], 1, "STAT_CON_FATIGUE subtracted (:3194–3201)");
});

test("r1567: every 4 hours past lastRested adds FatigueDiff (:3191–3197)", () => {
	const { a } = mkActor({ gameTime: 5800 + 4 * HOUR + 1, fatigue: 0, luckMod: 0 });
	a.updateFatigue(); // load: lastRested = 5801... compute: 5801+1200=7001? gameTime=7001 → lastRested = 7001−600 = 6401, lastCheck 7001
	const rested = a.Timers.lastRested;
	a.services.game.gameTime = rested + 8 * HOUR; // 8 hours later
	a.Timers.lastFatigueCheck = rested + 4 * HOUR; // previous check 4h after rest
	a.updateFatigue();
	// diff = trunc(8h/4h) − trunc(4h/4h) = 2 − 1 = 1 → FATIGUE += 1 (then con bonus −2 → floor 0)
	assert.equal(a.Modified[IE.IE_FATIGUE], 0, "1 added, then con bonus 2 floors at 0 (:3200–3201)");
	assert.equal(a.BaseStats[IE.IE_FATIGUE], 1, "NewBase wrote the base stat (:3195)");
});

test("FAT-2: a low clock after loading uses the tick_t period boundaries (Actor.cpp:3183–3192)", () => {
	const { a } = mkActor({ gameTime: 1, conFatigueBonus: 0, luckMod: 0 });
	a.updateFatigue();
	assert.equal(a.Timers.lastRested, 0xfffffda9); // uint32 (1 − 600), widened to tick_t
	a.services.game.gameTime = 601;
	a.updateFatigue();
	assert.equal(a.BaseStats[IE.IE_FATIGUE], 0);
	// (2^64 − 2^32) % 1200 = 720. The next period starts at elapsed 1680.
	a.services.game.gameTime = 1081;
	a.updateFatigue();
	assert.equal(a.BaseStats[IE.IE_FATIGUE], 1);
});

test("FAT-3: negative modified fatigue is floored before the luck lookup (Actor.cpp:3196–3207)", () => {
	const { a } = mkActor({ gameTime: 10000 });
	a.setStat(IE.IE_FATIGUE, -1);
	let fatigueAtLuckLookup;
	a.services.gameData.resolveStatBonus = () => {
		fatigueAtLuckLookup = a.getStat(IE.IE_FATIGUE);
		return 0;
	};
	a.updateFatigue();
	assert.equal(fatigueAtLuckLookup, 0);
});

test("r1567: negative luck mod → FATIGUE icon + staggered complaint; countdown → Tired verbal (:3204–3227)", () => {
	const { a, verbals } = mkActor({ gameTime: 10000, fatigue: 5, luckMod: -3, rollResult: 2 });
	a.updateFatigue(); // load → updated=true → delay = Roll(3, 90, 0)*5 = 2*5 = 10, then same-call decrement → 9
	assert.ok(hasIcon(a, PI.FATIGUE), "PI::FATIGUE added (:3207)");
	assert.equal(
		a.Timers.fatigueComplaintDelay,
		9,
		"Roll(3, round_size, 0) * 5 = 10, minus the same-call countdown (:3210–3224)",
	);
	assert.equal(a.Modified[IE.IE_LUCK], 4294967293, "luck mod applied (:3204) — ieDword pattern");
	assert.equal(signedStat(a.Modified[IE.IE_LUCK]), -3, "the signed view is -3");
	for (let i = 0; i < 8; i++) a.updateFatigue();
	assert.equal(verbals.length, 0, "no complaint while delay > 0");
	a.updateFatigue(); // 9th decrement → 0 → complaint
	assert.deepEqual(
		verbals[0],
		[Verbal.Tired, 2],
		"VerbalConstant(Tired, SPECIAL_COUNT) (:3222–3226)",
	);
});

test("r1567: non-negative luck mod clears the icon (unless an effect holds it) and the delay (:3214–3220)", () => {
	const plain = mkActor({ gameTime: 10000, fatigue: 5, luckMod: 0 });
	plain.a.addPortraitIcon(PI.FATIGUE);
	plain.a.updateFatigue();
	assert.ok(!hasIcon(plain.a, PI.FATIGUE), "icon cleared (:3217–3218)");
	assert.equal(plain.a.Timers.fatigueComplaintDelay, 0);

	const held = mkActor({ gameTime: 10000, fatigue: 5, luckMod: 1, hpIconHeld: true });
	held.a.addPortraitIcon(PI.FATIGUE);
	held.a.updateFatigue();
	assert.ok(hasIcon(held.a, PI.FATIGUE), "fx_display_portrait_icon holds the icon (:3216)");
	assert.equal(held.a.Modified[IE.IE_LUCK], 1);

	// AREA_OVERRIDE (pst) skips the con fatigue bonus
	const pst = mkActor({
		gameTime: 10000,
		fatigue: 5,
		luckMod: 0,
		areaOverride: true,
		conFatigueBonus: 2,
	});
	pst.a.updateFatigue();
	assert.equal(
		pst.a.Modified[IE.IE_FATIGUE],
		5,
		"AREA_OVERRIDE → no con fatigue subtraction (:3193–3194)",
	);
});
