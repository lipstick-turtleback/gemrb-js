// r1633 — wave-9 MEDIUM sweep (report: docs/engine/audit-wave9-report.md,
// ledger: docs/engine/found-issues.md). Pins:
//  · w9-UI-7   CHUImporter bounds its window/control loops by the file length
//              (rule 21; upstream CHUImporter.cpp:36–39,389–400 is unchecked)
//  · w9-UI-8   a short ReadPoint names the record + offset instead of a
//              contextless TypeError (DataStream.cpp:78–84)
//  · w9-UI-9   TextContainer's layout exclusion progress guard
//              (TextContainer.cpp:592 `assert(exContent != content)`)
//  · w9-EFFECTS-2 removeLevelEffects shows the mschool/msectype row through
//              LoadTable + DisplayRollStringName (EffectQueue.cpp:1679–1691)
//  · w9-EFFECTS-3 ScriptedAnimation::Draw takes the tint by value, so a
//              multi-entry VEF entry cannot double-tint the next one
//              (ScriptedAnimation.cpp:588)
//  · w9-EFFECTS-4 FX_TARGET_PARTY forces FX_APPLIED after the fan-out
//              (EffectQueue.cpp:603)
//  · w9-EFFECTS-5 the unported-opcode report is per queue, not per engine
//  · w9-GAMESCRIPT-4 a truncated .BCS response block is logged, not dereferenced
//              (ParseBCS.cpp:191–206)
//  · w9-SCRIPTABLE-6 Actor.svc() latches the real third/iwd2fx/pstflags globals
//              (Interface.h:695–700, EffectQueue.cpp:68)
//  · w9-SCRIPTABLE-7 CureInvisibility/CureSanctuary route through core->ApplyEffect
//              (Actor.cpp:10924–10926,10955)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GUIColors } from "../src/core/DisplayMessage.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { TextContainer } from "../src/core/GUI/TextSystem/TextContainer.js";
import { Color } from "../src/core/RGBAColor.js";
import {
	Actor,
	AnimationFactory,
	addLogWriter,
	BlitFlags,
	CycleEntry,
	EffectQueue,
	FX_DURATION,
	FX_RESIST,
	FX_RESULT,
	GFFlags,
	IE,
	IE_VVC,
	MemoryStream,
	P_HOLD,
	ParseBCS,
	parseChu,
	Region,
	RL,
	ScriptedAnimation,
	Sprite2D,
	toggleLogging,
} from "../src/index.js";

// ── log capture (rule 12 pins: every finding is proven by its log line) ─────

function captureLogs(fn) {
	const messages = [];
	toggleLogging(true);
	addLogWriter({ writeLogMessage: (msg) => messages.push(String(msg.message ?? msg)), flush() {} });
	try {
		return { value: fn(), messages };
	} finally {
		toggleLogging(false, true);
	}
}

const has = (messages, needle) => messages.some((m) => String(m).includes(needle));

// ── w9-UI-7 / w9-UI-8: CHUImporter bounds + read context ────────────────────

/** A minimal 28-byte-panel CHU: header, panels, an (offset,len) control table and
 * raw control records. `declaredWindows` may over-declare the panel count, and a
 * control record may be shorter than the 14-byte common prefix. */
function buildChu({ declaredWindows, panels, records }) {
	const winOff = 20;
	const panelSize = 28;
	const ctlOff = winOff + panels.length * panelSize;
	const recordStart = ctlOff + records.length * 8;
	const total = recordStart + records.reduce((a, b) => a + b, 0);
	const bytes = new Uint8Array(total);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("CHUIV1  "), 0);
	dv.setUint32(8, declaredWindows ?? panels.length, true);
	dv.setUint32(12, ctlOff, true);
	dv.setUint32(16, winOff, true);
	panels.forEach((p, i) => {
		const o = winOff + i * panelSize;
		dv.setUint16(o, p.id ?? i, true);
		dv.setUint16(o + 4, p.x ?? 0, true);
		dv.setUint16(o + 6, p.y ?? 0, true);
		dv.setUint16(o + 8, p.w ?? 100, true);
		dv.setUint16(o + 10, p.h ?? 100, true);
		dv.setUint16(o + 12, 0, true);
		dv.setUint16(o + 14, p.count ?? 0, true);
		bytes.set(new TextEncoder().encode(p.mos ?? "").subarray(0, 8), o + 16);
		dv.setUint16(o + 24, p.first ?? 0, true);
	});
	let at = recordStart;
	records.forEach((len, i) => {
		dv.setUint32(ctlOff + i * 8, at, true);
		dv.setUint32(ctlOff + i * 8 + 4, len, true);
		dv.setUint32(at, i + 1, true); // control id in the first dword
		at += len;
	});
	return bytes;
}

