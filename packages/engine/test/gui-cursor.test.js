// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1058: pin the cursor half of the hint law — WindowManager::DrawMouse's
// "arrow only while the hint has no text" rule and WindowManager::DrawCursor's sprite
// priority + greying (gemrb/core/GUI/WindowManager.cpp:476–527), and
// Interface::LoadSprites filling the cursor table and the standard pair
// (gemrb/core/Interface.cpp:1192–1224).

import assert from "node:assert/strict";
import test from "node:test";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { ColorGray } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { Button } from "../src/core/GUI/Button.js";
import { EventMgr, EventType, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { GameControl, TargetMode } from "../src/core/GUI/GameControl.js";
import { getWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { Tooltip } from "../src/core/GUI/Tooltip.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { WindowFlags } from "../src/core/GUI/Window.js";
import { CursorFeedback, WindowManager } from "../src/core/GUI/WindowManager.js";
import {
	cursorAt,
	getCursorSprite,
	loadGemRBFeatures,
	loadSprites,
} from "../src/core/Interface.js";
import { bindPortraitWindow } from "../src/GUIScripts/PortraitWindow.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";

function sprite(tag) {
	return { tag, Frame: { x: 0, y: 0, w: 32, h: 32 } };
}

const UP = sprite("up");
const DOWN = sprite("down");
const GAMEWIN = sprite("gamewin");
const HOVER = sprite("hover");

function fakeVideo() {
	return {
		blits: [],
		prints: [],
		setScreenClip() {},
		blitSprite(spr, p) {
			this.blits.push({ spr, x: p.x, y: p.y, flags: null, tint: null });
		},
		blitGameSprite(spr, p, flags, tint) {
			this.blits.push({ spr, x: p.x, y: p.y, flags, tint });
		},
	};
}

function stubFont(size = new Size(20, 8)) {
	return {
		stringSize(string) {
			// Font::Print metrics: an empty string occupies nothing, which is exactly
			// what Tooltip::TextSize().IsZero() (Tooltip.cpp:102–105) tests.
			if (!string.length) return new Size(0, 0);
			return new Size(size.w, size.h);
		},
		print(rgn, string, alignment, colors, video) {
			video?.prints.push({ x: rgn.x, y: rgn.y, string, alignment });
		},
	};
}

const COLORS = { fg: { r: 255 }, bg: { r: 0 } };

function makeEnv(tip = null) {
	const clock = { now: 1000 };
	const tooltip = new Tooltip("", stubFont(), COLORS, null);
	const manager = new WindowManager({
		getScreenSize: () => ({ w: 800, h: 600 }),
		getMilliseconds: () => clock.now,
		createTooltip: () => tooltip,
	});
	WindowManager.TooltipTime = 0;
	WindowManager.setTooltipDelay(500);
	WindowManager.CursorMouseUp = UP;
	WindowManager.CursorMouseDown = DOWN;
	// The stack keeps the front window at index 0; the constructor's gameWin is
	// already the fallback and is not part of this ordered collection.
	let hover = null;
	if (tip) {
		hover = manager.makeWindow(new Region(10, 10, 100, 100));
		const ctrl = new Button(new Region(0, 0, 40, 40));
		ctrl.setTooltip(tip);
		hover.addSubview(ctrl);
	}
	return { manager, tooltip, clock, hover, video: fakeVideo() };
}

const move = (x, y) => ({
	type: EventType.MouseMove,
	pos: new Point(x, y),
	mod: 0,
	buttonStates: 0,
});

test("DrawMouse: the arrow is drawn while the hint is empty, and not while it shows text (WindowManager.cpp:492–495)", () => {
	const { manager, tooltip, clock, video } = makeEnv("Long sword");
	const events = new EventMgr({ windowManager: manager });

	// no window under the pointer (the game window is the fallback) → empty hint →
	// the arrow is the pointer visual
	events.dispatchEvent(move(500, 500));
	assert.equal(manager.hoverWin?.tooltipText() ?? "", "");
	tooltip.setText("");
	manager.drawMouse(video);
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].spr, UP);
	assert.deepEqual({ x: video.blits[0].x, y: video.blits[0].y }, { x: 500, y: 500 });

	// hover a tipped control and let ToolTipDelay pass. The hint and the arrow are decided
	// before DrawTooltip fills the tooltip in (upstream order, :492–496), so the first
	// frame after the delay still shows the arrow; from the next frame the scroll — whose
	// text is now known — replaces it. The clock advances between the moves as it does
	// live: the tooltip re-arms only when TooltipTime moved (WindowManager.cpp:545–555).
	clock.now += 100;
	assert.equal(events.dispatchEvent(move(20, 20)), true);
	clock.now += WindowManager.ToolTipDelay + 1;
	video.blits.length = 0;
	video.prints.length = 0;
	manager.drawMouse(video); // the frame the hint first appears
	assert.equal(video.prints.length, 1, "the hint itself is drawn");
	assert.equal(video.prints[0].string, "Long sword");
	assert.deepEqual(
		video.blits.map((b) => b.spr),
		[UP],
	);

	video.blits.length = 0;
	video.prints.length = 0;
	manager.drawMouse(video); // a steady hint replaces the arrow
	assert.deepEqual(
		video.blits.map((b) => b.spr),
		[],
		"the pointer sprite must not be drawn under a text hint",
	);
	assert.equal(video.prints.length, 1, "the hint is still drawn");
	assert.equal(video.prints[0].string, "Long sword");
	assert.equal(
		video.prints[0].alignment,
		IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE,
		"the hint is centered on the pointer (Tooltip.cpp:113–126)",
	);
});

