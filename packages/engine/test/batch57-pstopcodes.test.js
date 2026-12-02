// Batch 57 PSTOpcodes stage 1 (round 433): fx_bless (82), fx_curse (cb),
// fx_embalm (ce) — the PST-specific effect opcodes riding the Actor state/stat
// engine. Non-cumulative state gates, save-throw subtraction, embalm healing.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { buildPstOpcodes, FX_DURATION, FX_RESULT, IE, ScriptableType } from "../src/index.js";

// A minimal Actor-like target with the state/stat/combat surface the handlers use.
const mkTarget = () => {
	const stats = {
		[IE.IE_STATE_ID]: 0,
		[IE.IE_SAVEVSDEATH]: 10,
		[IE.IE_MAXHITPOINTS]: 20,
		[IE.IE_HITPOINTS]: 20,
	};
	const bases = { [IE.IE_HITPOINTS]: 20 };
	return {
		stats,
		bases,
		toHitArgs: null,
		acArgs: null,
		colorMod: null,
		stateGet(mod) {
			return stats[IE.IE_STATE_ID] & mod;
		},
		stateSet(mod) {
			stats[IE.IE_STATE_ID] |= mod;
		},
		getStat(s) {
			return stats[s] ?? 0;
		},
		setStat(s, v) {
			stats[s] = v;
		},
		getBase(s) {
			return bases[s] ?? 0;
		},
		setBase(s, v) {
			bases[s] = v;
		},
		setColorMod(...args) {
			this.colorMod = args;
		},
		ToHit: {
			HandleFxBonus(mod, perm) {
				this.args = [mod, perm];
			},
		},
		AC: {
			HandleFxBonus(mod, perm) {
				this.args = [mod, perm];
			},
		},
	};
};
const getDesc = (name) => buildPstOpcodes().find((d) => d.name === name);
const mkFx = (p1 = 2, p2 = 0) => ({
	Parameter1: p1,
	Parameter2: p2,
	CasterLevel: 3,
	TimingMode: FX_DURATION.INSTANT_PERMANENT,
});

test("PST opcode registration (PSTOpcodes.cpp:53–)", () => {
	const descs = buildPstOpcodes();
	// EffectDesc seeds the opcode field with -1 (PSTOpcodes.cpp:53–, `//0x82` is a
	// comment); OpcodeRegistry.init re-binds it from effects.ids (EffectQueue.cpp:103–106)
	assert.equal(descs.find((d) => d.name === "Bless").opcode, -1);
	assert.equal(descs.find((d) => d.name === "Curse").opcode, -1);
	assert.equal(descs.find((d) => d.name === "Embalm").opcode, -1);
});

test("fx_bless sets state + subtracts saves (PSTOpcodes.cpp:1027–1048)", () => {
	const t = mkTarget();
	const res = getDesc("Bless").fn(null, t, mkFx(2));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(t.stateGet(IE.STATE_BLESS));
	assert.equal(t.getStat(IE.IE_SAVEVSDEATH), 8, "10 - 2");
	assert.deepEqual(t.ToHit.args, [-2, true]);
	assert.ok(t.colorMod, "SetColorMod called");
	// non-cumulative
	assert.equal(getDesc("Bless").fn(null, t, mkFx(2)), FX_RESULT.NOT_APPLIED);
});

test("fx_curse sets state + subtracts saves (PSTOpcodes.cpp:1050–1071)", () => {
	const t = mkTarget();
	const res = getDesc("Curse").fn(null, t, mkFx(1));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(t.stateGet(IE.STATE_PST_CURSE));
	assert.equal(t.getStat(IE.IE_SAVEVSDEATH), 9);
	assert.equal(getDesc("Curse").fn(null, t, mkFx(1)), FX_RESULT.NOT_APPLIED);
});

test("fx_embalm heals + AC bonus (PSTOpcodes.cpp:1119–1141)", () => {
	const t = mkTarget();
	const fx = mkFx(0, 1); // Parameter1=0, Parameter2=1 → CasterLevel*2
	const res = getDesc("Embalm").fn(null, t, fx);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(fx.Parameter1, 6, "CasterLevel 3 * 2");
	assert.equal(t.getStat(IE.IE_MAXHITPOINTS), 26);
	assert.equal(t.getBase(IE.IE_HITPOINTS), 26);
	assert.deepEqual(t.AC.args, [2, true], "Parameter2 → AC bonus 2");
	assert.equal(getDesc("Embalm").fn(null, t, mkFx(0, 1)), FX_RESULT.NOT_APPLIED);
});

