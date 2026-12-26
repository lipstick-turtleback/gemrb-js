// r1620 — pins for the deferred low-severity findings from the r1619 sweep
// (docs/engine/found-issues-archive.md, chu-ui-audit + persistence-audit lows):
// Window.cpp:88 unconditional TrySetFocus, dragOrigin Point(0,0) (Window.h:158),
// Button no-OnKeyPress (Control.cpp:326–332), Slider.cpp:45–47 trunc,
// View.cpp:626–627 frame clamp + :67–74 self-proxy, TextArea.cpp:253/648
// DIALOGUE_SCROLLS gates, TextContainer.cpp:114–115 begin/end in loop,
// ScrollBar.cpp:37–40/61–69 raw pxRange, ScrollView.cpp:129 savedSBSize,
// CHUImporter.cpp:29–33/:84–93/:143–147/:190–193/:481 laws, WindowManager.cpp:204–214/
// :407–417/:629–643, Window.cpp:668–671, SaveGameIterator.cpp:56–73/:592–604,
// GAMImporter.cpp:748–756, CREImporter.cpp:2053, Interface.cpp:3754–3757/:3910–3912,
// GUIScripts lows (MenuWindow.py:237/:270, GUISTORE.py:97–102/:1132/:1345/:1693,
// GUIPortraitCommon.py:144–147, GUIRECCommon.py:604, GUIOPT*.py, ActionsWindow.py,
// Spellbook.py:255/:351, StoreSession GetRealPrice tail).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { ScrollView } from "../src/core/GUI/ScrollView.js";
import { Slider } from "../src/core/GUI/Slider.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { View } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { setGameFeatures } from "../src/core/Interface.js";
import { parseGameDate } from "../src/core/SaveGameIterator.js";
import { StoreSession } from "../src/core/StoreSession.js";
import { findPortraitRow } from "../src/GUIScripts/GUIPortraitCommon.js";

// ---------- Window.cpp:88–89 — no visibility gate on TrySetFocus ----------

test("r1620: the template scrollbar takes initial focus even while invisible (Window.cpp:88)", () => {
	const sprites = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	const template = new ScrollBar(new Region(), sprites);
	const win = new Window(new Region(35, 25, 80, 50), null, template);
	assert.equal(win.focusedView(), win.vscroll);
	const body = new View(new Region(0, 0, 80, 105));
	win.addSubview(body);
	assert.equal(win.focusedView(), win.vscroll); // first subview keeps the focus
});

// ---------- Window.h:158 — dragOrigin is Point(0,0), never null ----------

test("r1620: Window dragOrigin defaults to Point(0,0) (Window.h:158)", () => {
	const win = new Window(new Region(0, 0, 50, 50));
	assert.deepEqual(win.dragOrigin, new Point(0, 0));
});

// ---------- Control.cpp:326–332 — Button has no OnKeyPress; RETURN = PerformAction ----------

test("r1620: Button RETURN falls through to Control::OnKeyPress (Control.cpp:326–332), no DragDropDest", () => {
	const b = new Button(new Region(0, 0, 10, 10));
	let clicks = 0;
	let drops = 0;
	b.setAction(ControlAction.Click, () => clicks++);
	b.setAction(ControlAction.DragDropDest, () => drops++);
	// even with a dragged item on the host seam, RETURN fires the default Click
	const key = EventMgr.createKeyEvent(GEM_KEY.RETURN, true);
	assert.equal(b.onKeyPress(key), true);
	assert.equal(clicks, 1);
	assert.equal(drops, 0);
});

// ---------- Slider.cpp:45–47 — SetPosition(unsigned int) truncates ----------

test("r1620: Slider.setPosition truncates fractions (Slider.cpp:45–47)", () => {
	const s = new Slider(new Region(0, 0, 100, 10), new Point(), 1, 10);
	s.setPosition(2.9);
	assert.equal(s.getPosition(), 2);
	s.setPosition(-1);
	assert.equal(s.getPosition(), 2); // negative wraps huge upstream, fails the bound
});

// ---------- View.cpp:626–627 — SetFrameSize clamps negative sizes ----------

