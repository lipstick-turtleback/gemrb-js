// r1574 — verify SetCircleSize (Actor.cpp:470–528) and SetColor (:8083–8118) in Actor.js
// against upstream. SetCircleSize: no anims → return; UnselectableTimer → magenta idx 4;
// STATE_PANIC (or BERSERK with CHECKFORBERSERK) → yellow idx 5; dialog target or
// remainingTalkSoundTime → white idx 3 (+ 2Hz oscillation when talking); else EA switch:
// PC/FAMILIAR/ALLY/CONTROLLED/CHARMED/EVILBUTGREEN/GOODCUTOFF → green 0, EVILCUTOFF → yellow 5,
// ENEMY/GOODBUTRED/CHARMEDPC → red 1, default → cyan 2. csize = Clamp(circleSize, 1,
// MAX_CIRCLE_SIZE) − 1; selectedIdx = normalIdx == 0 ? 3 : normalIdx; SetCircle(rawSize,
// oscillationFactor, color, GroundCircles[csize][normalIdx], [csize][selectedIdx]).
// SetColor: index > 6 → return; paletteLocked → return; shift 15 → gradient replicated into
// all 4 bytes of all 7 colors; else shift ≤ 3 → single byte replaced, others kept; shift > 3
// → return.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { getDictionary, setPaletteRows } from "../src/core/Interface.js";
import { Actor, IE } from "../src/index.js";

const EA = {
	PC: 2,
	FAMILIAR: 3,
	ALLY: 4,
	CONTROLLED: 5,
	CHARMED: 6,
	GOODBUTRED: 28,
	GOODCUTOFF: 30,
	EVILCUTOFF: 200,
	EVILBUTGREEN: 201,
	CHARMEDPC: 254,
	ENEMY: 255,
};

function mkActor({
	anims = { getCircleSize: () => 2 },
	gc = { inDialog: () => false },
	ea = 30,
} = {}) {
	const circles = [];
	const a = new Actor({
		ea: EA,
		gameControl: gc,
		colorMagenta: "MAGENTA",
		colorYellow: "YELLOW",
		colorWhite: "WHITE",
		colorGreen: "GREEN",
		colorRed: "RED",
		colorCyan: "CYAN",
	});
	a.getAnims = () => anims;
	a.setCircle = (...args) => circles.push(args);
	a.UnselectableTimer = 0;
	a.Timers = { remainingTalkSoundTime: 0 };
	a.Modified[IE.IE_STATE_ID] = 0;
	a.Modified[IE.IE_CHECKFORBERSERK] = 0;
	a.Modified[IE.IE_EA] = ea;
	return { a, circles };
}

test("r1574: SetCircleSize — state priority: unselectable > panic/berserk > dialog/talk > EA (:474–509)", () => {
	const { a, circles } = mkActor();
	a.UnselectableTimer = 5;
	a.Modified[IE.IE_STATE_ID] = IE.STATE_PANIC;
	a.setCircleSize();
	assert.deepEqual(
		circles[0].slice(0, 4),
		[2, 1.0, "MAGENTA", null],
		"UnselectableTimer wins (:474–476)",
	);

	const p = mkActor();
	p.a.UnselectableTimer = 0;
	p.a.Modified[IE.IE_STATE_ID] = IE.STATE_PANIC;
	p.a.setCircleSize();
	assert.equal(p.circles[0][2], "YELLOW", "STATE_PANIC → yellow idx 5 (:477–479)");

	const b = mkActor(); // berserk without checkforberserk falls through to EA
	b.a.Modified[IE.IE_STATE_ID] = IE.STATE_BERSERK;
	b.a.setCircleSize();
	assert.equal(b.circles[0][2], "GREEN", "BERSERK && !CHECKFORBERSERK → EA color (:478)");

	const b2 = mkActor();
	b2.a.Modified[IE.IE_STATE_ID] = IE.STATE_BERSERK;
	b2.a.Modified[IE.IE_CHECKFORBERSERK] = 1;
	b2.a.setCircleSize();
	assert.equal(b2.circles[0][2], "YELLOW", "BERSERK && CHECKFORBERSERK → yellow (:478)");

	const d = mkActor({ gc: { inDialog: () => true, dialogHandler: { isTarget: () => true } } });
	d.a.setCircleSize();
	assert.equal(d.circles[0][2], "WHITE", "dialog target → white idx 3 (:481–484)");

	const t = mkActor();
	t.a.Timers.remainingTalkSoundTime = 250;
	t.a.setCircleSize();
	assert.equal(t.circles[0][2], "WHITE");
	const osc = t.circles[0][1];
	assert.ok(osc > 1.0 && osc <= 1.2, `talk oscillation 1.1 + sin(…)·0.1, got ${osc} (:487–493)`);
	assert.ok(
		Math.abs(osc - (1.1 + Math.sin((250 * 4 * Math.PI) / 1000) * 0.1)) < 1e-9,
		"exact upstream formula",
	);
});