test("fx_embalm rolls when no Parameter2 (PSTOpcodes.cpp:1127–1131)", () => {
	const t = mkTarget();
	const fx = mkFx(0, 0);
	getDesc("Embalm").fn(null, t, fx);
	assert.equal(fx.Parameter1, 2, "ctx.roll(1,6,1) default = 1+1");
	assert.deepEqual(t.AC.args, [1, true], "no Parameter2 → AC bonus 1");
});

// ── stage 2: iron_fist / set_status / move_view / stop_all_action ──────────

test("fx_iron_fist default + packed bonuses (PSTOpcodes.cpp:1156–1168)", () => {
	const t = mkTarget();
	t.stats[IE.IE_FISTHIT] = 0;
	t.stats[IE.IE_FISTDAMAGE] = 0;
	getDesc("IronFist").fn(null, t, { Parameter1: 0, Parameter2: 0 });
	assert.equal(t.getStat(IE.IE_FISTHIT), 3);
	assert.equal(t.getStat(IE.IE_FISTDAMAGE), 6);
	const t2 = mkTarget();
	t2.stats[IE.IE_FISTHIT] = 0;
	t2.stats[IE.IE_FISTDAMAGE] = 0;
	getDesc("IronFist").fn(null, t2, { Parameter1: (5 << 16) | 2, Parameter2: 1 });
	assert.equal(t2.getStat(IE.IE_FISTHIT), 2);
	assert.equal(t2.getStat(IE.IE_FISTDAMAGE), 5);
});

test("fx_set_status set/cure, permanent vs timed (PSTOpcodes.cpp:119–137)", () => {
	const t = mkTarget();
	t.baseStateSet = (m) => (t.baseState = (t.baseState || 0) | m);
	t.baseStateCure = (m) => (t.baseState &= ~m);
	t.stateCure = (m) => (t.stats[IE.IE_STATE_ID] &= ~m);
	const fx = {
		Parameter1: 1,
		Parameter2: IE.STATE_PANIC,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	};
	assert.equal(getDesc("SetStatus").fn(null, t, fx), FX_RESULT.PERMANENT);
	assert.ok(t.baseState & IE.STATE_PANIC, "permanent → base state");
	fx.Parameter1 = 0;
	getDesc("SetStatus").fn(null, t, fx);
	assert.equal(t.baseState & IE.STATE_PANIC, 0, "cure");
});

test("fx_move_view / fx_stop_all_action inject game services (PSTOpcodes.cpp:1142–1151)", () => {
	let moved = null;
	let stopped = null;
	// r1648 W10-OPC-12: upstream reaches both laws through core->GetGame()
	// (:1111 GetCurrentArea, :1146–1150 TimeStop), so the game carries them — the old
	// `getCurrentArea`/`timeStop` seams were supplied by nothing.
	const descs = buildPstOpcodes({
		getGame: () => ({
			gameTime: 0,
			getCurrentArea: () => ({}),
			timeStop: (_who, dur) => (stopped = dur),
		}),
		setMoveViewPort: (pos, speed) => (moved = [pos, speed]),
	});
	const mv = descs.find((d) => d.name === "MoveView");
	mv.fn(null, null, { Pos: { x: 1, y: 2 }, Parameter1: 5 });
	assert.deepEqual(moved, [{ x: 1, y: 2 }, 5]);
	const stop = descs.find((d) => d.name === "StopAllAction");
	stop.fn(null, null, { Parameter2: 1 });
	assert.equal(stopped, 0);
	stop.fn(null, null, { Parameter2: 0 });
	assert.equal(stopped, 0xffffffff);
});

// ── stage 3: retreat_from / transfer_hp ─────────────────────────────────────

