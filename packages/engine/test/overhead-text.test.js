// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for OverHeadText (core/Scriptable/OverHeadText.cpp): the floating-text
// queue, SetText/Display lifecycle, PST append spacing, height offset, and the
// Draw timing/expiry cleanup. Rendering is a host seam (rule 5).

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	GFFlags,
	OverHeadMsg,
	OverHeadText,
	Point,
	Scriptable,
	ScriptableType,
} from "../src/index.js";

const { ST_ACTOR, ST_AREA } = ScriptableType;

// A controllable clock: ticks2Ms is identity so timeMs == gameTime.
function svc({ gameTime = 0, features = [], render } = {}) {
	const rendered = [];
	return {
		game: { gameTime },
		time: { ticksPerSec: 15, defaultTicksPerSec: 15, ticks2Ms: (t) => t },
		hasFeature: (f) => features.includes(f),
		renderMessage: (msg, h, _pos, type) => {
			rendered.push([msg.text, h, type]);
			return render ? render(msg) : true;
		},
		_rendered: rendered,
	};
}
const owner = (type, circleSize = 0) => {
	const o = new Scriptable(type);
	o.circleSize = circleSize;
	o.Pos = new Point(5, 6);
	return o;
};

test("SetText/GetText/Empty/IsDisplaying basics", () => {
	const s = svc({ gameTime: 100 });
	const oh = new OverHeadText(owner(ST_ACTOR, 2), s);
	assert.equal(oh.Empty(), true);
	assert.equal(oh.IsDisplaying(), false);
	oh.SetText("hello");
	assert.equal(oh.GetText(), "hello");
	assert.equal(oh.Empty(), false);
	assert.equal(oh.IsDisplaying(), true);
	assert.equal(oh.messages[0].timeStartDisplaying, 100);
	assert.ok(oh.messages[0].pos.isInvalid(), "pos invalidated until FixPos");
});

test("SetText('') hides + invalidates pos (upstream keeps the text)", () => {
	const oh = new OverHeadText(owner(ST_ACTOR), svc({ gameTime: 5 }));
	oh.SetText("hello");
	oh.SetText("");
	// upstream SetText("") only invalidates pos + Display(false); it does not clear text
	assert.equal(oh.IsDisplaying(), false);
	assert.ok(oh.messages[0].pos.isInvalid());
});

test("Display lifecycle: show, hide single, hide when not displaying", () => {
	const s = svc({ gameTime: 50 });
	const oh = new OverHeadText(owner(ST_ACTOR), s);
	assert.equal(oh.Display(false), false, "nothing displaying -> false");
	assert.equal(oh.Display(true), true);
	assert.equal(oh.IsDisplaying(), true);
	assert.equal(oh.messages[0].timeStartDisplaying, 50);
	assert.equal(oh.Display(false), true);
	assert.equal(oh.IsDisplaying(), false);
	assert.equal(oh.messages[0].timeStartDisplaying, 0);
});

test("PST ONSCREEN_TEXT append: every SetText adds a slot (slot 0 reserved)", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.ONSCREEN_TEXT] });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.SetText("first"); // slot 1 (slot 0 stays reserved/empty)
	assert.equal(oh.messages.length, 2);
	oh.SetText("second"); // slot 2
	assert.equal(oh.messages.length, 3);
	assert.equal(oh.messages[2].text, "second");
	assert.deepEqual([oh.messages[2].scrollOffset.x, oh.messages[2].scrollOffset.y], [0, 100]);
	assert.equal(oh.messages[0].text, "", "reserved slot 0 untouched");
	// non-append writes slot 0
	oh.SetText("replace", true, false);
	assert.equal(oh.messages.length, 3);
	assert.equal(oh.messages[0].text, "replace");
});

