// Pins for the bottom HUD window law: GUICommon.GetWindowPack (GUICommon.py:21–71)
// and TextArea::SetColor (TextArea.cpp:407–413), the two MessageWindow.py OnLoad
// color calls (MessageWindow.py:34–35, ColorRed/ColorWhite GUIDefines.py:70,72).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { Button } from "../src/core/GUI/Button.js";
import { COLOR_TYPE, TextArea } from "../src/core/GUI/TextArea.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";
import { getWindowPack } from "../src/GUIScripts/GUICommon.js";
import {
	bindMessageWindow,
	GS,
	legible,
	onLoad,
	openLogOfNewGame,
	styleMessageArea,
} from "../src/GUIScripts/MessageWindow.js";

const hasChu =
	(...names) =>
	(name) =>
		names.includes(name);

test("SetMWSize resizes the authored views without forcing scroll positions", () => {
	const win = new Window(new Region(0, 300, 400, 100));
	const expand = new Button(new Region(350, 0, 20, 20));
	const area = new TextArea(new Region(0, 0, 300, 80));
	const contract = new Button(new Region(350, 40, 20, 20));
	for (const [id, control] of [
		[0, expand],
		[1, area],
		[3, contract],
	]) {
		control.controlId = id;
		win.addSubview(control);
	}
	const game = {
		controlStatus: 0,
		setControlStatus(value) {
			this.controlStatus = value;
		},
	};
	const sprite = { Frame: { w: 400, h: 160 } };
	const aimed = [];
	const binding = bindMessageWindow(win, {
		game,
		aimDialogCamera: () => aimed.push(win.frame.h),
		getWindowPack: () => "GUIW",
		// MessageWindow.py:108,118 — HasResource(bg, RES_MOS) and the size flag of
		// GetSprite, whose dict carries WinSizes[size] (GUIScript.cpp:3534–3542).
		getImage: () => sprite,
		getSprite: () => ({ w: sprite.Frame.w, h: sprite.Frame.h }),
		hasResource: () => true,
	});
	const calls = [];
	for (const [view, method, label] of [
		[expand, "setFrame", "button"],
		[win, "setFrame", "window"],
		[win, "scrollTo", "window scroll"],
		[area, "scrollTo", "area scroll"],
	]) {
		const original = view[method];
		view[method] = function (...args) {
			calls.push(label);
			return original.apply(this, args);
		};
	}
	binding.setMWSize(GS.MEDIUMDIALOG, 0);
	assert.deepEqual(calls, ["button", "window"]);
	assert.equal(win.frame.y + win.frame.h, 400);
	// DLGVIEW-1: the camera aims again once the dialog has made the window tall, and only then
	assert.deepEqual(aimed, []);
	win.setFrameSize({ w: win.frame.w, h: 40 });
	game.controlStatus |= GS.DIALOG;
	assert.equal(binding.refresh(), true);
	assert.deepEqual(aimed, [160]);
	assert.equal(binding.refresh(), false);
	assert.equal(aimed.length, 1);
});

/** EE chain (GUICommon.py:48–71): 20 → 19 → 13 → 10, size-gated. Port deviation (HUDPACK-1):
 * GUIW10 comes first at every size, the rest serve an install without it. */