test("r1633 w9-UI-7: an over-declared window count is clamped to the file length and logged", () => {
	const bytes = buildChu({ declaredWindows: 0xffffff, panels: [{ count: 0 }], records: [] });
	const { value, messages } = captureLogs(() => parseChu(bytes, "OVERCOUNT"));
	assert.equal(value.windows.length, 1, "the file holds one panel");
	assert.ok(has(messages, "window count 16777215 exceeds the file length; clamped to 1"));
});

test("r1633 w9-UI-7: an over-declared control count is clamped to the control table", () => {
	// One panel claiming 5 controls while the table holds a single 40-byte record.
	// The bound is the remaining file bytes / 8 (a (offset,len) pair): the declared
	// counts are not trusted before the loop, so the file length is the cap.
	const bytes = buildChu({ panels: [{ count: 100 }], records: [40] });
	const { value, messages } = captureLogs(() => parseChu(bytes, "OVERCTRL"));
	assert.equal(value.controls.length, 6, "the table caps the loop (48 bytes → 6 slots)");
	assert.ok(has(messages, "control count 100 exceeds the control table (6 entries)"));
});

test("r1633 w9-UI-8: a truncated control record names itself instead of throwing", () => {
	// 6 bytes: the control id (dword) fits, the origin ReadPoint (2×int16) does not.
	const bytes = buildChu({ panels: [{ count: 1 }], records: [6] });
	const { value, messages } = captureLogs(() => parseChu(bytes, "TRUNCATED"));
	assert.equal(value.controls.length, 1, "the control is still reported");
	assert.deepEqual([value.controls[0].x, value.controls[0].y], [0, 0], "zero origin");
	assert.ok(has(messages, "ReadPoint past end of stream: control origin"), "names the record");
	assert.ok(has(messages, "offset"), "names the offset");
});

// ── w9-UI-9: the layout exclusion progress guard ────────────────────────────

/** 5px glyphs, 10px lines — deterministic metrics (same stub as the paragraph pins). */
function stubFont() {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	return font;
}

test("r1633 w9-UI-9: an exclusion point that stays inside its content breaks instead of spinning", () => {
	const container = new TextContainer(new Region(0, 0, 100, 100));
	container.font = stubFont();
	container.appendText("aaa");
	container.appendText("bbb");
	const stuck = container.contents[1];
	// A hostile geometry: every probe of the layout point answers the content being
	// laid out, so the exclusion loop can never make progress — the C++ assert
	// (TextContainer.cpp:592) is the only exit.
	container.contentAtPoint = () => stuck;
	const { messages } = captureLogs(() => container.layoutContentsFrom(1));
	assert.ok(has(messages, "layout exclusion could not make progress at ("), "logged, rule 12");
	assert.ok(
		container.layout.some((l) => l.content === stuck),
		"the content is still placed at the point it could not leave",
	);
});

// ── w9-EFFECTS-3: the tint is taken by value ───────────────────────────────

test("r1633 w9-EFFECTS-3: Draw tints a local copy, so a twin's COLOR_MOD cannot double-tint the parent", () => {
	const blits = [];
	const driver = { blitGameSpriteWithPalette: (...a) => blits.push(a), blitGameSprite() {} };
	const make = (tint) => {
		const sa = new ScriptedAnimation({ videoDriver: driver });
		const frames = [new Sprite2D(new Region(0, 0, 10, 10)), new Sprite2D(new Region(0, 0, 10, 10))];
		sa.loadAnimationFactory(new AnimationFactory("VVC", frames, [new CycleEntry(2, 0)], [0, 1]));
		sa.setPhase(P_HOLD);
		sa.justCreated = false;
		sa.Transparency = IE_VVC.TINT;
		sa.Tint = new Color(tint, tint, tint, 255);
		return sa;
	};
	const parent = make(128);
	parent.twin = make(64);
	const caller = new Color(64, 64, 64, 255);
	parent.draw(new Region(0, 0, 640, 480), caller, 0, BlitFlags.NONE);
	assert.equal(blits.length, 2, "twin + parent");
	assert.deepEqual([blits[0][4].r, blits[0][4].g, blits[0][4].b], [16, 16, 16], "twin: 64*64>>8");
	assert.deepEqual(
		[blits[1][4].r, blits[1][4].g, blits[1][4].b],
		[32, 32, 32],
		"parent: 128*64>>8 — not (128*16)>>8",
	);
	assert.deepEqual([caller.r, caller.g, caller.b], [64, 64, 64], "the caller's tint is untouched");
	blits.length = 0;
	parent.draw(new Region(0, 0, 640, 480), caller, 0, BlitFlags.NONE);
	assert.deepEqual([blits[1][4].r, blits[1][4].g, blits[1][4].b], [32, 32, 32], "no compounding");
});

