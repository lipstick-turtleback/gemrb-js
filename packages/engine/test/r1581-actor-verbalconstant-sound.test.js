// r1581 — verify VerbalConstant (Actor.cpp:3577–3611) and GetVerbalConstantSound
// (:9037–9078) in Actor.js against upstream. VerbalConstant: VCMap[start] remap; Die
// bypasses the STATE_CANTLISTEN gate, all others return false when set; flags ^=
// DS_CONSOLE|DS_SPEECH|DS_CIRCLE (:3586); PC-with-SoundSet walks count-1..0 calling
// GetVerbalConstantSound + GetSoundFolder(1, ref) and checks gameData->Exists wav/ogg —
// first hit displays Verbal(firstVB + RAND(0, n)) with flags|DS_CONST|DS_RESOLVED via
// DisplayStringCoreVC; non-PC path uses GetVerbalConstant strref (!= -1) → DisplayStringCore.
// GetVerbalConstantSound: SoundSet "main" → 13-entry VB2Suffix remap +
// "{:.5}{:.2}" (SoundSet truncated to 5 + 2-digit suffix), unknown idx → empty; csound[idx]
// → SoundSet + char; else icewind "{}{:02d}" of (resolved ? idx : VCMap[idx]); non-PC →
// empty then GetSoundFromINI (RESDATA_INI) or GetSoundFrom2DA with the raw idx.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { csound, Verbal } from "../src/core/Scriptable/Actor.js";
import { Actor, IE } from "../src/index.js";

function mkActor({ features = [], soundSet = "", stateId = 0 } = {}) {
	const calls = { vc: [], core: [], exists: [] };
	const a = new Actor({
		hasFeature: (f) => features.includes(f),
	});
	a.Modified = { [IE.IE_STATE_ID]: stateId };
	a.PCStats = soundSet ? { SoundSet: soundSet } : null;
	a.getSoundFolder = (full, ref) => `FOLDER/${ref}`;
	a.getSoundFromINI = (snd, idx) => {
		snd.ref = `INI${idx}`;
	};
	a.getSoundFrom2DA = (snd, idx) => {
		snd.ref = `2DA${idx}`;
	};
	a.getVerbalConstant = (start, count) => (count < 0 ? (a.StrRefs?.[start] ?? -1) : 4321);
	a.services.gameData = {
		exists: (ref, cls, ci) => {
			calls.exists.push([ref, cls, ci]);
			return ref.includes("HIT");
		},
	};
	a.services.displayStringCoreVC = (...args) => calls.vc.push(args);
	a.services.displayStringCore = (...args) => calls.core.push(args);
	return { a, calls };
}

test("r1581: VerbalConstant — VCMap remap, CANTLISTEN gate (Die bypass), flags XOR (:3580–3586)", () => {
	// non-Die + CANTLISTEN → false, nothing displayed
	const dead = mkActor({ stateId: IE.STATE_CANTLISTEN });
	assert.equal(
		dead.a.verbalConstant(Verbal.Select, 1, 0),
		false,
		"CANTLISTEN → false for non-Die (:3582–3584)",
	);
	assert.equal(dead.calls.core.length + dead.calls.vc.length, 0);

	// Die bypasses the gate (PCStats null → strref path; stub returns 4321)
	const die = mkActor({ stateId: IE.STATE_CANTLISTEN });
	assert.equal(die.a.verbalConstant(Verbal.Die, 1, 0), true, "Die bypasses CANTLISTEN (:3581)");
	assert.deepEqual(
		die.calls.core[0].slice(1),
		[4321, DSF.CONSOLE | DSF.SPEECH | DSF.CIRCLE],
		"flags ^= CONSOLE|SPEECH|CIRCLE (:3586)",
	);

	// flags input XOR: passing SPEECH leaves CONSOLE|CIRCLE
	const fl = mkActor({});
	fl.a.verbalConstant(Verbal.Select, 1, DSF.SPEECH);
	assert.deepEqual(
		fl.calls.core[0].slice(1),
		[4321, DSF.CONSOLE | DSF.CIRCLE],
		"SPEECH ^ (C|S|C) = C|C",
	);
});

