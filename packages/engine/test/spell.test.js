// Wave-1 faithful port pins: core/Spell.h + Spell.cpp (round 314).
// Header-by-level selection, simplified-duration law, casting distance,
// damage/taming scans, the effect-block stamping + duration hacks + focus
// bonus, the casting-glow sound naming, and the IE_SPELL_TYPE_SONG quirk.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Effect,
	FX_DURATION,
	FX_TARGET,
	IE,
	IE_SPELL_TYPE_SONG,
	IE_SPL,
	PEF_LINE,
	Point,
	SPL_FLAGS,
	SPLExtHeader,
	Spell,
	TAMING_OPCODES,
} from "../src/index.js";

const hdr = (o) => Object.assign(new SPLExtHeader(), o);
const fx = (o) => Object.assign(new Effect(), o);

test("GetExtHeader: simplified duration forces header 0 (Spell.h:127–137)", () => {
	const s = new Spell();
	s.ext_headers = [hdr({ Range: 10 }), hdr({ Range: 20 })];
	assert.equal(s.getExtHeader(1).Range, 20);
	s.Flags = SPL_FLAGS.SIMPLIFIED_DURATION;
	assert.equal(s.getExtHeader(1).Range, 10, "simplified → always 0");
	assert.equal(s.getExtHeader(9).Range, 10, "which is forced to 0 before the bounds check");
	const plain = new Spell();
	plain.ext_headers = [hdr({ Range: 10 })];
	assert.equal(plain.getExtHeader(9), null);
});

test("GetHeaderIndexFromLevel: RequiredLevel scan (Spell.cpp:66–79)", () => {
	const s = new Spell();
	s.ext_headers = [
		hdr({ RequiredLevel: 1 }),
		hdr({ RequiredLevel: 5 }),
		hdr({ RequiredLevel: 10 }),
	];
	assert.equal(s.getHeaderIndexFromLevel(1), 0);
	assert.equal(s.getHeaderIndexFromLevel(4), 0);
	assert.equal(s.getHeaderIndexFromLevel(5), 1);
	assert.equal(s.getHeaderIndexFromLevel(9), 1);
	assert.equal(s.getHeaderIndexFromLevel(10), 2);
	assert.equal(s.getHeaderIndexFromLevel(99), 2, "clamps to last");
	assert.equal(s.getHeaderIndexFromLevel(-1), -1);
	assert.equal(new Spell().getHeaderIndexFromLevel(1), -1);
	s.Flags = SPL_FLAGS.SIMPLIFIED_DURATION;
	assert.equal(s.getHeaderIndexFromLevel(7), 7, "simplified → level is the index");
});

test("GetCastingDistance: min(Range, visual), TARGET_DEAD infinite (Spell.cpp:288–313)", () => {
	const s = new Spell();
	s.ext_headers = [hdr({ Range: 30, Target: 1 })];
	const sender = { Type: 4, getVisualRange: () => 28 };
	assert.equal(s.getCastingDistance(sender), 28, "min(30, 28)");
	sender.getVisualRange = () => 40;
	assert.equal(s.getCastingDistance(sender), 30);
	s.ext_headers[0].Target = 3; // TARGET_DEAD
	assert.equal(s.getCastingDistance(sender), 0x7fffffff);
	// actor caster level selects the header
	s.ext_headers = [hdr({ Range: 10, Target: 1 }), hdr({ Range: 50, RequiredLevel: 5, Target: 1 })];
	const actor = { Type: 0, getVisualRange: () => 100, getCasterLevel: () => 6 };
	assert.equal(s.getCastingDistance(actor), 50, "level 6 → header 1");
});

test("ContainsDamageOpcode (Spell.cpp:357) / ContainsTamingOpcode (Spell.cpp:373)", () => {
	const s = new Spell();
	s.ext_headers = [hdr({ features: [fx({ Opcode: 12 })] })];
	assert.ok(s.containsDamageOpcode());
	assert.ok(!s.containsTamingOpcode());
	s.ext_headers = [hdr({ features: [fx({ Opcode: 32 })] })]; // Cure:Death
	assert.ok(s.containsTamingOpcode());
	assert.ok(!s.containsDamageOpcode());
	// casting_features ignored by taming scan
	s.ext_headers = [hdr({ features: [] })];
	s.casting_features = [fx({ Opcode: 32 })];
	assert.ok(!s.containsTamingOpcode());
	assert.ok(TAMING_OPCODES.has(257) && TAMING_OPCODES.has(232));
	assert.equal(PEF_LINE, 16384);
});