test("r1574: SetCircleSize — EA color switch (:495–509)", () => {
	for (const [ea, color] of [
		[EA.PC, "GREEN"],
		[EA.FAMILIAR, "GREEN"],
		[EA.ALLY, "GREEN"],
		[EA.CONTROLLED, "GREEN"],
		[EA.CHARMED, "GREEN"],
		[EA.EVILBUTGREEN, "GREEN"],
		[EA.GOODCUTOFF, "GREEN"],
		[EA.EVILCUTOFF, "YELLOW"],
		[EA.ENEMY, "RED"],
		[EA.GOODBUTRED, "RED"],
		[EA.CHARMEDPC, "RED"],
		[128, "CYAN"], // neutral default
	]) {
		const { a, circles } = mkActor({ ea });
		a.setCircleSize();
		assert.equal(circles[0][2], color, `EA ${ea} → ${color}`);
		assert.equal(circles[0][0], 2, "raw circle size passed through");
		assert.equal(circles[0][1], 1.0, "no oscillation when not talking");
	}
});

test("r1574: SetCircleSize — no anims → no-op; circle size clamped for the table index only (:470, :511–512)", () => {
	const { a, circles } = mkActor({ anims: null });
	a.setCircleSize();
	assert.equal(circles.length, 0);

	const small = mkActor({ anims: { getCircleSize: () => 0 } });
	small.a.setCircleSize();
	assert.equal(
		small.circles[0][0],
		0,
		"raw size 0 passed to SetCircle (table index clamps to 0 internally)",
	);
});

test("r1574: SetColor — gradient byte packing (:8085–8117)", () => {
	const a = new Actor({});
	for (let i = 0; i < 7; i++) a.Modified[IE.IE_COLORS + i] = 0;
	a.getAnims = () => null;

	// shift 15 → gradient in all 4 bytes of all 7 colors
	a.setColor((15 << 4) | 3, 0xab);
	const expected = 0xab | (0xab << 8) | (0xab << 16) | (0xab << 24);
	for (let i = 0; i < 7; i++)
		assert.equal(a.Modified[IE.IE_COLORS + i] >>> 0, expected >>> 0, `color ${i}`);

	// single byte: idx = shift*16 + index; other bytes preserved
	const b = new Actor({});
	for (let i = 0; i < 7; i++) b.Modified[IE.IE_COLORS + i] = 0x11223344;
	b.getAnims = () => null;
	b.setColor((1 << 4) | 2, 0xff); // shift 1 → byte 1, index 2
	assert.equal(
		b.Modified[IE.IE_COLORS + 2] >>> 0,
		0x1122ff44 >>> 0,
		"byte 1 replaced, bytes 0/2/3 kept",
	);
	assert.equal(b.Modified[IE.IE_COLORS + 1] >>> 0, 0x11223344 >>> 0, "other colors untouched");

	// invalid: index > 6, shift > 3 (non-15) → no-op
	const c = new Actor({});
	for (let i = 0; i < 7; i++) c.Modified[IE.IE_COLORS + i] = 0x55;
	c.getAnims = () => null;
	c.setColor(7, 0xff); // index 7 → would write slot 7 without the guard
	c.setColor((4 << 4) | 0, 0xff); // shift 4 → return
	for (let i = 0; i < 7; i++)
		assert.equal(c.Modified[IE.IE_COLORS + i], 0x55, `color ${i} untouched`);
	assert.equal(c.Modified[IE.IE_COLORS + 7], 0, "index 7 never written (:8091–8093)");

	// palette locked → no-op
	const d = new Actor({});
	for (let i = 0; i < 7; i++) d.Modified[IE.IE_COLORS + i] = 0x66;
	d.getAnims = () => ({ paletteLocked: true });
	d.setColor((15 << 4) | 0, 0x99);
	assert.equal(d.Modified[IE.IE_COLORS + 0], 0x66, "lockPalette → return (:8097–8099)");
});

test("DEADOPT-1: Colored Markers gives a party member the color of the clothes, at full strength", (t) => {
	const cloth = [new Color(4, 6, 20, 255), new Color(20, 40, 100, 255)];
	setPaletteRows(16, [{ colors: [] }, { colors: cloth }]);
	getDictionary().set("Colored Markers", 1);
	t.after(() => {
		getDictionary().delete("Colored Markers");
		setPaletteRows(16, []);
	});
	const { a, circles } = mkActor({ ea: EA.PC });
	a.Modified[IE.IE_MAJOR_COLOR] = 0x01010101;
	a.setCircleSize();
	assert.equal(circles.at(-1)[2], "GREEN", "not in the party");
	assert.equal(a.dimUnselected, false);
	a.InParty = 1;
	a.setCircleSize();
	const { r, g, b } = circles.at(-1)[2];
	assert.deepEqual([r, g, b], [47, 94, 235]);
	assert.equal(a.dimUnselected, true, "whoever is not selected is still dimmer");
	getDictionary().set("Colored Markers", 0);
	a.setCircleSize();
	assert.equal(circles.at(-1)[2], "GREEN");
});
