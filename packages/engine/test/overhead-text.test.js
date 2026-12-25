// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for OverHeadText (core/Scriptable/OverHeadText.cpp): the floating-text
// queue, SetText/Display lifecycle, PST append spacing, height offset, and the
// engine-side Draw (OverHeadText.cpp:104–197): timing, fade, anchor law, the EE
// contrast background, and expiry cleanup — painted through the video/font seams.

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	Color,
	ColorBlack,
	GFFlags,
	GUIColors,
	OverHeadMsg,
	OverHeadText,
	Point,
	Region,
	Scriptable,
	ScriptableType,
	Size,
} from "../src/index.js";

const { ST_ACTOR, ST_AREA, ST_TRIGGER } = ScriptableType;
const WHITE = new Color(255, 255, 255, 255);

// A controllable clock (ticks2Ms identity) plus raster seams.
function svc({ gameTime = 0, features = [], viewport = new Region(0, 0, 0, 0) } = {}) {
	const prints = [];
	const rects = [];
	const font = {
		print: (rgn, text, align, colors) => prints.push({ rgn, text, align, colors }),
		stringSize: (text) => new Size(text.length * 4, 12), // deterministic layout
	};
	return {
		game: { gameTime },
		time: { ticksPerSec: 15, defaultTicksPerSec: 15, ticks2Ms: (t) => t },
		hasFeature: (f) => features.includes(f),
		video: {
			init: () => 0,
			drawRect: (rgn, color, fill, flags) => rects.push({ rgn, color, fill, flags }),
		},
		getTextFont: () => font,
		displaymsg: {
			getColor: (idx) =>
				idx === GUIColors.FLOAT_TXT_ACTOR
					? WHITE
					: idx === GUIColors.FLOAT_TXT_INFO
						? new Color(0, 200, 0, 255)
						: new Color(200, 0, 0, 255),
		},
		getGameControl: () => ({ viewport }),
		prints,
		rects,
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

test("OverHeadMsg.draw: future keeps silently, live paints, expired removes (:154–161)", () => {
	const s = svc({ gameTime: 50 });
	const m = new OverHeadMsg();
	m.text = "hi";
	m.timeStartDisplaying = 100;
	assert.equal(m.draw(100, new Point(5, 6), ST_ACTOR, s), true, "too early -> keep, silent");
	assert.equal(s.prints.length, 0, "nothing printed before the start time");
	s.game.gameTime = 1000;
	assert.equal(m.draw(100, new Point(5, 6), ST_ACTOR, s), true, "within 6000ms -> keep");
	assert.equal(s.prints.length, 1);
	s.game.gameTime = 6100;
	assert.equal(m.draw(100, new Point(5, 6), ST_ACTOR, s), false, "past 6000ms -> expired");
	assert.equal(m.timeStartDisplaying, 0, "expiry zeroes the start");
	assert.equal(s.prints.length, 1, "expired message not printed");
});

test("Draw anchors the text box: owner − (100, height) − viewport origin (:169–172)", () => {
	const s = svc({ gameTime: 10 });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.setText("live"); // timeStartDisplaying=10
	oh.draw();
	assert.equal(s.prints.length, 1);
	// Pos (5,6), height circleSize*50=50, vp origin (0,0) → box starts (-95,-44), 200×400
	assert.equal(s.prints[0].rgn.x, -95);
	assert.equal(s.prints[0].rgn.y, -44);
	assert.equal(s.prints[0].rgn.w, 200);
	assert.equal(s.prints[0].rgn.h, 400);
	assert.equal(s.prints[0].text, "live");
	// the actor default colour comes from displaymsg FLOAT_TXT_ACTOR (:142–151)
	assert.equal(s.prints[0].colors.fg.r, 255);
	// a viewport offset shifts the box (:170–172)
	const s2 = svc({ gameTime: 10, viewport: new Region(200, 300, 640, 480) });
	const oh2 = new OverHeadText(owner(ST_ACTOR, 1), s2);
	oh2.setText("live");
	oh2.draw();
	assert.equal(s2.prints[0].rgn.x, -95 - 200);
	assert.equal(s2.prints[0].rgn.y, -44 - 300);
});

test("EE rules draw the translucent contrast background (:179–193)", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.HAS_EE_EFFECTS] });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.setText("abcd"); // stringSize stub: 16×12
	oh.draw();
	assert.equal(s.rects.length, 1, "background layer under the text");
	const bg = s.rects[0];
	assert.equal(bg.color.a, 0x9f, "TranslucentBlack (:191)");
	assert.equal(bg.fill, true); // :192 filled, blended
	assert.equal(bg.rgn.w, 16 + 6, "expanded 3px per side (:188)");
	assert.equal(bg.rgn.h, 12 + 6);
	// recentered after shrinking (:190): expandAllSides shifts x left, then recenter
	assert.equal(bg.rgn.x, -95 - 3 + Math.trunc((200 - bg.rgn.w) / 2) + 3);
	assert.equal(s.prints.length, 1);
});

