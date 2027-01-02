// SPDX-License-Identifier: GPL-2.0-or-later
// r1688 wave-10 opcode LOW pins:
//   W10-OPC-7  a standalone `.EFF` that is not "EFF V2.0" is version 1, decoded from
//              offset 0 (EFFImporter.cpp:28–33, :75–84)
//   W10-OPC-8  PutEffectV2 writes the real "EFF V2.0" prefix under RULES_3ED (:198–202)
//   W10-OPC-9  the UseAsLibrary branches: JUST_EXPIRED un-expiry, Parameter5 → 0 and the
//              FirstApply marker (:211–222, :241, :262–266)
//   W10-OPC-10 Spell:Remove's two loop shapes — the do-while at-least-once case and the
//              persisted `while (fx->Parameter1--)` mutation (FXOpcodes.cpp:5301–5307)
//   W10-OPC-13 Projectile::GetStartOffset is a service-taking law, not a fabricated `this`
//              (Projectile.cpp:2183–2242)
//   W10-OPC-14 the casting-glow sparkle copy uses the registry's own ref, not an inline
//              `opcode: -1` literal (FXOpcodes.cpp:4618)
//   W10-OPC-3  an unwired SrcManager seam is reported instead of silently skipping the SRC
//              display path (GameData.h:263, rule 12)
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
	parseEff,
	putEffectV2,
} from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { getStartOffsetFor, Projectile } from "../src/core/Projectile.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