test("GetWindowPack: EE screen-size ladder", () => {
	const ee = (width, height, ...packs) =>
		getWindowPack({ width, height, isAnyEE: true, hasChu: hasChu(...packs) });
	// h≥1500 + GUIW20 present → GUIW20.
	assert.equal(ee(3840, 2160, "GUIW19", "GUIW20"), "GUIW20");
	// h<1500 keeps even a present GUIW20 unused.
	assert.equal(ee(3840, 1440, "GUIW19", "GUIW20"), "GUIW19");
	// h≥768 && w≥1920 + GUIW19 → GUIW19.
	assert.equal(ee(1920, 1080, "GUIW13", "GUIW19"), "GUIW19");
	// w≥1920 without GUIW19 → the w>1200 gate picks GUIW13.
	assert.equal(ee(1920, 1080, "GUIW13"), "GUIW13");
	// h≥768 && w>1200 → GUIW13; at w≤1200 the same GUIW13 is skipped.
	assert.equal(ee(1366, 768, "GUIW13"), "GUIW13");
	// Port deviation (HUDPACK-1): GUIW10 is the original's look and the only finished pack.
	assert.equal(ee(1366, 768, "GUIW13", "GUIW10"), "GUIW10");
	assert.equal(ee(1920, 1080, "GUIW19", "GUIW13", "GUIW10"), "GUIW10");
	assert.equal(ee(3840, 2160, "GUIW20", "GUIW19", "GUIW13", "GUIW10"), "GUIW10");
	assert.equal(ee(1024, 768, "GUIW13", "GUIW10"), "GUIW10");
	// Below the 13/19 gates (or without the art) EE lands on GUIW10.
	assert.equal(ee(800, 600, "GUIW10"), "GUIW10");
	assert.equal(ee(1024, 767, "GUIW13", "GUIW10"), "GUIW10");
	// Port deviation (owner directive 2026-12-12, rule 25; WP28-2, r2118): upstream's last EE
	// branch names GUIW10 whether the install ships it or not, which sends PST:EE (GUIWORLD +
	// GUIW08 only) to a pack that does not exist and the HUD load fails. The fallback is guarded
	// by the same HasResource probe the branches above use, so an install without GUIW10 gets its
	// family default — GUIWORLD for PST, GUIW for the rest — and every real BG:EE/BG2:EE/IWD:EE
	// install is unchanged.
	assert.equal(ee(800, 600), "GUIW");
	assert.equal(ee(800, 600, "GUIWORLD"), "GUIW");
	assert.equal(
		getWindowPack({
			width: 800,
			height: 600,
			isAnyEE: true,
			isPST: true,
			hasChu: hasChu("GUIWORLD"),
		}),
		"GUIWORLD",
	);
});

/** Non-EE chain (GUICommon.py:53–71): GUIW10 @768 → GUIW08 @600 → default. */
test("GetWindowPack: classic chain + defaults", () => {
	const classic = (width, height, o = {}) =>
		getWindowPack({ width, height, hasChu: hasChu(...(o.packs ?? [])), ...o });
	assert.equal(classic(1024, 768, { packs: ["GUIW10", "GUIW08"] }), "GUIW10");
	assert.equal(classic(1024, 768, { packs: ["GUIW08"] }), "GUIW08");
	assert.equal(classic(800, 600, { packs: ["GUIW08"] }), "GUIW08");
	assert.equal(classic(800, 480), "GUIW"); // fallback to the smallest pack
	// PST defaults to GUIWORLD (GUICommon.py:25–28).
	assert.equal(classic(800, 480, { isPST: true }), "GUIWORLD");
	assert.equal(classic(1024, 768, { isPST: true, packs: ["GUIW10"] }), "GUIW10");
});

/** WideScreenMod branch (GUICommon.py:42–46): the mod only ever ships BG2
 * GUIW10 art; BG1/PST keep their default pack. */
test("GetWindowPack: wide-screen mod", () => {
	const mod = { hasWideScreenMod: true, hasChu: hasChu() };
	assert.equal(getWindowPack({ width: 1024, height: 768, ...mod }), "GUIW10");
	assert.equal(getWindowPack({ width: 1024, height: 768, isBG1: true, ...mod }), "GUIW");
	assert.equal(getWindowPack({ width: 1024, height: 768, isPST: true, ...mod }), "GUIWORLD");
});