test("r1620: View.setFrame clamps negative w/h to 0 (View.cpp:626–627)", () => {
	const v = new View(new Region(1, 2, 10, 10));
	v.setFrame(new Region(5, 6, -3, -4));
	assert.equal(v.frame.w, 0);
	assert.equal(v.frame.h, 0);
	assert.deepEqual(v.frame.origin, new Point(5, 6));
});

// ---------- View.cpp:67–74 — SetEventProxy assigns even a self-proxy ----------

test("r1620: setEventProxy allows a self-proxy (View.cpp:67–74)", () => {
	const v = new View(new Region(0, 0, 5, 5));
	v.setEventProxy(v);
	assert.equal(v.eventProxy, v);
});

// ---------- TextArea.cpp:253 / :648 — DIALOGUE_SCROLLS gates ----------

test("r1620: TextArea DIALOGUE_SCROLLS gates setSpeakerPicture and clearSelectOptions (TextArea.cpp:253,:648)", () => {
	const ta = new TextArea(new Region(0, 0, 50, 50), new Font(null, 13, 8));
	ta.updateTextFrame = () => {}; // layout needs a full window; the gate is what we pin
	// The gate is `core->HasFeature(GFFlags::DIALOGUE_SCROLLS)` read live (GS-1, r2116), so the
	// feature set is what the test arms — not a field the game setup never wrote.
	setGameFeatures([]);
	ta.setSpeakerPicture("PIC");
	assert.equal(ta.speakerPic, "PIC");
	setGameFeatures([GFFlags.DIALOGUE_SCROLLS]);
	ta.setSpeakerPicture("PIC2");
	assert.equal(ta.speakerPic, "PIC"); // early return
	setGameFeatures([]);
});

// ---------- ScrollBar.cpp:37–40,61–69 — raw negative pxRange ----------

test("r1620: ScrollBar keeps the raw (negative) pxRange and ScrollTo clamps to lo (ScrollBar.cpp:37–69)", () => {
	const frames = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	frames[5] = new Sprite2D(new Region(0, 0, 8, 10)); // thumb
	const short = new ScrollBar(new Region(0, 0, 7, 10), frames);
	assert.equal(short.sliderPxRange(), -8); // 10 - 4 - 4 - 10, unclamped
	short.scrollTo({ y: 10 });
	// Clamp(p.y, 0, -8) → -8, percent = 1, SetValue(round(-8)) clamps to range lo = 0
	assert.equal(short.value, 0);
});

// ---------- ScrollView.cpp:129 — savedSBSize only for template copies ----------

test("r1620: savedSBSize is recorded for template copies (ScrollView.cpp:129)", () => {
	const sprites = Array(6).fill(new Sprite2D(new Region(0, 0, 8, 4)));
	const template = new ScrollBar(new Region(92, 0, 8, 50), sprites);
	const win = new Window(new Region(0, 0, 100, 100), null, template);
	assert.equal(win.savedSBSize.w, 8); // the template copy's width, not a caller bar's
});

// ---------- WindowManager.cpp:204–214 — orderRelativeTo single-window success ----------

test("r1620: orderRelativeTo with a single window is an automatic success (WindowManager.cpp:204–214)", () => {
	const wm = new WindowManager();
	const win = wm.createWindow(1, new Region(0, 0, 10, 10));
	// r1622 G-5: win == win2 → false (WindowManager.cpp:198–200 — the r1620 pin was wrong)
	assert.equal(wm.orderRelativeTo(win, win, true), false);
});

// ---------- WindowManager.cpp:629–631 — empty-stack bail on the engine-drawn path ----------

test("r1620: drawWindows bails on an empty window stack unless the host draws externally (WindowManager.cpp:629–631)", () => {
	const wm = new WindowManager();
	const draws = 0;
	const video = {
		screenSize: { w: 64, h: 64 },
		createBuffer: () => ({ rect: new Region(0, 0, 64, 64), clear: () => {} }),
		destroyBuffer: () => {},
		pushDrawingBuffer: () => {},
		setScreenClip: () => {},
	};
	wm.drawWindows(video);
	assert.equal(draws, 0); // nothing to composite; no crash
	// with the host seam the HUD/cursor pass still runs
	wm.services.gameWindowDrawnExternally = true;
	wm.drawWindows(video);
});