test("DrawMouse: MOUSE_NONE draws nothing; MOUSE_NO_CURSOR keeps the hint (WindowManager.cpp:478–480, 500)", () => {
	const { manager, tooltip, clock, video } = makeEnv("Spellbook");
	const events = new EventMgr({ windowManager: manager });
	tooltip.setText("");
	manager.cursorFeedback = CursorFeedback.MOUSE_NONE;
	manager.drawMouse(video);
	assert.equal(video.blits.length, 0);
	assert.equal(video.prints.length, 0);

	// a tipped hover window, past the delay, with the cursor suppressed
	manager.cursorFeedback = CursorFeedback.MOUSE_NO_CURSOR;
	assert.equal(events.dispatchEvent(move(20, 20)), true);
	clock.now += WindowManager.ToolTipDelay + 1;
	manager.drawMouse(video);
	assert.equal(video.blits.length, 0, "MOUSE_NO_CURSOR suppresses the arrow");
	assert.equal(video.prints.length, 1, "the hint survives without the cursor");
	assert.equal(video.prints[0].string, "Spellbook");
});

test("DrawCursor: gamewin cursor trumps the hover window and the default pair (WindowManager.cpp:509–517)", () => {
	const { manager, tooltip, video } = makeEnv();
	tooltip.setText("");
	manager.hoverWin = { cursor: () => HOVER, isDisabledCursor: () => false };
	manager.gameWin.setCursor(GAMEWIN); // View::SetCursor — what drag items install

	manager.drawCursor(video, new Point(5, 6));
	assert.deepEqual(
		video.blits.map((b) => b.spr),
		[GAMEWIN],
	);

	// The base View::Cursor is what counts: a plain window without its own sprite falls
	// through to the hover window, then to the pressed/released default pair.
	manager.gameWin.setCursor(null);
	manager.drawCursor(video, new Point(5, 6));
	assert.deepEqual(
		video.blits.map((b) => b.spr),
		[GAMEWIN, HOVER],
	);

	manager.hoverWin = null;
	manager.drawCursor(video, new Point(5, 6));
	assert.deepEqual(
		video.blits.map((b) => b.spr),
		[GAMEWIN, HOVER, UP],
	);
});

test("DrawCursor: a held button picks CursorMouseDown, released picks CursorMouseUp (WindowManager.cpp:518)", () => {
	const { manager, tooltip, video } = makeEnv();
	tooltip.setText("");
	manager.hoverWin = null;

	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 1000 });
	events.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 40, y: 40 }, GEM_MB.ACTION, true));
	assert.equal(manager.dispatchEvent(move(40, 40)), true);
	manager.drawCursor(video, new Point(40, 40));
	assert.deepEqual(
		video.blits.map((b) => b.spr),
		[DOWN],
		"pressed frame while a button is held",
	);

	events.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 40, y: 40 }, GEM_MB.ACTION, false));
	video.blits.length = 0;
	manager.drawCursor(video, new Point(40, 40));
	assert.deepEqual(
		video.blits.map((b) => b.spr),
		[UP],
		"released frame otherwise",
	);
});