test("fx_retreat_from run/walk/backs-away (PSTOpcodes.cpp:88–113)", () => {
	const t = mkTarget();
	const away = [];
	t.runAwayFrom = (_pos, dist, noBack) => away.push([dist, noBack]);
	let runFlags = 0;
	t.setRunFlags = (f) => (runFlags = f);
	const owner = { Pos: { x: 0, y: 0 } };
	assert.equal(
		getDesc("RetreatFrom").fn(null, t, { Parameter2: 0 }),
		FX_RESULT.NOT_APPLIED,
		"no owner",
	);
	const fx = { Parameter2: 8, Parameter3: 0 };
	assert.equal(getDesc("RetreatFrom").fn(owner, t, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(fx.Parameter3, 100, "default distance");
	assert.deepEqual(away[0], [100, false], "backs away one-shot");
	const fx2 = { Parameter2: 0, Parameter3: 50 };
	assert.equal(getDesc("RetreatFrom").fn(owner, t, fx2), FX_RESULT.APPLIED);
	assert.equal(runFlags, 128, "IF_RUNNING");
});

test("fx_transfer_hp swap + transfer (PSTOpcodes.cpp:321–373)", () => {
	const mk = (hp, max) => {
		const bases = { [IE.IE_HITPOINTS]: hp };
		const stats = { [IE.IE_HITPOINTS]: hp, [IE.IE_MAXHITPOINTS]: max };
		return {
			Type: ScriptableType.ST_ACTOR,
			getBase: (s) => bases[s],
			setBase: (s, v) => (bases[s] = v),
			getStat: (s) => stats[s],
			newBase: (s, v) => (bases[s] += v),
			damage: (d) => d,
		};
	};
	const owner = mk(10, 20);
	const target = mk(5, 20);
	// swap (Parameter2=2)
	assert.equal(getDesc("TransferHP").fn(owner, target, { Parameter2: 2 }), FX_RESULT.NOT_APPLIED);
	assert.equal(owner.getBase(IE.IE_HITPOINTS), 5);
	assert.equal(target.getBase(IE.IE_HITPOINTS), 10);
	// transfer (Parameter2=0): receiver=target, donor=owner
	const o2 = mk(10, 20);
	const t2 = mk(5, 20);
	getDesc("TransferHP").fn(o2, t2, { Parameter2: 0, Parameter1: 3, IsVariable: 0 });
	assert.equal(t2.getBase(IE.IE_HITPOINTS), 8, "target healed by 3");
});

// ── stage 4: flash_screen / special_effect ──────────────────────────────────

test("fx_flash_screen sets fade color (PSTOpcodes.cpp:375–384)", () => {
	let fade = null;
	let from = null;
	const descs = buildPstOpcodes({
		setFadeColor: (c) => (fade = c),
		setFadeFromColor: (n) => (from = n),
	});
	const res = descs
		.find((d) => d.name === "FlashScreen")
		.fn(null, null, { Parameter1: 0x00332211 });
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(fade.r, 0x11);
	assert.equal(fade.g, 0x22);
	assert.equal(fade.b, 0x33);
	assert.equal(fade.a, 0xff);
	assert.equal(from, 2);
});

test("fx_special_effect casts the special spell (PSTOpcodes.cpp:602–625)", () => {
	const cast = [];
	const owner = {
		SpellResRef: "OLDSPELL",
		directlyCastSpell: (_t, res, lvl) => cast.push([res, lvl]),
		setSpellResRef: (r) => (owner.SpellResRef = r),
	};
	const fx = { Parameter2: 1, CasterLevel: 5 };
	const res = getDesc("SpecialEffect").fn(owner, {}, fx);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(fx.Resource, "BALL");
	assert.deepEqual(cast[0], ["BALL", 5]);
	assert.equal(owner.SpellResRef, "OLDSPELL", "spell resref restored");
});

// ── stage 5: prayer / hostile_image ─────────────────────────────────────────

test("fx_prayer blesses/curse by alignment (PSTOpcodes.cpp:573–600)", () => {
	const applied = [];
	const ally1 = { getStat: () => 10 }; // good
	const ally2 = { getStat: () => 10 }; // good
	const target = {
		getStat: () => 10,
		getCurrentArea: () => ({ getActorCount: () => 2, getActor: (i) => [ally1, ally2][i] }),
	};
	const descs = buildPstOpcodes({
		createEffect: (name) => ({ name }),
		applyEffect: (fx, tar) => applied.push([fx.name, tar]),
	});
	const res = descs
		.find((d) => d.name === "Prayer")
		.fn({}, target, { Parameter1: 1, Parameter2: 0, Source: "src" });
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(applied.length, 2);
	assert.equal(applied[0][0], "Bless", "good target blesses good allies");
	assert.equal(applied[1][0], "Bless");
	// neutral target → not applied
	const neutral = { getStat: () => 100, getCurrentArea: () => ({ getActorCount: () => 0 }) };
	assert.equal(descs.find((d) => d.name === "Prayer").fn({}, neutral, {}), FX_RESULT.NOT_APPLIED);
});

test("fx_hostile_image is an upstream stub (PSTOpcodes.cpp:1170–1174)", () => {
	assert.equal(getDesc("HostileImage").fn(null, null, {}), FX_RESULT.NOT_APPLIED);
});

// ── stage 6: jumble_curse ───────────────────────────────────────────────────

test("fx_jumble_curse hiccup + spell failure (PSTOpcodes.cpp:660–686)", () => {
	const t = mkTarget();
	t.stats[IE.IE_STATE_ID] = 0;
	let overhead = null;
	t.overHead = { setText: (s) => (overhead = s) };
	t.getHit = () => {};
	const descs = buildPstOpcodes({ getGame: () => ({ gameTime: 200 }), getString: () => "hiccup!" });
	const jc = descs.find((d) => d.name === "JumbleCurse");
	// Parameter3/75 != Parameter4/75 → hiccup (150/75=2, 0/75=0)
	const fx = { Parameter1: 0, Parameter3: 150, Parameter4: 0 };
	assert.equal(jc.fn(null, t, fx), FX_RESULT.APPLIED);
	assert.equal(overhead, "hiccup!");
	assert.equal(fx.Parameter4, 150);
	assert.equal(fx.Parameter3, 200);
	assert.equal(t.getStat(IE.IE_DEADMAGIC), 1);
	assert.equal(t.getStat(IE.IE_SPELLFAILUREMAGE), 100);
	// dead → not applied
	t.stats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(jc.fn(null, t, { Parameter3: 0, Parameter4: 0 }), FX_RESULT.NOT_APPLIED);
});

// ── stage 7: speak_with_dead / detect_evil ──────────────────────────────────

test("fx_speak_with_dead countdown + variable (PSTOpcodes.cpp:688–700)", () => {
	const t = mkTarget();
	t.stats[IE.IE_STATE_ID] = 0;
	assert.equal(getDesc("SpeakWithDead").fn(null, t, {}), FX_RESULT.NOT_APPLIED, "not dead");
	t.stats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	let setVar = null;
	const descs = buildPstOpcodes({
		getGame: () => ({ gameTime: 100 }),
		setVariable: (_tgt, name, val) => (setVar = [name, val]),
	});
	const swd = descs.find((d) => d.name === "SpeakWithDead");
	const fx = { FirstApply: true, Duration: 101, Parameter4: 0 };
	swd.fn(null, t, fx);
	assert.equal(fx.Parameter4, 0, "101-100=1, setVariable, then --");
	assert.deepEqual(setVar, ["Speak_with_Dead", 0]);
});

test("fx_detect_evil duration fix + periodic pulse (PSTOpcodes.cpp:702–727)", () => {
	// r1648 W10-OPC-12: the duration rewrite is the file-local ConvertTiming (:735–743),
	// and the pulse fans out through a throwaway EffectQueue (:1195–1201) — the old pins
	// stubbed two seams that no build ever supplied, so neither law was actually run.
	const pulses = [];
	const queued = [];
	const t = mkTarget();
	t.getCurrentArea = () => ({});
	t.Pos = { x: 0, y: 0 };
	const descs = buildPstOpcodes({
		getGame: () => ({ gameTime: 30 }),
		defaultTicksPerSec: () => 15,
		createEffect: (name, color) => ({ name, color }),
		makeQueue: () => ({
			setOwner: (owner) => queued.push(["owner", owner]),
			addEffect: (effect) => queued.push(["effect", effect]),
			affectAllInRange: (...args) => pulses.push(args),
		}),
	});
	const de = descs.find((d) => d.name === "DetectEvil");
	const fx = {
		FirstApply: true,
		CasterLevel: 4,
		Parameter2: 0,
		Parameter1: 0,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		Duration: 0,
	};
	assert.equal(de.fn(null, t, fx), FX_RESULT.APPLIED);
	// ConvertTiming: (50 + 25*4) seconds → ticks; INSTANT_LIMITED, GameTime added later
	assert.equal(fx.Duration, 150 * 15, "50 + 25*4 seconds in ticks");
	assert.equal(fx.TimingMode, FX_DURATION.INSTANT_LIMITED);
	assert.equal(pulses.length, 1, "GameTime 30 % speed 30 == 0");
	assert.deepEqual(queued[0], ["owner", null], "the queue belongs to the caster");
	assert.equal(queued[1][1].name, "Color:BriefRGB", "the pulse rides the queue (:1197)");
	assert.deepEqual(pulses[0].slice(2), [
		8, // alignment
		3, // evil
		100, // range * 10
		t, // every target but the caster
	]);
});

// ── stage 8: play_bam_blended ───────────────────────────────────────────────

test("fx_play_bam_blended VVC attach (PSTOpcodes.cpp:148–190)", () => {
	const added = [];
	const sca = {
		setBlend() {},
		playOnce() {
			this.once = true;
		},
		setDefaultDuration() {},
		setPos() {},
		detachTwin: () => null,
		alterPalette() {},
	};
	const target = { addVVCell: (s) => added.push(s) };
	const owner = { getCurrentArea: () => ({ addVVCell: (s) => added.push(s) }) };
	const descs = buildPstOpcodes({ getScriptedAnimation: () => sca });
	const play = descs.find((d) => d.name === "PlayBAM1");
	assert.equal(play.fn(null, null, {}), FX_RESULT.NOT_APPLIED, "no owner/target");
	assert.equal(play.fn({ getCurrentArea: () => null }, null, {}), FX_RESULT.APPLIED, "no area");
	const fx = {
		Resource: "BAM",
		Parameter1: 0,
		Parameter2: 0,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		Duration: 100,
		Pos: { x: 0, y: 0 },
	};
	assert.equal(play.fn(owner, target, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(sca.once, true, "playonce for permanent");
	assert.equal(added.length, 1);
	assert.equal(added[0], sca);
});

// ── stage 9: play_bam_not_blended ───────────────────────────────────────────

test("fx_play_bam_not_blended offsets + attach modes (PSTOpcodes.cpp:192–273)", () => {
	const mkSca = () => ({
		ZOffset: 0,
		YOffset: 0,
		XOffset: 0,
		twin: null,
		setBlend() {},
		setFade() {},
		playOnce() {
			this.once = true;
		},
		setDefaultDuration() {},
		setPos() {},
		detachTwin: () => null,
		alterPalette() {},
	});
	const added = [];
	const target = { addVVCell: (s) => added.push(s) };
	const owner = { getCurrentArea: () => ({ addVVCell: (s) => added.push(s) }) };
	const sca = mkSca();
	const descs = buildPstOpcodes({ getScriptedAnimation: () => sca });
	const play = descs.find((d) => d.name === "PlayBAM2");
	// foreground (0x20000) + sticky (4096) → target attach, +9999 offsets
	const fx = {
		Resource: "BAM",
		Parameter1: 0,
		Parameter2: 0x20000 | 4096,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		Duration: 100,
		Pos: { x: 0, y: 0 },
		DiceSides: 0,
	};
	assert.equal(play.fn(owner, target, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(sca.ZOffset, 9999);
	assert.equal(sca.YOffset, 9999);
	assert.equal(added[0], sca);
	// background default → -9999, area VVC
	const sca2 = mkSca();
	const descs2 = buildPstOpcodes({ getScriptedAnimation: () => sca2 });
	const fx2 = {
		Resource: "BAM",
		Parameter1: 0,
		Parameter2: 0,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		Duration: 100,
		Pos: { x: 0, y: 0 },
		DiceSides: 0,
	};
	descs2.find((d) => d.name === "PlayBAM2").fn(owner, null, fx2);
	assert.equal(sca2.ZOffset, -9999);
});

// ── stage 10: change_background / multiple_vvc ──────────────────────────────

test("fx_change_background sets map background (PSTOpcodes.cpp:676–684)", () => {
	let bg = null;
	const descs = buildPstOpcodes({
		getGame: () => ({ getCurrentArea: () => ({ setBackground: (res, dur) => (bg = [res, dur]) }) }),
	});
	assert.equal(
		descs
			.find((d) => d.name === "ChangeBackground")
			.fn(null, null, { Resource: "BG", Duration: 50 }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(bg, ["BG", 50]);
});

test("fx_multiple_vvc attaches VEF (PSTOpcodes.cpp:628–656)", () => {
	const added = [];
	const owner = { getCurrentArea: () => ({ addVVCell: (v) => added.push(v) }) };
	const vef = { id: "vef" };
	const descs = buildPstOpcodes({ getVEFObject: () => vef });
	const mv = descs.find((d) => d.name === "MultipleVVC");
	assert.equal(mv.fn({ getCurrentArea: () => null }, null, {}), FX_RESULT.NOT_APPLIED, "no area");
	assert.equal(mv.fn(owner, null, { Resource: "VEF" }), FX_RESULT.NOT_APPLIED);
	assert.equal(added[0], vef);
});