test("TextArea ctor colors: normal starts white (TextArea.h:213), options/hover/selected from GUIColors", () => {
	const ta = new TextArea(new Region());
	assert.deepEqual(ta.colors.normal, new Color(0xffffffff)); // { ColorWhite } first slot
	assert.deepEqual(ta.colors.options, new Color(0xd7d7d7ff)); // TA_LB_OPTIONS
	assert.deepEqual(ta.colors.hover, new Color(0xffb400ff)); // TA_LB_HOVER
	assert.deepEqual(ta.colors.selected, new Color(0x376400ff)); // TA_LB_SELECTED
	assert.deepEqual(ta.colors.background, new Color(0)); // TextArea.h:213
});

test("TextArea::SetColor recolors the text container and subsequent markup (TextArea.cpp:399–405)", () => {
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	const ta = new TextArea(new Region(0, 0, 60, 60), font);
	// MessageWindow.py:35 SetColor(ColorRed, TA_COLOR_OPTIONS).
	ta.setColor(new Color(0xff0000ff), COLOR_TYPE.OPTIONS);
	assert.deepEqual(ta.colors.options, new Color(0xff0000ff));
	// SetColor updates the parser attributes (:395) and container palette (:396).
	const green = new Color(0x00ff00ff);
	ta.setColor(green, COLOR_TYPE.NORMAL);
	assert.deepEqual(ta.textContainer.colors.fg, green);
	const blue = new Color(0x0000ffff);
	ta.setColor(blue, COLOR_TYPE.INITIALS);
	ta.appendText("[p]A[cap]A[/cap][/p]");
	assert.deepEqual(
		ta.textContainer.contents.map((span) => span.colors.fg),
		[green, blue],
	);
	// Unrelated slots stay untouched.
	assert.deepEqual(ta.colors.options, new Color(0xff0000ff));
	assert.deepEqual(ta.colors.hover, new Color(0xffb400ff));
});

test("TextArea::SetColor refuses an out-of-range COLOR_TYPE without touching colors", () => {
	const ta = new TextArea(new Region());
	const before = { ...ta.colors };
	ta.setColor(new Color(0x01020304), 42); // the C++ asserts here; we log + refuse
	assert.deepEqual(ta.colors, before);
});

test("CHU-85: OnLoad makes the message window borderless and event-transparent (MessageWindow.py:27)", () => {
	let win = null;
	const svc = {
		getView: () => null,
		getWindowPack: () => "GUIW",
		loadWindow: () => {
			win = new Window(new Region(0, 0, 640, 120));
			// GUIW 12's text area and expand/contract buttons, all OnLoad's bind requires.
			for (const [id, control] of [
				[0, new Button(new Region(350, 0, 20, 20))],
				[1, new TextArea(new Region(0, 0, 300, 80))],
				[3, new Button(new Region(350, 40, 20, 20))],
			]) {
				control.controlId = id;
				win.addSubview(control);
			}
			return win;
		},
		game: { controlStatus: 0, setControlStatus() {} },
	};
	onLoad(svc);
	assert.ok(win, "GUIW 12 was loaded");
	// WF_BORDERLESS is a window flag; the port read the undefined `ViewFlags.Borderless`.
	assert.ok(win.flags & WindowFlags.Borderless, "WF_BORDERLESS");
	assert.ok(win.flags & ViewFlags.IgnoreEvents, "IE_GUI_VIEW_IGNORE_EVENTS");
});

// ---- MWIN-STYLE-1 (owner directive 2026-12-23): the Enhanced Editions' log ------------------

test("legible lifts a dark name colour to a readable one and keeps its hue", () => {
	const lifted = legible(new Color(0x20, 0x50, 0x80, 0xff));
	assert.deepEqual([lifted.r, lifted.g, lifted.b, lifted.a], [43, 106, 170, 255]);
	const bright = new Color(0xff, 0x90, 0x10, 0xff);
	assert.equal(legible(bright), bright, "a readable colour is left alone");
	assert.equal(legible(new Color(0, 0, 0, 0xff)).r, 170, "black has no hue to keep");
});