test("DrawCursor: IsDisabledCursor blits the sprite greyed (WindowManager.cpp:521–522)", () => {
	const { manager, tooltip, video } = makeEnv();
	tooltip.setText("");
	manager.hoverWin = { cursor: () => null, isDisabledCursor: () => true };

	manager.drawCursor(video, new Point(7, 8));
	assert.equal(video.blits.length, 1);
	assert.equal(video.blits[0].spr, UP);
	assert.equal(video.blits[0].flags, BlitFlags.GREY | BlitFlags.BLENDED);
	assert.equal(video.blits[0].tint, ColorGray);
});

test("DrawCursor: without any cursor art it refuses and logs, and never blits (WindowManager.cpp:519 assert)", () => {
	const { manager, tooltip, video } = makeEnv();
	tooltip.setText("");
	WindowManager.CursorMouseUp = null;
	WindowManager.CursorMouseDown = null;
	try {
		manager.hoverWin = null;
		manager.drawCursor(video, new Point(1, 1));
		assert.equal(video.blits.length, 0);
	} finally {
		WindowManager.CursorMouseUp = UP;
		WindowManager.CursorMouseDown = DOWN;
	}
});

// ─── Interface::LoadSprites (Interface.cpp:1193–1225) ─────────────────────────

test("LoadSprites: a BAM cursor pack gives one sprite per cycle and sets the standard pair (Interface.cpp:1196–1204, 1222–1223)", () => {
	const frames = [];
	const anim = {
		getCycleCount: () => IE_CURSOR.IE_CURSOR_WAY + 1,
		getFrame: (cycle, i) => {
			assert.equal(cycle, 0, "always frame 0 of the cycle");
			const spr = sprite(`bam${i}`);
			frames.push(spr);
			return spr;
		},
	};
	const count = loadSprites({
		cursorResref: "CURSORS",
		bamFactory: () => anim,
		imageSprite: () => null,
	});
	assert.equal(count, IE_CURSOR.IE_CURSOR_WAY + 1);
	assert.equal(cursorAt(IE_CURSOR.IE_CURSOR_NORMAL), frames[0]);
	assert.equal(cursorAt(IE_CURSOR.IE_CURSOR_PRESSED), frames[1]);
	assert.equal(cursorAt(999), null, "an out-of-range index is a plain miss");
	assert.equal(WindowManager.CursorMouseUp, frames[IE_CURSOR.IE_CURSOR_NORMAL]);
	assert.equal(WindowManager.CursorMouseDown, frames[IE_CURSOR.IE_CURSOR_PRESSED]);
});

test("LoadSprites: the non-BAM pack is read as <resref>NN and stops at the first miss (Interface.cpp:1205–1217)", () => {
	const seen = [];
	const count = loadSprites({
		cursorResref: "CURSORS",
		bamFactory: () => null,
		imageSprite: (name) => {
			seen.push(name);
			const index = Number(name.slice(-2));
			return index < IE_CURSOR.IE_CURSOR_WAY ? sprite(name) : null;
		},
	});
	assert.equal(count, IE_CURSOR.IE_CURSOR_WAY);
	assert.deepEqual(seen.slice(0, 3), ["CURSORS00", "CURSORS01", "CURSORS02"]);
	assert.equal(seen.length, IE_CURSOR.IE_CURSOR_WAY + 1, "one lookup past the last image");
	assert.equal(WindowManager.CursorMouseUp.tag, "CURSORS00");
	assert.equal(WindowManager.CursorMouseDown.tag, "CURSORS01");
});

test("LoadSprites: fewer than IE_CURSOR_WAY cursors is fatal upstream (Interface.cpp:1219–1222)", () => {
	assert.throws(
		() =>
			loadSprites({
				cursorResref: "CURSORS",
				bamFactory: () => null,
				imageSprite: (name) => (Number(name.slice(-2)) < 11 ? sprite(name) : null),
			}),
		/Failed to load enough cursors \(11 < 46\)/,
	);
});