test("r1581: VerbalConstant — SoundSet path walks count-1..0, wav/ogg exists, RAND pick (:3588–3602)", () => {
	const { a, calls } = mkActor({ soundSet: "SET" });
	// make getVerbalConstantSound produce refs; exists() true only for refs containing HIT
	a.getVerbalConstantSound = (snd, idx) => {
		snd.ref = idx === Verbal.Select + 1 ? "HITME" : `NO${idx}`;
	};
	const rand = (() => {
		seedInstance(7);
		return RAND(0, 1); // the winning draw RAND(0, n) with n=1
	})();
	seedInstance(7);
	const found = a.verbalConstant(Verbal.Select, 2, 0);
	assert.equal(found, true, "second slot's sound exists → found");
	// walked from count-1 down: first probe Select+1 (exists) → displays Select + RAND(0,1)
	assert.deepEqual(calls.exists[0][0], "FOLDER/HITME");
	assert.equal(calls.vc.length, 1);
	assert.equal(calls.vc[0][1], Verbal.Select + rand, "Verbal(firstVB + RAND(0, count)) (:3598)");
	assert.equal(
		calls.vc[0][2],
		DSF.CONSOLE | DSF.SPEECH | DSF.CIRCLE | DSF.CONST | DSF.RESOLVED,
		"flags|DS_CONST|DS_RESOLVED (:3598)",
	);

	// nothing exists → found=false, probed all the way down to n=0
	const none = mkActor({ soundSet: "SET" });
	none.a.getVerbalConstantSound = (snd, idx) => {
		snd.ref = `NO${idx}`;
	};
	seedInstance(7);
	assert.equal(
		none.a.verbalConstant(Verbal.Select, 3, 0),
		false,
		"no wav/ogg → false after full walk",
	);
	assert.equal(none.calls.vc.length, 0);
	assert.equal(none.calls.exists.length, 6, "probed count..1, wav+ogg each (:3595–3596)");
});

test("r1581: GetVerbalConstantSound — main suffix table, csound, icewind pad, 2da/ini (:9041–9076)", () => {
	// "main" soundset: VB2Suffix remap — idx 9 → suffix "03"
	const main = mkActor({ soundSet: "main" });
	const s1 = { ref: "x" };
	main.a.getVerbalConstantSound(s1, 9);
	assert.equal(
		s1.ref,
		"main03",
		"VB2Suffix[0]=9 → suffixes[0]='03', SoundSet truncated to 5 ({:.5}) (:9048–9061)",
	);
	const s2 = { ref: "x" };
	main.a.getVerbalConstantSound(s2, 19); // VB2Suffix[12]=19 → "39"
	assert.equal(s2.ref, "main39");
	const s3 = { ref: "x" };
	main.a.getVerbalConstantSound(s3, 5); // not in VB2Suffix → empty
	assert.equal(s3.ref, "", "idx not in VB2Suffix → Sound.Reset() (:9056–9059)");

	// csound[idx] overrides
	const cs = mkActor({ soundSet: "SET9" });
	csound[10] = "A"; // char, as boot.js stores it (suffix[0])
	try {
		const s4 = { ref: "x" };
		cs.a.getVerbalConstantSound(s4, 10);
		assert.equal(s4.ref, "SET9A", "csound[idx] → SoundSet + char (:9062–9065)");
	} finally {
		csound[10] = 0;
	}

	// icewind style: "{}{:02d}" with resolved ? idx : VCMap[idx]
	const iw = mkActor({ soundSet: "IW2" });
	const s5 = { ref: "x" };
	iw.a.getVerbalConstantSound(s5, 7, false);
	assert.equal(s5.ref, "IW207", "VCMap[7]=7 (identity) → padStart(2,'0') (:9068)");
	const s6 = { ref: "x" };
	iw.a.getVerbalConstantSound(s6, 7, true);
	assert.equal(s6.ref, "IW207", "resolved → raw idx");

	// non-PC: empty then INI (RESDATA_INI) or 2DA with raw idx
	const npcIni = mkActor({ features: [GFFlags.RESDATA_INI] });
	const s7 = { ref: "x" };
	npcIni.a.getVerbalConstantSound(s7, 12);
	assert.equal(s7.ref, "INI12", "RESDATA_INI → GetSoundFromINI(Verbal(idx)) (:9072–9074)");
	const npc2da = mkActor({});
	const s8 = { ref: "x" };
	npc2da.a.getVerbalConstantSound(s8, 12);
	assert.equal(s8.ref, "2DA12", "else GetSoundFrom2DA (:9075–9077)");
});