test("OVERHEAD-1: a text goes up until it covers no other, and stays when that is too far", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.HAS_EE_EFFECTS] });
	const taken = [];
	const place = (text, x, y) => {
		const o = owner(ST_ACTOR, 2);
		o.Pos = new Point(x, y);
		const oh = new OverHeadText(o, s);
		oh.setText(text);
		oh.draw(taken);
		return [s.rects.at(-1).rgn, s.prints.at(-1).rgn];
	};
	const [first, print] = place("Harrold", 500, 400);
	const pad = print.y - first.y;
	const [second, words] = place("Mrs. Harrold", 520, 395);
	assert.equal(second.y + second.h, first.y, "just above the other");
	assert.equal(words.y - second.y, pad, "the words go with their background");
	const [third] = place("Moose", 510, 398);
	assert.equal(third.y + third.h, second.y, "above both");
	const [apart] = place("Pip", 700, 400);
	assert.equal(apart.y, first.y, "nobody is there");
	const [fourth] = place("Aelis", 505, 400);
	assert.equal(fourth.y, first.y - 3 * first.h, "the last place that still belongs to its owner");
	const [fifth] = place("Selune", 505, 400);
	assert.equal(fifth.y, first.y, "no place nearby");
	const classic = svc({ gameTime: 10 });
	const plain = new OverHeadText(owner(ST_ACTOR), classic);
	plain.setText("a");
	plain.draw(taken);
	assert.equal(classic.prints[0].rgn.y, 6, "without a background it stays as upstream");
});

test("rapid fade-out dims the text alpha (:162–167)", () => {
	const s = svc({ gameTime: 5990 });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.setText("fading"); // starts at 5990; 5990ms elapsed → 10ms left
	s.game.gameTime = 11980;
	oh.draw();
	assert.equal(s.prints[0].colors.fg.a, 255 - Math.trunc((6000 - 5990) / 10)); // 254 (:162–166)
});

test("PST scroll moves the box up 2px per tick (:173–176)", () => {
	const s = svc({ gameTime: 10, features: [GFFlags.ONSCREEN_TEXT] });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.setText("scroll");
	oh.draw();
	const firstY = s.prints[0].rgn.y;
	oh.draw();
	assert.equal(s.prints[1].rgn.y, firstY - 2, "scrollOffset.y -= 2 (:176)");
});

test("Draw drops expired messages but keeps the reserved slot 0 (:117–126)", () => {
	const s = svc({ gameTime: 10 });
	const oh = new OverHeadText(owner(ST_ACTOR, 1), s);
	oh.setText("live");
	oh.draw();
	assert.equal(oh.isDisplaying(), true);
	s.game.gameTime = 7000;
	oh.draw();
	assert.equal(s.prints.length, 1, "expired message not printed again");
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

test("trigger owners use FLOAT_TXT_INFO (:146–147)", () => {
	const s = svc({ gameTime: 10 });
	const oh = new OverHeadText(owner(ST_TRIGGER), s);
	oh.setText("info");
	oh.draw();
	assert.equal(s.prints[0].colors.fg.g, 200);
});

test("Scriptable owns an overHead queue", () => {
	const a = new Actor({});
	assert.ok(a.overHead instanceof OverHeadText);
	assert.equal(a.overHead.messages.length, 1);
	a.overHead.setText("floating");
	assert.equal(a.overHead.getText(), "floating");
});