test("PST append spacing bumps the start time to avoid overlap", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.ONSCREEN_TEXT] });
	const oh = new OverHeadText(owner(ST_AREA), s);
	oh.SetText("a"); // slot 1, t=10
	oh.SetText("b"); // slot 2; spacing uses slot 1 ("a", 0 newlines -> minGap 150)
	assert.equal(oh.messages[2].timeStartDisplaying, 10 + 150);
	oh.SetText("c"); // slot 3; spacing uses slot 2 ("b", t=160) -> bumped to 160+150
	assert.equal(oh.messages[3].timeStartDisplaying, 160 + 150);
	// a multi-line previous message widens the gap: (150 + 30*1) = 180
	const oh2 = new OverHeadText(
		owner(ST_AREA),
		svc({ gameTime: 0, features: [GFFlags.ONSCREEN_TEXT] }),
	);
	oh2.SetText("x\ny"); // slot 1, 1 newline
	oh2.SetText("z"); // slot 2; minGap = 180
	assert.equal(oh2.messages[2].timeStartDisplaying, 180);
});

test("non-PST SetText does not append (single slot)", () => {
	const oh = new OverHeadText(owner(ST_ACTOR), svc({ gameTime: 1 })); // no ONSCREEN_TEXT
	oh.SetText("a");
	oh.SetText("b");
	assert.equal(oh.messages.length, 1);
	assert.equal(oh.GetText(), "b");
});

test("FixPos and GetHeightOffset", () => {
	const oh = new OverHeadText(owner(ST_ACTOR, 3), svc());
	oh.SetText("x");
	oh.FixPos(new Point(7, 8));
	assert.deepEqual([oh.messages[0].pos.x, oh.messages[0].pos.y], [7, 8]);
	assert.equal(oh.GetHeightOffset(), 150, "actor circleSize 3 * 50");
	const area = new OverHeadText(owner(ST_AREA), svc());
	assert.equal(area.GetHeightOffset(), 100, "non-actor default");
});

test("OverHeadMsg.drawTiming: future, live, expired", () => {
	const time = { ticksPerSec: 15, defaultTicksPerSec: 15 };
	const noFeature = () => false;
	const m = new OverHeadMsg();
	m.timeStartDisplaying = 100;
	assert.equal(m.drawTiming(50, noFeature, time), true, "too early -> keep");
	assert.equal(m.drawTiming(1000, noFeature, time), true, "within 6000ms -> keep");
	assert.equal(m.drawTiming(6100, noFeature, time), false, "past 6000ms -> expired");
	assert.equal(m.timeStartDisplaying, 0, "expiry zeroes the start");
});

test("Draw renders live messages and drops expired ones (keeping slot 0)", () => {
	const s = svc({ gameTime: 10 });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.SetText("live"); // timeStartDisplaying=10
	oh.Draw();
	assert.deepEqual(s._rendered, [["live", 50, ST_ACTOR]]);
	assert.equal(oh.IsDisplaying(), true);
	// advance past the delay -> message expires, slot 0 kept but queue not showing
	s.game.gameTime = 7000;
	s._rendered.length = 0;
	oh.Draw();
	assert.equal(s._rendered.length, 0, "expired message not rendered");
	assert.equal(oh.IsDisplaying(), false);
	assert.equal(oh.messages.length, 1, "reserved slot 0 kept");
	assert.equal(oh.messages[0].timeStartDisplaying, 0);
});

test("Draw with a multi-message PST queue erases expired non-reserved slots", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.ONSCREEN_TEXT] });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.SetText("a"); // slot 1 t=10
	oh.SetText("b"); // slot 2 t=10 (spacing bumps it, still << 7000)
	assert.equal(oh.messages.length, 3, "slot 0 reserved + 2 appended");
	// expire both (delay 6000); slots 1/2 erased, slot 0 kept
	s.game.gameTime = 7000;
	oh.Draw();
	assert.equal(oh.messages.length, 1, "expired slots removed");
	assert.equal(oh.IsDisplaying(), false);
});

test("Scriptable owns an overHead queue", () => {
	const a = new Actor({});
	assert.ok(a.overHead instanceof OverHeadText);
	assert.equal(a.overHead.messages.length, 1);
	a.overHead.SetText("floating");
	assert.equal(a.overHead.GetText(), "floating");
});
