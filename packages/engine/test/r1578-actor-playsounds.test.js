// r1578 — verify PlayWalkSound (Actor.cpp:4682–4716), PlayWarCry (:3794–3804),
// PlayArmorSound (:11800–11818) in Actor.js against upstream. PlayWalkSound: ms-time gate
// vs Timers.nextWalkSound; walk sound count → Roll(1, count, −1); terrain resolve fallback
// to the raw walk sound; empty/star → return; suffix 'a'+n (or '1'+n for FS_ with
// SOUNDFOLDERS); name truncated to 8 chars when appending (length as uint8_t — r1578 fix);
// playSound; nextWalkSound = uint32(thisTime + length). PlayWarCry: warCries gate, Verbal-
// Constant(BattleCry, range, DSF.CIRCLE), monster fallback to GetSoundFromFile+play.
// PlayArmorSound: !Ticks, SILENCED, footstepSnds&&!InParty, pstflags, no game, combatCounter
// gates; then GetArmorSound → playSound.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { Actor, IE } from "../src/index.js";

function mkActor({
	ms = 1000,
	features = [],
	walkCount = 3,
	walkSound = "FS_STEP",
	terrain = "",
	warCries = true,
	footstepSnds = true,
	pstflags = false,
	ticks = 5,
	combat = false,
	armorSound = "ARMOR1",
	inParty = 0,
	verbalFound = true,
} = {}) {
	const played = [];
	const verbals = [];
	const a = new Actor({
		hasFeature: (f) => features.includes(f),
		getMilliseconds: () => ms,
		roll: (n, d, b) => (n === 1 && d === walkCount ? 2 + b : 0), // Roll(1, count, -1) → index 1 (0-based)
		playSound: (ref, pos) => {
			played.push([ref, pos]);
			return { getLengthMs: () => 500 };
		},
		game: { combatCounter: combat ? 1 : 0 },
	});
	a.getAnims = () => ({
		getWalkSoundCount: () => walkCount,
		getWalkSound: () => walkSound,
	});
	a.area = { resolveTerrainSound: () => terrain };
	a.Pos = { x: 1, y: 2 };
	a.Timers = { nextWalkSound: 0 };
	a.svc = () => ({ warCries, footstepSnds, pstflags });
	a.Ticks = ticks;
	a.InParty = inParty;
	a.Modified[IE.IE_STATE_ID] = 0;
	a.verbalConstant = (...args) => {
		verbals.push(args);
		return verbalFound;
	};
	a.getSoundFromFile = (snd, idx) => {
		snd.ref = "MONCRY";
		return true;
	};
	a.getArmorSound = () => armorSound;
	return { a, played, verbals };
}