// ── w9-EFFECTS-4: PARTY forces FX_APPLIED ──────────────────────────────────

test("r1633 w9-EFFECTS-4: FX_TARGET_PARTY returns FX_APPLIED even when the last member refuses", () => {
	const a1 = { Pos: { x: 1, y: 1 }, fxqueue: new EffectQueue({}), getGlobalID: () => 1 };
	const a2 = { Pos: { x: 2, y: 2 }, fxqueue: new EffectQueue({}), getGlobalID: () => 2 };
	const q = new EffectQueue({ getParty: () => [a1, a2], resolveEffect: () => 12 });
	q.setOwner(a1);
	const seen = [];
	q.applyEffect = (actor, effect) => {
		seen.push([actor, effect.Opcode]);
		return actor === a2 ? FX_RESULT.ABORT : FX_RESULT.APPLIED;
	};
	const partyFx = Object.assign(q.createEffect(12, 0, 0, FX_DURATION.INSTANT_PERMANENT), {
		Target: 3,
	});
	const res = q.addEffectToTarget(partyFx, a1, null, { x: 0, y: 0 });
	assert.deepEqual(
		seen.map(([actor]) => actor),
		[a2, a1], // EffectQueue.cpp:591–598 fans out backwards (r1648 W10-FXA-3)
		"both members saw the effect",
	);
	assert.equal(res, FX_RESULT.APPLIED, "EffectQueue.cpp:603 forces FX_APPLIED");
});

// ── w9-EFFECTS-5: per-queue unported-opcode reports ────────────────────────

test("r1633 w9-EFFECTS-5: each queue reports an unported opcode once (no engine-global memory)", () => {
	const q1 = new EffectQueue({ getOpcodeDesc: () => null });
	const q2 = new EffectQueue({ getOpcodeDesc: () => null });
	const template = new EffectQueue({});
	const { messages } = captureLogs(() => {
		q1.applyEffect(null, template.createEffect(500, 0, 0, FX_DURATION.INSTANT_PERMANENT));
		q1.applyEffect(null, template.createEffect(500, 0, 0, FX_DURATION.INSTANT_PERMANENT));
		q2.applyEffect(null, template.createEffect(500, 0, 0, FX_DURATION.INSTANT_PERMANENT));
	});
	const lines = messages.filter((m) => String(m).includes("Opcode 500 has no handler")).length;
	assert.equal(lines, 2, "one report per queue");
});

// ── w9-EFFECTS-2: the removal feedback goes through the real seams ─────────

test("r1633 w9-EFFECTS-2: removeLevelEffects shows the school row via LoadTable + DisplayRollStringName", () => {
	const shown = [];
	const tables = [];
	const q = new EffectQueue({
		resolveEffect: () => -1,
		loadTable: (ref) => {
			tables.push(ref);
			return { queryFieldAsStrRef: (row, col) => 400 + row * 10 + col };
		},
		displayRollStringName: (ref, color, actor) => shown.push([ref, color, actor]),
	});
	const target = { name: "t" };
	const effect = Object.assign(q.createEffect(1, 0, 0, FX_DURATION.INSTANT_LIMITED), {
		Power: 1,
		PrimaryType: 3,
		SecondaryType: 5,
		Resistance: FX_RESIST.CAN_DISPEL,
	});
	q.addEffect(effect);
	q.removeLevelEffects(3, RL.MATCHSCHOOL | RL.DISPELLABLE, 3, target);
	assert.deepEqual(tables, ["mschool"], 'gamedata->LoadTable("mschool", true)');
	assert.equal(shown.length, 1);
	assert.deepEqual(shown[0], [430, GUIColors.WHITE, target], "row's column 0, shown on the actor");

	// RL_MATCHSECTYPE reads msectype instead
	shown.length = 0;
	tables.length = 0;
	const q2 = new EffectQueue({
		resolveEffect: () => -1,
		loadTable: (ref) => {
			tables.push(ref);
			return { queryFieldAsStrRef: (row, col) => 500 + row * 10 + col };
		},
		displayRollStringName: (ref, color, actor) => shown.push([ref, color, actor]),
	});
	const e2 = Object.assign(q2.createEffect(1, 0, 0, FX_DURATION.INSTANT_LIMITED), {
		Power: 1,
		PrimaryType: 3,
		SecondaryType: 5,
		Resistance: FX_RESIST.CAN_DISPEL,
	});
	q2.addEffect(e2);
	q2.removeLevelEffects(3, RL.MATCHSECTYPE | RL.DISPELLABLE, 5, target);
	assert.deepEqual(tables, ["msectype"]);
	assert.deepEqual(shown[0], [550, GUIColors.WHITE, target]);
});

