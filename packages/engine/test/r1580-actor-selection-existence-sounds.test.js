// r1580 — verify PlaySelectionSound (Actor.cpp:3745–3792) and PlayExistenceSounds
// (:3881–3928) in Actor.js against upstream. PlaySelectionSound: playedCommandSound=false;
// frequency = selectionSndFreq + pstflags, force or (!pstflags && freq>2) → 5; case 1
// returns, cases 2/3/4 gate on RAND(1,100); PC rare-select (RAND<=RARE_SELECT_CHANCE) →
// Verbal.SelectRare with RARE_SELECT_SOUNDS, else Verbal.Select with MC_SELECT_SOUNDS
// (PCStats.SoundSet set) or SELECT_SOUNDS, always DSF.CIRCLE; !found → GetSoundFromFile
// (Select) + play. PlayExistenceSounds: Persistent() → return; first-run adjustment
// time/nextComment > 1 (uint division) → nextComment += time; nextComment >= time →
// return; EXISTANCEDELAY 0xffffffff → return, 0 → VOODOO_EXISTENCE_DELAY_DEFAULT; plays
// only if nextComment && !Immobile() && WithinAudibleRange; GetVerbalConstant(Existence1,
// 5) INVALID (-1) or empty sb.Sound → reschedule; handle length>0 → SetAnimatedTalking;
// nextComment = uint32(time + RAND(delay/4, delay*7/4)). RAND is seeded via seedInstance.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { VOODOO_EXISTENCE_DELAY_DEFAULT } from "../src/includes/voodooconst.js";
import { Actor, IE } from "../src/index.js";

// probe the module RNG sequence a call will see
function rand100(seed, n) {
	seedInstance(seed);
	const out = [];
	for (let i = 0; i < n; i++) out.push(RAND(1, 100));
	return out;
}

function mkSel({
	freq = 5,
	pst = false,
	force = false,
	inParty = 0,
	soundSet = "",
	rareChance = 5,
	vbData = 7,
	found = true,
	fileSnd = "SEL2DA",
} = {}) {
	const played = [];
	const verbals = [];
	const a = new Actor({
		playSound: (ref) => played.push(ref),
	});
	a.svc = () => ({ selectionSndFreq: freq, pstflags: pst });
	a.InParty = inParty;
	a.PCStats = soundSet ? { SoundSet: soundSet } : null;
	a.playedCommandSound = true;
	a.verbalConstant = (...args) => {
		verbals.push(args);
		return found;
	};
	a.getSoundFromFile = (snd, vb) => {
		snd.ref = fileSnd;
		return true;
	};
	a.services.gameData = {
		getMiscRule: (k) => (k === "RARE_SELECT_CHANCE" ? rareChance : 0),
		getVBData: (k) => (k === "RARE_SELECT_SOUNDS" ? 3 : vbData),
	};
	return { a, played, verbals };
}

test("r1580: PlaySelectionSound — frequency switch, force, playedCommandSound (:3747–3767)", () => {
	// freq 1 → return, no sound, playedCommandSound cleared
	const f1 = mkSel({ freq: 1 });
	seedInstance(1);
	f1.a.playSelectionSound(false);
	assert.equal(f1.a.playedCommandSound, false, "playedCommandSound reset first (:3747)");
	assert.equal(f1.played.length, 0);
	assert.equal(f1.verbals.length, 0);

	// non-pst freq 3 → clamped to 5 → always plays (default case)
	const f3 = mkSel({ freq: 3, pst: false });
	seedInstance(1);
	f3.a.playSelectionSound(false);
	assert.equal(f3.verbals.length, 1, "!pstflags && freq>2 → 5, no RAND gate (:3750)");
	assert.deepEqual(f3.verbals[0], [Verbal.Select, 7, DSF.CIRCLE]);

	// force → 5 even at freq 1
	const ff = mkSel({ freq: 1, force: true });
	seedInstance(1);
	ff.a.playSelectionSound(true);
	assert.equal(ff.verbals.length, 1, "force → frequency 5");

	// pst freq 2 → frequency 3 (pst-only case): RAND(1,100) > 50 → return
	const pst = mkSel({ freq: 2, pst: true });
	const seq = rand100(77, 1);
	seedInstance(77);
	pst.a.playSelectionSound(false);
	if (seq[0] > 50)
		assert.equal(pst.verbals.length, 0, `pst freq3 gate: RAND=${seq[0]} > 50 → return`);
	else assert.equal(pst.verbals.length, 1);
});

test("r1580: PlaySelectionSound — rare select, soundset keys, 2da fallback (:3769–3790)", () => {
	// PC + rare roll <= 5 → SelectRare with RARE_SELECT_SOUNDS count
	const rare = mkSel({ inParty: 1, soundSet: "SET1" });
	const seq = rand100(42, 2);
	seedInstance(42);
	rare.a.playSelectionSound(false);
	if (seq[0] <= 5) {
		assert.deepEqual(
			rare.verbals[0],
			[Verbal.SelectRare, 3, DSF.CIRCLE],
			`rare roll ${seq[0]} <= 5 → SelectRare, RARE_SELECT_SOUNDS=3 (:3772–3774)`,
		);
	} else {
		assert.deepEqual(
			rare.verbals[0],
			[Verbal.Select, 7, DSF.CIRCLE],
			"MC_SELECT_SOUNDS (SoundSet set) (:3779–3781)",
		);
	}

	// non-PC, no soundset → SELECT_SOUNDS
	const npc = mkSel({ inParty: 0 });
	seedInstance(1);
	npc.a.playSelectionSound(false);
	assert.deepEqual(
		npc.verbals[0],
		[Verbal.Select, 7, DSF.CIRCLE],
		"SELECT_SOUNDS key for creatures (:3783–3785)",
	);

	// verbalConstant not found → GetSoundFromFile(Select) fallback + play (:3788–3790)
	const fb = mkSel({ found: false });
	seedInstance(1);
	fb.a.playSelectionSound(false);
	assert.equal(fb.played.length, 1);
	assert.equal(fb.played[0], "SEL2DA", "2da/ini fallback played");
});