test("LoadSprites: a second call rebuilds the table instead of appending (Interface.cpp:1197 CursorCount = 0)", () => {
	loadSprites({
		cursorResref: "CURSORS",
		bamFactory: () => ({ getCycleCount: () => 100, getFrame: (c, i) => sprite(`a${i}`) }),
		imageSprite: () => null,
	});
	const count = loadSprites({
		cursorResref: "CURSORS",
		bamFactory: () => ({
			getCycleCount: () => IE_CURSOR.IE_CURSOR_WAY,
			getFrame: (c, i) => sprite(`b${i}`),
		}),
		imageSprite: () => null,
	});
	assert.equal(count, IE_CURSOR.IE_CURSOR_WAY);
	assert.equal(cursorAt(0).tag, "b0");
	assert.equal(cursorAt(IE_CURSOR.IE_CURSOR_WAY), null);
});

test("GetCursorSprite is frame 0 / palette 0 of TextCursorBam (Interface.cpp:1516, 3611–3614)", () => {
	const caret = sprite("carot");
	const seen = [];
	loadGemRBFeatures({
		getKeyAsBool: () => false,
		getKeyAsString: (tag, key, def) => (key === "TextCursorBAM" ? "CAROT" : (def ?? "")),
	});
	loadSprites({
		cursorResref: "CURSORS",
		bamFactory: () => ({
			getCycleCount: () => IE_CURSOR.IE_CURSOR_WAY,
			getFrame: (c, i) => sprite(`c${i}`),
		}),
		imageSprite: () => null,
		getBAMSprite: (ref, cycle, palette) => {
			seen.push([ref, cycle, palette]);
			return ref === "CAROT" ? caret : null;
		},
	});
	assert.equal(getCursorSprite(), caret);
	assert.deepEqual(seen.at(-1), ["CAROT", 0, 0], "cycle 0, palette 0");

	// A missing BAM seam is reported, not swallowed silently (rule 12).
	loadSprites({
		cursorResref: "CURSORS",
		bamFactory: () => ({
			getCycleCount: () => IE_CURSOR.IE_CURSOR_WAY,
			getFrame: (c, i) => sprite(`c${i}`),
		}),
		imageSprite: () => null,
	});
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(typeof m === "string" ? m : `${m.message ?? ""}`),
		flush() {},
	});
	assert.equal(getCursorSprite(), null);
	assert.ok(
		lines.some((line) => line.includes("text cursor sprite")),
		"the missing seam logs",
	);
});

// The View base class is the priority-1 slot; keep that fact pinned.
test("View::Cursor is the per-view override slot the gamewin path reads (View.h:253, View.cpp:57–60)", () => {
	const view = new View(new Region(0, 0, 10, 10));
	assert.equal(view.cursor(), null);
	view.setCursor(GAMEWIN);
	assert.equal(view.cursor(), GAMEWIN);
	assert.equal(View.prototype.cursor.call({ cursorSprite: HOVER }), HOVER);
});

test("SetTargetMode installs the action cursor on the portrait window (GameControl.cpp:2650–2658)", () => {
	const { manager } = makeEnv();
	const portwin = manager.makeWindow(new Region(0, 0, 120, 400));
	bindPortraitWindow(
		portwin,
		{
			isIWD2: true,
			maxPartySize: 0,
			getPartySize: () => 0,
			getTarget: () => null,
			GameGetSelectedPCSingle: () => null,
			getView: () => null,
		},
		0,
	);
	assert.equal(getWindow(0, "PORTWIN"), portwin, "OpenPortraitWindow registers PORTWIN");
	const art = {
		[IE_CURSOR.IE_CURSOR_TALK]: sprite("talk"),
		[IE_CURSOR.IE_CURSOR_ATTACK]: sprite("attack"),
	};
	const gc = new GameControl(new Region(0, 0, 800, 600), {
		cursorAt: (i) => art[i] ?? null,
	});
	gc.setTargetMode(TargetMode.Talk);
	assert.equal(portwin.cursor(), art[IE_CURSOR.IE_CURSOR_TALK]);
	gc.setTargetMode(TargetMode.Attack);
	assert.equal(portwin.cursor(), art[IE_CURSOR.IE_CURSOR_ATTACK]);
	// ResetTargetMode (GameControl.cpp:2661–2665) routes through SetTargetMode(None),
	// and GetTargetActionCursor(None) is null → Window::SetCursor(nullptr) clears it.
	gc.resetTargetMode();
	assert.equal(gc.getTargetMode(), TargetMode.None);
	assert.equal(portwin.cursor(), null);
});