function styledArea(fonts = { LOGTEXT: { id: "text" }, LOGNAME: { id: "name" } }) {
	const area = {
		style: null,
		fonts: [],
		colors: new Map(),
		margins: { top: 0, right: 20, bottom: 0, left: 3 },
		textContainer: {
			contents: [],
			setFont(font) {
				this.font = font;
			},
		},
		frame: new Region(13, 4, 790, 30),
		setFrame(frame) {
			this.frame = frame;
		},
		setFont(font, which) {
			this.fonts[which] = font;
		},
		setColor(color, attr) {
			this.colors.set(attr, color);
		},
		getMargins() {
			return { ...this.margins };
		},
		setMargins(m) {
			this.margins = m;
		},
	};
	return { area, styled: styleMessageArea(area, { getFont: (ref) => fonts[ref] ?? null }) };
}

test("the styled log prints names in capitals and breaks lines between messages, not after", () => {
	const { area, styled } = styledArea();
	assert.equal(styled, true);
	assert.deepEqual(area.fonts, [{ id: "text" }, { id: "name" }]);
	assert.deepEqual(area.margins, { top: 2, right: 20, bottom: 1, left: 8 });
	styleMessageArea(area, { getFont: () => ({}) }); // a second bind must not move it again
	const { y, h } = area.frame;
	assert.deepEqual([y, h], [9, 25], "the text starts below the frame art");
	const line = "[color=4B4B4BFF]Bard - [/color][p][color=F0F0F0FF]one - two[/color][/p]\n";
	const shown = "[cap][color=AAAAAAFF]Bard: [/color][/cap][p][color=F0F0F0FF]one - two[/color][/p]";
	assert.equal(area.style.markup(line), shown, "the first line starts the pane");
	area.textContainer.contents.push({});
	assert.equal(
		area.style.markup(line),
		shown,
		"a [p] fills its line: no break, no empty row (LOGROWS-1)",
	);
	assert.equal(area.style.markup("Paused"), "Paused");
	assert.equal(area.style.markup(line), `\n${shown}`, "plain text leaves the pen on its line");
	assert.equal(area.style.optionPrefix(3), "3. ");
	assert.equal(area.style.capital, false, "no green first letter (LOGCAP-1)");
	assert.equal(area.textContainer.font.id, "text", "and plain lines are as large as the others");
	assert.equal(area.style.color(new Color(0x4b4b4bff), COLOR_TYPE.SELECTED).r, 170);
});

test("a bare line break waits for the next message, so the closed log shows the last line (MSGLOG-GAP-1)", () => {
	const { area } = styledArea();
	area.textContainer.contents.push({});
	assert.equal(area.style.markup("\n"), "", "the end of a dialogue adds nothing yet");
	assert.equal(area.style.markup("\n"), "", "two in a row stay one empty line");
	assert.equal(area.style.markup("Paused\n"), "\n\nPaused");
	assert.equal(area.style.markup("Unpaused\n"), "\nUnpaused", "the gap is used once");
});

test("a game without the log fonts keeps upstream's look", () => {
	const { area, styled } = styledArea({});
	assert.equal(styled, false);
	assert.equal(area.style, null);
	assert.deepEqual(area.margins, { top: 0, right: 20, bottom: 0, left: 3 });
});

test("a new game opens the log, and a chosen size stays (LOGOPEN-1)", () => {
	const game = {
		controlStatus: GS.PARTYAI ?? 64,
		setControlStatus: (v) => (game.controlStatus |= v),
	};
	const rest = game.controlStatus;
	openLogOfNewGame(game);
	assert.equal(game.controlStatus, rest | GS.MEDIUMDIALOG);
	game.controlStatus = rest | GS.LARGEDIALOG;
	openLogOfNewGame(game);
	assert.equal(game.controlStatus, rest | GS.LARGEDIALOG);
});