test("r1633 w9-EFFECTS-2: a missing table shows nothing, and the default seams say so", () => {
	const shown = [];
	const q = new EffectQueue({
		resolveEffect: () => -1,
		loadTable: () => null,
		displayRollStringName: (ref) => shown.push(ref),
	});
	const e = Object.assign(q.createEffect(1, 0, 0, FX_DURATION.INSTANT_LIMITED), {
		PrimaryType: 3,
		Resistance: FX_RESIST.CAN_DISPEL,
	});
	q.addEffect(e);
	q.removeLevelEffects(3, RL.MATCHSCHOOL | RL.DISPELLABLE, 3, null);
	assert.deepEqual(shown, [], "no line without a table");
	// a harness that supplies neither seam names the missing service (rule 12)
	const bare = new EffectQueue({ resolveEffect: () => -1 });
	const b = Object.assign(bare.createEffect(1, 0, 0, FX_DURATION.INSTANT_LIMITED), {
		PrimaryType: 3,
		Resistance: FX_RESIST.CAN_DISPEL,
	});
	bare.addEffect(b);
	const { messages } = captureLogs(() => bare.removeLevelEffects(3, RL.MATCHSCHOOL, 3, null));
	assert.ok(has(messages, "LoadTable(mschool): no table service supplied"));
});

// ── w9-GAMESCRIPT-4: a truncated response block ────────────────────────────

test("r1633 w9-GAMESCRIPT-4: a CR block without its RS header is logged and left inert", () => {
	const logs = [];
	const parser = new ParseBCS({ log: (...args) => logs.push(args) });
	const stream = new MemoryStream("TRUNC.BCS", new TextEncoder().encode("CR"));
	const block = parser.readResponseBlock(stream);
	assert.ok(block, "the block is still returned");
	assert.equal(block.condition, null);
	assert.deepEqual(block.responseSet.responses, [], "no actions to run");
	assert.equal(logs.length, 1, "exactly one diagnostic");
	assert.equal(logs[0][0], "error");
	assert.match(logs[0][1], /truncated script: response block at offset/);
});

// ── w9-SCRIPTABLE-6: the global latches ───────────────────────────────────

test("r1633 w9-SCRIPTABLE-6: svc() carries the real third/iwd2fx/pstflags latches", () => {
	const threeEd = new Actor({
		hasFeature: (f) => f === GFFlags.RULES_3ED || f === GFFlags.ENHANCED_EFFECTS,
	});
	assert.equal(threeEd.third, true, "Scriptable latches RULES_3ED");
	assert.equal(threeEd.svc().third, true, "… and svc() reports it (was hard-coded false)");
	assert.equal(threeEd.svc().iwd2fx, true, "HasFeature(ENHANCED_EFFECTS), EffectQueue.cpp:68");
	assert.equal(threeEd.svc().pstflags, false);

	const pst = new Actor({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	assert.equal(pst.svc().pstflags, true);
	assert.equal(pst.svc().third, false);
	assert.equal(pst.svc().iwd2fx, false, "no ENHANCED_EFFECTS on BG2");
});

// ── w9-SCRIPTABLE-7: the cure effects ride core->ApplyEffect ───────────────

test("r1633 w9-SCRIPTABLE-7: CureInvisibility applies ForceVisible through core->ApplyEffect", () => {
	const applied = [];
	const queue = new EffectQueue({
		resolveEffect: (name) => ({ ForceVisible: 142, "State:Invisible": 100 })[name] ?? 0xffffffff,
	});
	const actor = new Actor({
		fxqueue: queue,
		applyEffect: (fx, target, caster) => {
			applied.push([fx.Opcode, target, caster]);
			return FX_RESULT.APPLIED;
		},
	});
	actor.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE;
	actor.cureInvisibility();
	assert.equal(applied.length, 1, "the Interface gauntlet saw the effect");
	assert.equal(applied[0][0], 142);
	assert.equal(applied[0][1], actor);
	assert.equal(applied[0][2], actor, "core->ApplyEffect(fx, this, this)");
	assert.equal(queue.effects.length, 0, "the queue itself is left to the gauntlet");
});

test("r1633 w9-SCRIPTABLE-7: CureSanctuary applies Cure:Sanctuary through core->ApplyEffect", () => {
	const applied = [];
	const queue = new EffectQueue({
		resolveEffect: (name) => ({ "Cure:Sanctuary": 213 })[name] ?? 0xffffffff,
	});
	const actor = new Actor({
		fxqueue: queue,
		applyEffect: (fx, target, caster) => {
			applied.push([fx.Opcode, target, caster]);
			return FX_RESULT.APPLIED;
		},
	});
	actor.cureSanctuary();
	assert.equal(applied.length, 1);
	assert.equal(applied[0][0], 213);
	assert.equal(applied[0][1], actor);
	assert.equal(applied[0][2], actor);
});