test("WindowManager constructs the hidden borderless game window (WindowManager.cpp:57–59)", () => {
	const manager = new WindowManager({ getScreenSize: () => ({ w: 800, h: 600 }) });
	assert.ok(manager.gameWin);
	assert.deepEqual(manager.gameWin.frame, new Region(0, 0, 800, 600));
	assert.equal(manager.gameWin.isVisible(), false);
	assert.equal(manager.gameWin.flags & WindowFlags.Borderless, WindowFlags.Borderless);
	assert.equal(manager.windows.includes(manager.gameWin), false);
});

test("gameWin hover routes the world cursor through its GameControl subview", () => {
	const { manager, video } = makeEnv();
	const attack = sprite("world-attack");
	const gc = new GameControl(new Region(0, 0, 800, 600), {
		cursorAt: (index) => (index === IE_CURSOR.IE_CURSOR_ATTACK ? attack : null),
	});
	manager.gameWin.addSubviewInFrontOfView(gc);
	manager.gameWin.setVisible(true);
	assert.ok(gc instanceof View);
	assert.equal(gc.superView, manager.gameWin.contentView); // ScrollView.cpp:273–292
	assert.equal(gc.getWindow(), manager.gameWin);
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 1000 });
	events.registerEventMonitor((event) => gc.onGlobalMouseMove(event), 1 << EventType.MouseMove);
	gc.cursorIndex = IE_CURSOR.IE_CURSOR_ATTACK;

	assert.equal(manager.dispatchEvent(move(400, 300)), true);
	assert.equal(manager.hoverWin, manager.gameWin);
	assert.equal(manager.gameWin.hoverView, gc);
	manager.drawCursor(video, new Point(400, 300));
	assert.deepEqual(
		video.blits.map((blit) => blit.spr),
		[attack],
	);

	let downs = 0;
	gc.onMouseDown = () => ++downs;
	manager.gameWin.setDisabled(true);
	assert.equal(manager.dispatchEvent(move(400, 300)), true);
	manager.dispatchEvent({
		type: EventType.MouseDown,
		pos: new Point(400, 300),
		button: GEM_MB.ACTION,
		buttonStates: GEM_MB.ACTION,
		mod: 0,
	});
	assert.equal(downs, 0, "GUICommonWindows.py:212–213 disables GAMEWIN");
	manager.gameWin.setDisabled(false);
	assert.equal(manager.gameWin.isDisabled(), false);
});

test("Window-dispatched drag events preserve the EventMgr delta for panning", () => {
	const { manager } = makeEnv();
	const scrolled = [];
	const gc = new GameControl(new Region(0, 0, 800, 600));
	gc.scroll = (delta) => scrolled.push(delta);
	manager.gameWin.addSubviewInFrontOfView(gc);
	manager.gameWin.setVisible(true);
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 1000 });
	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(100, 100), GEM_MB.MIDDLE, true));
	events.dispatchEvent(EventMgr.createMouseMotionEvent(new Point(130, 120), 0));
	assert.deepEqual(scrolled, [new Point(-30, -20)]);
	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(130, 120), GEM_MB.MIDDLE, false));
});

test("dialogue and cutscene flags own GameControl IgnoreEvents", () => {
	const gc = new GameControl();
	gc.setDialogueFlags(1, BitOp.OR);
	assert.equal(gc.flags & ViewFlags.IgnoreEvents, ViewFlags.IgnoreEvents);
	gc.setCutSceneMode(false);
	assert.equal(gc.flags & ViewFlags.IgnoreEvents, ViewFlags.IgnoreEvents);
	gc.setDialogueFlags(1, BitOp.NAND);
	assert.equal(gc.flags & ViewFlags.IgnoreEvents, 0);
	gc.setCutSceneMode(true);
	assert.equal(gc.flags & ViewFlags.IgnoreEvents, ViewFlags.IgnoreEvents);
});
