// SPDX-License-Identifier: GPL-2.0-or-later
// The game-window cursor channel (round 1461): Interface::DragItem /
// ReleaseDraggedItem install and clear the cursor with
// `GetGameWindow()->SetCursor` (Interface.cpp:3135–3156), and
// WindowManager::DrawCursor reads exactly that first (WindowManager.cpp:503–510).
// The former host stand-in in Window::Cursor (`services.getDraggedItem`) is gone.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { View } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import {
	dragItem,
	getDraggedItem,
	getWindowManager,
	releaseDraggedItem,
	setWindowManager,
} from "../src/core/Interface.js";

function makeManager() {
	return new WindowManager({ getScreenSize: () => ({ w: 320, h: 200 }) });
}

function fakeVideo() {
	const blits = [];
	return {
		blits,
		blitSprite(spr) {
			blits.push(spr.name);
		},
		blitGameSprite(spr) {
			blits.push(`grey:${spr.name}`);
		},
	};
}

test("GetGameWindow (WindowManager.h:145) is the borderless root window", () => {
	const wm = makeManager();
	assert.equal(wm.getGameWindow(), wm.gameWin);
	assert.equal(wm.getGameWindow().cursor(), null, "a fresh game window carries no cursor");
});

test("DragItem puts the item icon on the game window, ReleaseDraggedItem clears it", (t) => {
	const wm = makeManager();
	setWindowManager(wm);
	t.after(() => setWindowManager(null));

	// ISW1H01 frame 1 is the dragging frame (Interface.cpp:184–189).
	const icon = { name: "ISW1H01-f1" };
	const gameData = {
		getItem: () => ({ ItemIcon: "ISW1H01" }),
		getAnySprite: () => icon,
		getBAMSprite: () => null,
		freeItem: () => {},
	};

	dragItem({ ItemResRef: "SW1H01" }, gameData);
	assert.equal(getWindowManager(), wm);
	assert.ok(getDraggedItem(gameData), "the item is on the cursor");
	assert.equal(wm.getGameWindow().cursor(), icon, ":3155 SetCursor(DraggedItem->cursor)");

	releaseDraggedItem(gameData);
	assert.equal(getDraggedItem(gameData), null);
	assert.equal(wm.getGameWindow().cursor(), null, ":3138 SetCursor(nullptr)");
});

test("DragItem only touches the cursor when a game window is attached", () => {
	setWindowManager(null);
	const gameData = {
		getItem: () => ({ ItemIcon: "ISW1H01" }),
		getAnySprite: () => ({ name: "icon" }),
		getBAMSprite: () => null,
		freeItem: () => {},
	};
	// No WindowManager instance: the drag still tracks the item (upstream would have
	// crashed on a null winmgr; the port keeps the state and skips the cursor).
	dragItem({ ItemResRef: "SW1H01" }, gameData);
	assert.ok(getDraggedItem(gameData));
	releaseDraggedItem(gameData);
	assert.equal(getDraggedItem(gameData), null);
});

test("Window::Cursor no longer consults a host getDraggedItem stand-in (Window.cpp:231–242)", () => {
	const stale = { name: "stale" };
	const win = new Window(new Region(0, 0, 100, 40), {
		services: { getDraggedItem: () => ({ cursor: stale }) },
	});
	assert.equal(win.cursor(), null, "the window's own View::cursor is the only override");
	win.setCursor({ name: "own" });
	assert.equal(win.cursor().name, "own");
});

test("DrawCursor draws the game window cursor before the hovered window (:503–510)", () => {
	const wm = makeManager();
	wm.getGameWindow().setCursor({ name: "item" });
	const hover = new Window(new Region(0, 0, 100, 40), wm);
	hover.setCursor({ name: "hover" });
	wm.hoverWin = hover;

	const video = fakeVideo();
	wm.drawCursor(video, new Point(10, 10));
	assert.deepEqual(video.blits, ["item"]);

	// With the game window cleared the hovered window's cursor takes over (:512–514).
	wm.getGameWindow().setCursor(null);
	wm.drawCursor(video, new Point(10, 10));
	assert.deepEqual(video.blits, ["item", "hover"]);
});

test("DrawCursor reads the game window's View::cursor, not Window::Cursor (:510)", () => {
	const wm = makeManager();
	const win = wm.getGameWindow();
	// A drag operation on the game window would make Window::Cursor answer it; upstream
	// deliberately reads the base View::cursor so only SetCursor can win.
	win.drag = { cursor: { name: "dragop" } };
	win.setCursor({ name: "installed" });
	const video = fakeVideo();
	wm.drawCursor(video, new Point(10, 10));
	assert.deepEqual(video.blits, ["installed"]);
	assert.equal(View.prototype.cursor.call(win).name, "installed");
});