/** Collect log lines while `fn` runs. */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`),
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

/** The BG2 effect names this batch needs, plus their numbers. */
const EFFECTS = {
	"Spell:Remove": 0x93,
	Sparkle: 0x29,
	DisplayString: 0x8b,
	"Protection:DisplayString": 0xa6,
};

function registry(overrides = {}) {
	const reg = new OpcodeRegistry();
	const ctx = { resolveEffect: (name) => EFFECTS[name] ?? -1, ...overrides };
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

test("W10-OPC-7: a legacy (version-1) .EFF decodes from offset 0", () => {
	// 48-byte V1 body with opcode 0x0c in its first two bytes and no signature at all.
	const body = new Uint8Array(CRE_EFFECT_V1_SIZE);
	body[0] = 0x0c;
	body[2] = 7; // Target
	body[3] = 3; // Power
	body[4] = 9; // Parameter1 (low byte)
	const parsed = parseEff(body, "legacy.eff");
	assert.equal(parsed.version, 1, "GetEffectV1 (:75–77) — anything but EFF V2.0 is version 1");
	assert.equal(parsed.opcode, 0x0c);
	assert.equal(parsed.target, 7);
	assert.equal(parsed.power, 3);
	assert.equal(parsed.parameter1, 9);
	assert.equal(parsed.fileVersion, "V1.0");
	assert.equal(parsed.name, "legacy.eff");
	// and a V2 file still takes the header path
	const v2 = new Uint8Array(8 + CRE_EFFECT_V2_SIZE);
	v2.set([...new TextEncoder().encode("EFF V2.0")], 0);
	const parsed2 = parseEff(v2, "modern.eff");
	assert.equal(parsed2.version, 2);
	assert.equal(parsed2.signature, "EFF ");
	assert.equal(parsed2.fileVersion, "V2.0");
	// a truncated V1 record is still a loud failure
	assert.throws(() => parseEff(new Uint8Array(8), "short.eff"), /truncated version-1 body/);
});

test("W10-OPC-8: RULES_3ED writes the real EFF V2.0 signature", () => {
	const fxq = fx({ Opcode: 1 });
	const plain = putEffectV2(fxq, { hasFeature: () => false });
	assert.deepEqual([...plain.subarray(0, 8)], [0, 0, 0, 0, 0, 0, 0, 0], "non-3E: blank prefix");
	const rd = putEffectV2(fxq, { hasFeature: (f) => f === GFFlags.RULES_3ED });
	assert.equal(new TextDecoder().decode(rd.subarray(0, 8)), "EFF V2.0");
	assert.equal(rd.length, CRE_EFFECT_V2_SIZE);
});

test("W10-OPC-9: the UseAsLibrary branches write upstream's values", () => {
	const expired = fx({
		Opcode: 1,
		TimingMode: FX_DURATION.JUST_EXPIRED,
		Parameter5: 7,
	});
	const lib = decodeCreEffect(putEffectV2(expired, { useAsLibrary: true }));
	assert.equal(
		lib.timingMode,
		FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
		"JUST_EXPIRED is un-expired to 9 without 3E rules (:212–222)",
	);
	assert.equal(lib.parameter5, 0, "Parameter5 is forced to 0 in library mode (:241)");
	assert.equal(lib.firstApply, 1, "the FirstApply marker keeps Parameter5 ? 1 : 0 (:262–266)");

	const rd = decodeCreEffect(
		putEffectV2(expired, { useAsLibrary: true, hasFeature: (f) => f === GFFlags.RULES_3ED }),
	);
	assert.equal(rd.timingMode, FX_DURATION.INSTANT_PERMANENT, "3E rules: INSTANT_PERMANENT");

	const plain = decodeCreEffect(putEffectV2(expired, {}));
	assert.equal(
		plain.timingMode,
		FX_DURATION.JUST_EXPIRED,
		"outside a library nothing is rewritten",
	);
	assert.equal(plain.parameter5, 7);
	assert.equal(plain.firstApply, 0, "the marker is blank padding outside library mode");
});

test("an effect with a number in its special place is saved with its resources (UNIONCOPY-1)", () => {
	const saved = decodeCreEffect(
		putEffectV2(fx({ Opcode: 232, IsVariable: 10, Resource: "CDIWDTR1" })),
	);
	assert.equal(saved.resource?.toUpperCase?.() ?? saved.Resource, "CDIWDTR1");
});

test("W10-OPC-10: Spell:Remove depletes like upstream, both loop shapes", () => {
	const reg = registry();
	const remove = reg.findEffect("Spell:Remove");
	assert.ok(remove, "Spell:Remove is registered");

	// case 1 — `do {} while (HaveSpell(…, HS_DEPLETE))`: at least one attempt, then one per copy.
	const calls = [];
	let copies = 2;
	const book = {
		countSpells: () => copies,
		haveSpell: (_res, flags) => {
			calls.push(flags);
			if (copies === 0) return false;
			copies -= 1;
			return true;
		},
	};
	const target = { spellbook: book, services: {} };
	remove.fn(null, target, fx({ Resource: "SPWI304", Parameter2: 1 }));
	assert.equal(calls.length, 3, "two depletes plus the failing test that ends the do-while");

	// and with nothing known the do-while still runs once (upstream's do-while, not a while)
	const emptyCalls = [];
	remove.fn(
		null,
		{
			spellbook: {
				countSpells: () => 0,
				haveSpell: () => {
					emptyCalls.push(1);
					return false;
				},
			},
			services: {},
		},
		fx({ Resource: "SPWI304", Parameter2: 1 }),
	);
	assert.equal(emptyCalls.length, 1, "the body runs before the first test");

	// case 2 — the persisted Parameter1 is the counter and the terminating post-decrement wraps.
	const counted = [];
	const e2 = fx({ Resource: "SPWI304", Parameter2: 2, Parameter1: 3 });
	remove.fn(
		null,
		{
			spellbook: { haveSpell: () => counted.push(1) },
			services: {},
		},
		e2,
	);
	assert.equal(counted.length, 3, "Parameter1 deplete attempts");
	assert.equal(e2.Parameter1, 0xffffffff, "`while (fx->Parameter1--)` leaves the field wrapped");

	// the rule-21 guard: an adversarial Parameter1 cannot spin forever
	const huge = fx({ Resource: "SPWI304", Parameter2: 2, Parameter1: 0xffff_ffff });
	let spins = 0;
	const lines = captureLogs(() =>
		remove.fn(
			null,
			{
				spellbook: {
					haveSpell: () => {
						spins += 1;
					},
				},
				services: {},
			},
			huge,
		),
	);
	assert.ok(spins <= 1024, `clamped to the deplete guard, ran ${spins}`);
	assert.equal(huge.Parameter1, 0xffffffff);
	assert.match(lines.join("\n"), /exceeds the 1024 deplete attempts/);
});

test("W10-OPC-13: GetStartOffset is a service-taking law", () => {
	const actor = {
		getAnims: () => ({ getCircleSize: () => 3 }),
		getOrientation: () => Orient.S,
		validTarget: () => false,
	};
	const normal = getStartOffsetFor({}, actor);
	assert.notEqual(normal.y, 0, "a south-facing selection circle offsets the glow");
	// PST_STATE_FLAGS is the only service the law reads (Projectile.cpp:2183–2242)
	const pst = getStartOffsetFor({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS }, actor);
	assert.deepEqual({ x: pst.x, y: pst.y }, { x: 0, y: 0 }, "PST has no casting-glow offset");
	// the method is the same law with the instance's own services
	const viaMethod = Projectile.prototype.getStartOffset.call(
		{ services: { hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS } },
		actor,
	);
	assert.deepEqual({ x: viaMethod.x, y: viaMethod.y }, { x: 0, y: 0 });
});

test("W10-OPC-14: an out-of-table casting glow copies the registry's Sparkle ref", () => {
	const reg = registry({ gameData: { castingGlows: [], initCastingGraphics: () => {} } });
	const glow = reg.findEffect("CastingGlow");
	assert.ok(glow, "CastingGlow is registered");
	let captured = null;
	const target = {
		validTarget: () => false,
		applyEffectCopy: (_fx, ref) => {
			captured = ref;
		},
	};
	// Parameter2 past the glow table → the sparkle stand-in (FXOpcodes.cpp:4617–4619)
	glow.fn(null, target, fx({ Opcode: 0x8c, Parameter2: 99, Parameter1: 5 }));
	assert.equal(
		captured,
		EFFECTS.Sparkle,
		"the ref is the resolved opcode, not an opcode: -1 literal",
	);
});

test("W10-OPC-3: a missing SrcManager seam is reported once per resource", () => {
	// No SrcManager on gameData — upstream always has one (GameData.h:263), so the SRC path
	// would vanish silently (rule 12). The report is per resource, so a 2DA-only game does
	// not log once per effect.
	const reg = registry({ gameData: { getListFrom2DA: () => [] } });
	const disp = reg.findEffect("DisplayString");
	const target = { stateGet: () => 0, overColor: null };
	const lines = captureLogs(() => {
		disp.fn(null, target, fx({ Resource: "MRSKEL01.src", Parameter1: 1 }));
		disp.fn(null, target, fx({ Resource: "MRSKEL01.src", Parameter1: 1 }));
	});
	const hits = lines.join("\n").match(/SrcManager\.GetSrc seam missing/g) ?? [];
	assert.equal(hits.length, 1, "once per resource, not once per effect");
});
