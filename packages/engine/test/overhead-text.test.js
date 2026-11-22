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
	assert.equal(oh.empty(), true);
	assert.equal(oh.isDisplaying(), false);
	oh.setText("hello");
	assert.equal(oh.getText(), "hello");
	assert.equal(oh.empty(), false);
	assert.equal(oh.isDisplaying(), true);
	assert.equal(oh.messages[0].timeStartDisplaying, 100);
	assert.ok(oh.messages[0].pos.isInvalid(), "pos invalidated until FixPos");
});

test("SetText('') hides + invalidates pos (upstream keeps the text)", () => {
	const oh = new OverHeadText(owner(ST_ACTOR), svc({ gameTime: 5 }));
	oh.setText("hello");
	oh.setText("");
	// upstream SetText("") only invalidates pos + Display(false); it does not clear text
	assert.equal(oh.isDisplaying(), false);
	assert.ok(oh.messages[0].pos.isInvalid());
});

test("Display lifecycle: show, hide single, hide when not displaying", () => {
	const s = svc({ gameTime: 50 });
	const oh = new OverHeadText(owner(ST_ACTOR), s);
	assert.equal(oh.display(false), false, "nothing displaying -> false");
	assert.equal(oh.display(true), true);
	assert.equal(oh.isDisplaying(), true);
	assert.equal(oh.messages[0].timeStartDisplaying, 50);
	assert.equal(oh.display(false), true);
	assert.equal(oh.isDisplaying(), false);
	assert.equal(oh.messages[0].timeStartDisplaying, 0);
});

test("PST ONSCREEN_TEXT append: every SetText adds a slot (slot 0 reserved)", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.ONSCREEN_TEXT] });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.setText("first"); // slot 1 (slot 0 stays reserved/empty)
	assert.equal(oh.messages.length, 2);
	oh.setText("second"); // slot 2
	assert.equal(oh.messages.length, 3);
	assert.equal(oh.messages[2].text, "second");
	assert.deepEqual([oh.messages[2].scrollOffset.x, oh.messages[2].scrollOffset.y], [0, 100]);
	assert.equal(oh.messages[0].text, "", "reserved slot 0 untouched");
	// non-append writes slot 0
	oh.setText("replace", true, false);
	assert.equal(oh.messages.length, 3);
	assert.equal(oh.messages[0].text, "replace");
});

test("PST append spacing bumps the start time to avoid overlap", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.ONSCREEN_TEXT] });
	const oh = new OverHeadText(owner(ST_AREA), s);
	oh.setText("a"); // slot 1, t=10
	oh.setText("b"); // slot 2; spacing uses slot 1 ("a", 0 newlines -> minGap 150)
	assert.equal(oh.messages[2].timeStartDisplaying, 10 + 150);
	oh.setText("c"); // slot 3; spacing uses slot 2 ("b", t=160) -> bumped to 160+150
	assert.equal(oh.messages[3].timeStartDisplaying, 160 + 150);
	// a multi-line previous message widens the gap: (150 + 30*1) = 180
	const oh2 = new OverHeadText(
		owner(ST_AREA),
		svc({ gameTime: 0, features: [GFFlags.ONSCREEN_TEXT] }),
	);
	oh2.setText("x\ny"); // slot 1, 1 newline
	oh2.setText("z"); // slot 2; minGap = 180
	assert.equal(oh2.messages[2].timeStartDisplaying, 180);
});

test("non-PST SetText does not append (single slot)", () => {
	const oh = new OverHeadText(owner(ST_ACTOR), svc({ gameTime: 1 })); // no ONSCREEN_TEXT
	oh.setText("a");
	oh.setText("b");
	assert.equal(oh.messages.length, 1);
	assert.equal(oh.getText(), "b");
});

test("FixPos and GetHeightOffset", () => {
	const oh = new OverHeadText(owner(ST_ACTOR, 3), svc());
	oh.setText("x");
	oh.fixPos(new Point(7, 8));
	assert.deepEqual([oh.messages[0].pos.x, oh.messages[0].pos.y], [7, 8]);
	assert.equal(oh.getHeightOffset(), 150, "actor circleSize 3 * 50");
	const area = new OverHeadText(owner(ST_AREA), svc());
	assert.equal(area.getHeightOffset(), 100, "non-actor default");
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
	oh.setText("live"); // timeStartDisplaying=10
	let anchor;
	oh.draw((_msg, _height, _position, _type, point) => {
		anchor = point;
		return true;
	});
	assert.deepEqual(anchor, new Point(5, -44), "layout uses the engine circle-height offset");
	oh.draw();
	assert.deepEqual(s._rendered, [["live", 50, ST_ACTOR]]);
	assert.equal(oh.isDisplaying(), true);
	// advance past the delay -> message expires, slot 0 kept but queue not showing
	s.game.gameTime = 7000;
	s._rendered.length = 0;
	oh.draw();
	assert.equal(s._rendered.length, 0, "expired message not rendered");
	assert.equal(oh.isDisplaying(), false);
	assert.equal(oh.messages.length, 1, "reserved slot 0 kept");
	assert.equal(oh.messages[0].timeStartDisplaying, 0);
});

test("Draw with a multi-message PST queue erases expired non-reserved slots", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.ONSCREEN_TEXT] });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.setText("a"); // slot 1 t=10
	oh.setText("b"); // slot 2 t=10 (spacing bumps it, still << 7000)
	assert.equal(oh.messages.length, 3, "slot 0 reserved + 2 appended");
	// expire both (delay 6000); slots 1/2 erased, slot 0 kept
	s.game.gameTime = 7000;
	oh.draw();
	assert.equal(oh.messages.length, 1, "expired slots removed");
	assert.equal(oh.isDisplaying(), false);
});

test("Scriptable owns an overHead queue", () => {
	const a = new Actor({});
	assert.ok(a.overHead instanceof OverHeadText);
	assert.equal(a.overHead.messages.length, 1);
	a.overHead.setText("floating");
	assert.equal(a.overHead.getText(), "floating");
});