test("GetEffectBlock stamps + hostile flag + SELF split (Spell.cpp:188–280)", () => {
	const s = new Spell();
	s.Flags = SPL_FLAGS.NO_LOS;
	s.SpellLevel = 3;
	const dmg = fx({ Opcode: 12, Target: FX_TARGET.PRESET });
	const selfFx = fx({ Opcode: 17, Target: FX_TARGET.SELF });
	s.ext_headers = [hdr({ features: [dmg, selfFx] })];
	const self = { Type: 0, getGlobalID: () => 7, Modified: {} };
	const applied = [];
	const q = s.getEffectBlock(self, new Point(1, 2), 0, 5, 99, {
		applyEffectQueue: (sq) => applied.push(sq),
	});
	assert.equal(dmg.CasterLevel, 5);
	assert.equal(dmg.InventorySlot, 0xffff, "spell discriminator");
	assert.equal(dmg.SourceFlags, SPL_FLAGS.NO_LOS | SPL_FLAGS.HOSTILE, "damage → hostile");
	assert.equal(dmg.CasterID, 7);
	assert.equal(dmg.SpellLevel, 3);
	assert.equal(dmg.Projectile, 99);
	assert.equal(selfFx.Projectile, 0);
	assert.ok(selfFx.Pos.equals(new Point(1, 2)));
	assert.equal(q.getEffectsCount(), 1);
	assert.equal(applied.length, 1);
	// casting features via block_index -1, count = CastingFeatureCount
	s.casting_features = [fx({ Opcode: 12, Target: FX_TARGET.PRESET }), fx({ Opcode: 12 })];
	s.CastingFeatureCount = 1;
	const cq = s.getEffectBlock(self, new Point(0, 0), -1, 1, 0, {});
	assert.equal(cq.getEffectsCount(), 1, "only CastingFeatureCount features");
});

test("GetEffectBlock: PST-friendly suppresses hostile; simplified duration hack", () => {
	const s = new Spell();
	// pstFriendly = pstflags && !(Hostile & 4) — bit 4 ABSENT means friendly
	s.ext_headers = [hdr({ Hostile: 0, features: [fx({ Opcode: 12, Target: FX_TARGET.PRESET })] })];
	const self = { Type: 0, getGlobalID: () => 1, Modified: {} };
	s.getEffectBlock(self, new Point(0, 0), 0, 1, 0, { pstflags: true });
	assert.equal(
		s.ext_headers[0].features[0].SourceFlags & SPL_FLAGS.HOSTILE,
		0,
		"friendly → no hostile",
	);
	// Hostile bit 4 set → not friendly → hostile added
	const h = new Spell();
	h.ext_headers = [hdr({ Hostile: 4, features: [fx({ Opcode: 12, Target: FX_TARGET.PRESET })] })];
	h.getEffectBlock(self, new Point(0, 0), 0, 1, 0, { pstflags: true });
	assert.ok(h.ext_headers[0].features[0].SourceFlags & SPL_FLAGS.HOSTILE);
	// simplified duration: TimePerLevel*index + TimeConstant, × round_sec
	const t = new Spell();
	t.Flags = SPL_FLAGS.SIMPLIFIED_DURATION;
	t.TimePerLevel = 2;
	t.TimeConstant = 3;
	t.ext_headers = [
		hdr({ features: [fx({ Opcode: 17, TimingMode: 0, Target: FX_TARGET.PRESET })] }),
	];
	t.getEffectBlock(self, new Point(0, 0), 4, 1, 0, { round_sec: 6 });
	assert.equal(t.ext_headers[0].features[0].Duration, (2 * 4 + 3) * 6);
});

test("GetEffectBlock: duration modifier stats + spell focus bonus", () => {
	const s = new Spell();
	s.SpellType = IE_SPL.WIZARD;
	s.ext_headers = [
		hdr({
			features: [fx({ Opcode: 17, Duration: 100, Target: FX_TARGET.PRESET, PrimaryType: 1 })],
		}),
	];
	const caster = { Type: 0, getGlobalID: () => 1, Modified: { [IE.IE_SPELLDURATIONMODMAGE]: 150 } };
	s.getEffectBlock(caster, new Point(0, 0), 0, 1, 0, {
		spellfocus: [
			{ stat: 0, val1: 0, val2: 0 },
			{ stat: 99, val1: 2, val2: 4 },
		],
	});
	const f = s.ext_headers[0].features[0];
	assert.equal(f.Duration, 150, "100 × 150 / 100");
	// Spell.cpp:175 — Modified is a stat-indexed *array*, so an untouched school stat is 0 and the
	// `case 0` arm adds nothing (wave-17 S4-02: this pin used to read a sparse stand-in's `undefined`
	// as "any other value" and expect val2).
	assert.equal(f.SavingThrowBonus, 0, "an unset school stat adds nothing");
	caster.Modified[99] = 1;
	s.getEffectBlock(caster, new Point(0, 0), 0, 1, 0, {
		spellfocus: [{ stat: 0 }, { stat: 99, val1: 2, val2: 4 }],
	});
	assert.equal(f.SavingThrowBonus, 2, "specialist → val1");
	caster.Modified[99] = 2;
	s.getEffectBlock(caster, new Point(0, 0), 0, 1, 0, {
		spellfocus: [{ stat: 0 }, { stat: 99, val1: 2, val2: 4 }],
	});
	assert.equal(f.SavingThrowBonus, 6, "any other non-zero → val2 (2 + 4)");
});

