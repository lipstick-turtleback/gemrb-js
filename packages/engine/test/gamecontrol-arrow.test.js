// GameControl::DrawArrowMarker (GameControl.cpp:302–316): HUD lock, inside-viewport
// skip, direction from the viewport center, blit at the edge intercept minus origin.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getDictionary } from "../src/core/Interface.js";

function mkServices() {
	const calls = { push: 0, pop: 0, blits: [] };
	const services = {
		video: {
			init: () => 0,
			pushDrawingBuffer: () => (calls.push += 1),
			popDrawingBuffer: () => (calls.pop += 1),
			blitGameSprite: (sprite, pos, flags, color) =>
				calls.blits.push({ sprite, pos, flags, color }),
		},
		windowManager: {
			drawHUD: (video) => {
				calls.push += 1;
				let popped = false;
				return {
					[Symbol.dispose]: () => {
						if (!popped) {
							popped = true;
							calls.pop += 1;
						}
					},
				};
			},
		},
		gameData: {
			getBAMSprite: (ref, cycle, spriteNum) => ({ ref, cycle, spriteNum }),
		},
	};
	return { services, calls };
}

function mkControl(services) {
	const gc = new GameControl(new Region(0, 0, 100, 50), services);
	gc.viewport = new Region(0, 0, 100, 50); // the host's ResizeViewport result
	return gc;
}

test("outside the viewport: arrow blitted at the edge intercept minus origin", () => {
	const { services, calls } = mkServices();
	const gc = mkControl(services);
	gc.drawArrowMarker(new Point(200, 25), { r: 255, g: 0, b: 0, a: 255 });
	assert.equal(calls.push, 1);
	assert.equal(calls.pop, 1, "HUD lock pops even on the normal path");
	assert.equal(calls.blits.length, 1);
	const blit = calls.blits[0];
	assert.equal(blit.pos.x, 100, "intercept x = max.x, minus origin 0");
	assert.equal(blit.pos.y, 25, "horizontal ray keeps y");
	assert.equal(blit.sprite.cycle, 0, "east (E=12) folds to cycle 6-6=0 (:3619)");
	assert.equal(blit.sprite.spriteNum, 0);
	assert.equal(blit.flags, BlitFlags.COLOR_MOD | BlitFlags.BLENDED);
});

test("a point inside the viewport draws nothing (:307–308)", () => {
	const { services, calls } = mkServices();
	const gc = mkControl(services);
	gc.drawArrowMarker(new Point(50, 25), { r: 0, g: 0, b: 0, a: 0 });
	assert.equal(calls.blits.length, 0);
	assert.equal(calls.push, 1, "the HUD lock is still taken");
	assert.equal(calls.pop, 1);
});

test("a missing WindowManager logs the rule-12 ERROR", () => {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const gc = mkControl({ gameData: null });
		gc.drawArrowMarker(new Point(200, 25), { r: 0, g: 0, b: 0, a: 0 });
	} finally {
		setMainLogLevel(previous);
	}
	assert.ok(lines.some((l) => l.includes("DrawArrowMarker: no WindowManager")));
});

/** The world on a 1000 by 600 screen, drawn at half size: bars at both sides, the action bar and messages. */
function party(level, t) {
	getDictionary().set("Locator Feedback Level", level);
	t.after(() => getDictionary().delete("Locator Feedback Level"));
	const { services, calls } = mkServices();
	const shown = (...frame) => ({ frame: new Region(...frame), isVisible: () => true });
	services.windowManager.windows = [
		shown(0, 0, 80, 600),
		shown(920, 0, 80, 600),
		shown(200, 550, 600, 50),
		shown(150, 420, 700, 120),
	];
	const area = {};
	const pc = (id, x, y) => ({
		Pos: new Point(x, y),
		getGlobalID: () => id,
		getCurrentArea: () => area,
	});
	const pcs = [pc(1, 1000, 500), pc(2, 9000, 600), pc(3, 1000, 9000), pc(4, -9000, 600)];
	services.game = { pcs, gameTime: 500, getCurrentArea: () => area };
	const gc = new GameControl(new Region(0, 0, 1000, 600), services);
	gc.viewport = new Region(0, 0, 2000, 1200);
	gc.screenFlags = 0;
	const arrows = () => {
		calls.blits.length = 0;
		gc.drawLocators();
		return calls.blits.map(({ sprite, pos }) => [sprite.ref, sprite.cycle, pos.x, pos.y]);
	};
	return { gc, pcs, arrows };
}

test("LOCATOR-1: an arrow at the edge of the open view points at everybody who is out of it", (t) => {
	const { arrows } = party(3, t);
	const [right, down, left] = arrows();
	assert.deepEqual(right.slice(0, 3), ["LOCATER", 0, 920], "beside the portraits, not on them");
	assert.deepEqual(down.slice(0, 2), ["LOCATER", 6]);
	assert.equal(down[3], 420, "above the messages");
	assert.deepEqual(left.slice(0, 3), ["LOCATER", 4, 80]);
});

test("LOCATOR-1: the levels are never, whoever is hurt, also whoever is picked, always", (t) => {
	const { gc, pcs, arrows } = party(0, t);
	pcs[1].hurtAt = 480;
	gc.lastActorID = 3;
	const counts = [0, 1, 2, 3, 5].map((level) => {
		getDictionary().set("Locator Feedback Level", level);
		return arrows().length;
	});
	assert.deepEqual(counts, [0, 1, 2, 3, 3]);
	getDictionary().set("Locator Feedback Level", 1);
	pcs[1].hurtAt = 400;
	assert.equal(arrows().length, 0, "that was long ago");
});

test("HUDLOST-1: what a host's world draws on the overlay is still there when the windows are drawn", () => {
	const manager = new WindowManager({ gameWindowDrawnExternally: true });
	const seen = [];
	manager.hudBuf = { clear: () => seen.push("clear") };
	const video = {
		pushDrawingBuffer: () => seen.push("draw"),
		popDrawingBuffer() {},
	};
	for (let i = 0; i < 2; i++) manager.drawHUD(video)[Symbol.dispose]();
	assert.deepEqual(seen, ["clear", "draw", "draw"], "cleared once, before the first arrow");
	assert.equal(manager.hudDrawnEarly, true, "so that DrawWindows keeps it");
});