test("r1578: PlayWalkSound — gate, roll, terrain fallback, suffix, 8-char truncate, nextWalkSound (:4684–4714)", () => {
	const { a, played } = mkActor({
		ms: 1000,
		walkCount: 3,
		walkSound: "FS_STEP",
		terrain: "TerrSnd",
	});
	a.playWalkSound();
	// terrain wins; SOUNDFOLDERS not set here → suffix = char(1 + 0x60) = 'a'; len 7 < 8 → slice(0,8) + 'a'
	assert.deepEqual(played[0][0], "TerrSnda", "terrain sound + letter suffix, 8-char base");
	assert.equal(a.Timers.nextWalkSound, 1500, "thisTime + length (:4714)");

	a.playWalkSound(); // ms still 1000 < 1500 → gated
	assert.equal(played.length, 1, "nextWalkSound gate (:4684–4685)");

	// WALKSOUND-1: the host's calendar clock does not fit 32 bits, and the step must still end first
	const today = mkActor({ ms: 1_798_000_000_000, walkCount: 1, walkSound: "STONE", terrain: "" });
	for (let i = 0; i < 5; i++) today.a.playWalkSound();
	assert.equal(today.played.length, 1);

	const b = mkActor({
		ms: 2000,
		walkCount: 3,
		walkSound: "STONE",
		terrain: "",
		features: [GFFlags.SOUNDFOLDERS],
	});
	// no terrain → walkSound "STONE"; not FS_ prefix → suffix 'a'; len 5 < 8 → "STONEa"
	b.played.length = 0;
	b.a.playWalkSound();
	assert.equal(b.played[0][0], "STONEa");

	const c = mkActor({
		ms: 0,
		walkCount: 2,
		walkSound: "FS_WALK_LONG_NAME",
		terrain: "",
		features: [GFFlags.SOUNDFOLDERS],
	});
	// FS_ + SOUNDFOLDERS → suffix = char(1 + 0x31) = '2'; l = 16 ≥ 8 → NO truncate/append
	c.a.playWalkSound();
	assert.equal(c.played[0][0], "FS_WALK_LONG_NAME", "len ≥ 8 → sound used as-is (:4704–4706)");

	const d = mkActor({ ms: 0, walkCount: 0 });
	d.a.playWalkSound();
	assert.equal(d.played.length, 0, "no walk sounds → return (:4687–4688)");

	const e = mkActor({ ms: 0, walkCount: 1, walkSound: "*", terrain: "" });
	e.a.playWalkSound();
	assert.equal(e.played.length, 0, "star sound → return (:4692)");

	// uint8_t length wrap (Actor.cpp:4696): a 256-char sound wraps to l=0 < 8 → suffix appended
	const f = mkActor({ ms: 0, walkCount: 1, walkSound: "X".repeat(256), terrain: "" });
	f.a.playWalkSound();
	assert.equal(f.played[0][0], "XXXXXXXXa", "Sound.length & 0xff wraps mod 256 (:4696)");
});

test("r1578: PlayWarCry — warCries gate, BattleCry verbal with range+DSF.CIRCLE, monster 2da fallback (:3794–3804)", () => {
	const off = mkActor({});
	off.a.svc = () => ({ warCries: false });
	off.a.playWarCry(5);
	assert.equal(off.verbals.length, 0, "warCries off → nothing");

	const pc = mkActor({ inParty: 1, verbalFound: true });
	pc.a.playWarCry(7);
	assert.deepEqual(pc.verbals[0], [Verbal.BattleCry, 7, DSF.CIRCLE]);
	assert.equal(pc.played.length, 0, "PC with found verbal → no file fallback");

	const mon = mkActor({ inParty: 0, verbalFound: false });
	mon.a.playWarCry(3);
	assert.deepEqual(mon.verbals[0], [Verbal.BattleCry, 3, DSF.CIRCLE]);
	assert.deepEqual(
		mon.played[0][0],
		"MONCRY",
		"monster + verbal not found → GetSoundFromFile(BattleCry) + play (:3800–3803)",
	);
});

test("r1578: PlayArmorSound — all gates then GetArmorSound → playSound (:11800–11817)", () => {
	const ok = mkActor({});
	ok.a.playArmorSound();
	assert.deepEqual(ok.played[0][0], "ARMOR1");

	for (const [label, mutate] of [
		["!Ticks", (x) => (x.a.Ticks = 0)],
		["SILENCED", (x) => (x.a.Modified[IE.IE_STATE_ID] = IE.STATE_SILENCED)],
		[
			"no footsteps & not PC",
			(x) => {
				x.a.svc = () => ({ footstepSnds: false, pstflags: false });
			},
		],
		[
			"pst",
			(x) => {
				x.a.svc = () => ({ footstepSnds: true, pstflags: true });
			},
		],
		["combat", (x) => (x.a.services.game.combatCounter = 1)],
	]) {
		const w = mkActor({});
		mutate(w);
		w.a.playArmorSound();
		assert.equal(w.played.length, 0, `${label} → no clank`);
	}

	const pcNoFoot = mkActor({ inParty: 1 });
	pcNoFoot.a.svc = () => ({ footstepSnds: false, pstflags: false });
	pcNoFoot.a.playArmorSound();
	assert.equal(pcNoFoot.played.length, 1, "PCs clank even without footstep sounds (:11806–11807)");
});