test("GetEffectBlock: the IE_SPELL_TYPE_SONG=3 quirk fires for PSION", () => {
	const s = new Spell();
	s.SpellType = IE_SPL.PSION; // 3 — matches IE_SPELL_TYPE_SONG
	assert.equal(IE_SPELL_TYPE_SONG, 3);
	s.ext_headers = [
		hdr({ features: [fx({ Opcode: 17, Duration: 100, Target: FX_TARGET.PRESET })] }),
	];
	const caster = { Type: 0, getGlobalID: () => 1, Modified: {} };
	let queried = null;
	s.getEffectBlock(caster, new Point(0, 0), 0, 1, 0, {
		resolveEffect: (name) => (name === "SpellDurationModifier" ? 281 : 0),
		hasEffectWithParam: (_c, op, param) => {
			queried = { op, param };
			return { Parameter1: 200 };
		},
	});
	assert.deepEqual(queried, { op: 281, param: 2 });
	assert.equal(s.ext_headers[0].features[0].Duration, 200, "song-branch factor applied to psion");
	// SONG (5) does NOT trigger the branch
	s.SpellType = IE_SPL.SONG;
	s.ext_headers[0].features[0].Duration = 100;
	s.getEffectBlock(caster, new Point(0, 0), 0, 1, 0, {
		resolveEffect: () => 281,
		hasEffectWithParam: () => ({ Parameter1: 200 }),
	});
	assert.equal(
		s.ext_headers[0].features[0].Duration,
		100,
		"song type 5 untouched (upstream quirk)",
	);
});

test("AddCastingGlow: CHA_ naming + glow effect (Spell.cpp:81–137)", () => {
	const s = new Spell();
	s.CastingSound = 5;
	s.CastingGraphics = 50;
	s.SpellType = IE_SPL.WIZARD;
	const played = [];
	const owner = { Pos: new Point(0, 0), getOrientation: () => 0, castingSound: 0 };
	const q = {
		effects: [],
		addEffect(fx) {
			this.effects.push(fx);
		},
		getOwner: () => owner,
	};
	s.addCastingGlow(q, 5, IE.SEX_FEMALE, {
		hasFeature: () => true,
		playDirectional: (res) => {
			played.push(res);
			return 42;
		},
		gameTime: 1000,
	});
	assert.deepEqual(played, ["CHA_fm05"], "female mage, sound 5");
	assert.equal(owner.castingSound, 42);
	assert.equal(q.effects.length, 1);
	const glow = q.effects[0];
	assert.equal(glow.Opcode, 140);
	assert.equal(glow.Parameter2, 50);
	assert.equal(glow.TimingMode, FX_DURATION.ABSOLUTE);
	assert.equal(glow.Duration, 1005);
	assert.equal(glow.InventorySlot, 0xffff);
	// built by EffectQueue::CreateEffect (EffectQueue.cpp:307–322), not a bare Effect
	assert.equal(glow.Target, FX_TARGET.SELF);
	assert.equal(glow.ProbabilityRangeMax, 100);
	assert.ok(glow.Pos.isInvalid(), "Pos.Invalidate()");
	// priest → p; bg1 → CAS_ naming
	s.SpellType = IE_SPL.PRIEST;
	s.CastingSound = 0x100 | 3; // bg2 style background bit
	const q2 = {
		effects: [],
		addEffect(fx) {
			this.effects.push(fx);
		},
		getOwner: () => owner,
	};
	s.addCastingGlow(q2, 2, IE.SEX_MALE, {
		hasFeature: () => false,
		playDirectional: (r) => played.push(r),
		gameTime: 0,
	});
	assert.equal(played[1], "CAS_Pp9s", "bg1 priest, min(0x103,9)=9, duration≤3 → 's'");
});

test("Spell constant registries (Spell.h:27–49)", () => {
	assert.equal(SPL_FLAGS.HOSTILE, 0x400);
	assert.equal(SPL_FLAGS.SIMPLIFIED_DURATION, 0x40);
	assert.equal(SPL_FLAGS.HLA, 0x4000);
	assert.equal(IE_SPL.WIZARD, 1);
	assert.equal(IE_SPL.PRIEST, 2);
	assert.equal(IE_SPL.INNATE, 4);
	assert.equal(IE_SPL.SONG, 5);
	assert.equal(IE.SEX_SUMMON_DEMON, 9);
});