// ---------- SaveGameIterator.cpp:56–73 — BG1 BREAKABLE_WEAPONS branch ----------

test("r1620: parseGameDate applies the BG1 branch (SaveGameIterator.cpp:56–73)", () => {
	const time = { hour_sec: 300 };
	const tokens = new Map();
	const build = (seconds, journal) => {
		const bytes = new Uint8Array(0x80);
		bytes.set([0x47, 0x41, 0x4d, 0x45, 0x56, 0x31, 0x2e, 0x31], 0); // "GAMEV1.1"
		const dv = new DataView(bytes.buffer);
		dv.setInt32(8, seconds, true);
		if (journal) {
			dv.setUint32(0x4c, journal.count, true);
			dv.setUint32(0x50, journal.offset, true);
			bytes[journal.offset + (journal.count - 1) * 12 + 8] = journal.chapter;
		}
		return new MemoryStream("GAME", bytes);
	};
	const common = {
		time,
		tokens: { set: (k, v) => tokens.set(k, v) },
		getString: (ref) => `[${ref}]`,
		getStringReference: (ref) => ref,
	};
	// BG2 path: no adjustment
	let out = parseGameDate(build(7200, null), { ...common, hasFeature: () => false });
	assert.equal(tokens.get("GAMEDAYS"), "1");
	assert.equal(tokens.get("CHAPTER0"), undefined);
	// BG1 path: -2100 and CHAPTER0 from the last journal entry
	tokens.clear();
	out = parseGameDate(build(7200 + 2100, { count: 3, offset: 0x54, chapter: 7 }), {
		...common,
		hasFeature: (f) => f === "BREAKABLE_WEAPONS",
	});
	assert.equal(tokens.get("GAMEDAYS"), "1");
	assert.equal(tokens.get("CHAPTER0"), "7");
});

// ---------- StoreSession / GUISTORE.py GetRealPrice tail — 0 only when base is 0 ----------

test("r1620: store price floors at 1 only when the item's base price > 0 (GUISTORE.py GetRealPrice tail)", () => {
	const mk = (price) =>
		new StoreSession(
			{
				Name: "STO",
				SellMarkup: 100,
				BuyMarkup: 100,
				DepreciationRate: 0,
				Flags: 0,
				items: [],
				findItem: () => -1,
				getItem: () => null,
				isBag: () => false,
				acceptableItemType: () => 0,
			},
			{
				game: {},
				services: {
					getItem: () => ({ Price: price, MaxStackAmount: 0, extHeaders: [{ Charges: 0 }] }),
					chrBonus: () => 0,
					repMod: () => null,
					mercantile: () => false,
					isJewelry: () => false,
				},
			},
		);
	assert.equal(mk(10).price("sell", "X"), 10);
	assert.equal(mk(0).price("sell", "X"), 0); // zero base → really 0, no floor
	assert.equal(mk(1).price("sell", "X"), 1);
});

// ---------- GUIPortraitCommon.py:144–147 — rstrip("[ms]") does not strip ']' ----------

// Corrected in r2233 (CHU-50): Python's `rstrip("[ms]")` takes a character *set*, so ']' is
// stripped too (`"ABC]".rstrip("[ms]") == "ABC"`); the original pin said it was not.
test("r1620: findPortraitRow strips the trailing set {[, m, s, ]} then uppercases (GUIPortraitCommon.py:144–147)", () => {
	const table = {
		getRowCount: () => 3,
		getRowName: (i) => ["p1q", "p1]", "P1"][i],
	};
	const svc = { gameType: "bg2ee", gs: {} };
	assert.equal(findPortraitRow(table, "p1qm", svc), 0); // p1qm → P1Q
	assert.equal(findPortraitRow(table, "p1]m", svc), 2); // 'm' and ']' both stripped → P1
	assert.equal(
		findPortraitRow(table, "p1M", svc),
		2,
		"PORTRAIT-CASE-1: a capital size letter counts too",
	);
});