function mkExist({
	persistent = false,
	time = 1000,
	nextComment = 600,
	delay = 100,
	audible = true,
	immobile = false,
	strref = 12345,
	sound = "EXIST1",
	lenMs = 800,
	seed = 9,
} = {}) {
	const played = [];
	const talked = [];
	const a = new Actor({
		playSound: (ref) => {
			played.push(ref);
			return { getLengthMs: () => lenMs };
		},
		game: { gameTime: time },
		getListenerPosition: () => ({ x: 0, y: 0 }),
		withinAudibleRange: () => audible,
		getStringBlock: (sr) => ({ Sound: sr === strref ? sound : "" }),
	});
	a.Pos = { x: 5, y: 6 };
	a.Timers = { nextComment };
	a.Modified = { [IE.IE_EXISTANCEDELAY]: delay };
	a.persistent = () => persistent;
	a.immobile = () => immobile;
	a.getVerbalConstant = () => strref;
	a.setAnimatedTalking = (l) => talked.push(l);
	return { a, played, talked };
}

test("r1580: PlayExistenceSounds — gates, first-run adjust, delay sentinels (:3883–3902)", () => {
	const p = mkExist({ persistent: true });
	seedInstance(9);
	p.a.playExistenceSounds();
	assert.equal(p.a.Timers.nextComment, 600, "Persistent() → return (:3883)");

	// first-run adjust: time/nextComment > 1 → nextComment += time, then >= time → return
	const first = mkExist({ time: 1000, nextComment: 100 });
	seedInstance(9);
	first.a.playExistenceSounds();
	assert.equal(
		first.a.Timers.nextComment,
		1100,
		"time/nextComment = 10 > 1 → += time, then >= time → return (:3888–3892)",
	);
	assert.equal(first.played.length, 0);

	const dneg = mkExist({ delay: 0xffffffff });
	seedInstance(9);
	dneg.a.playExistenceSounds();
	assert.equal(dneg.a.Timers.nextComment, 600, "EXISTANCEDELAY == -1 → return (:3895)");

	const d0 = mkExist({ delay: 0, seed: 5 });
	const seq = (() => {
		seedInstance(5);
		return RAND(
			Math.floor(VOODOO_EXISTENCE_DELAY_DEFAULT / 4),
			Math.floor(((VOODOO_EXISTENCE_DELAY_DEFAULT * 7) >>> 0) / 4),
		);
	})();
	seedInstance(5);
	d0.a.playExistenceSounds();
	assert.equal(
		d0.a.Timers.nextComment,
		(1000 + seq) >>> 0,
		"delay 0 → VOODOO_EXISTENCE_DELAY_DEFAULT (:3896–3898)",
	);
});

test("r1580: PlayExistenceSounds — audible play, INVALID/empty reschedule, talking length (:3905–3927)", () => {
	const ok = mkExist({});
	const seq = (() => {
		seedInstance(9);
		return RAND(25, Math.floor(((100 * 7) >>> 0) / 4));
	})();
	seedInstance(9);
	ok.a.playExistenceSounds();
	assert.deepEqual(
		ok.played,
		["EXIST1"],
		"WithinAudibleRange → GetVerbalConstant(Existence1,5) sound played (:3905–3920)",
	);
	assert.deepEqual(ok.talked, [800], "handle length > 0 → SetAnimatedTalking (:3922–3924)");
	assert.equal(
		ok.a.Timers.nextComment,
		(1000 + seq) >>> 0,
		"rescheduled time + RAND(delay/4, delay*7/4) (:3927)",
	);

	const noAud = mkExist({ audible: false });
	seedInstance(9);
	noAud.a.playExistenceSounds();
	assert.equal(noAud.played.length, 0, "not audible → skip play, still reschedule");
	assert.notEqual(noAud.a.Timers.nextComment, 600);

	const inv = mkExist({ strref: -1 });
	seedInstance(9);
	inv.a.playExistenceSounds();
	assert.equal(inv.played.length, 0, "strref INVALID → reschedule + return (:3910–3913)");
	assert.notEqual(inv.a.Timers.nextComment, 600);

	const emptySnd = mkExist({ sound: "" });
	seedInstance(9);
	emptySnd.a.playExistenceSounds();
	assert.equal(emptySnd.played.length, 0, "sb.Sound empty → reschedule + return (:3914–3917)");

	const imm = mkExist({ immobile: true });
	seedInstance(9);
	imm.a.playExistenceSounds();
	assert.equal(imm.played.length, 0, "Immobile() → no existence sound (:3907)");
});
