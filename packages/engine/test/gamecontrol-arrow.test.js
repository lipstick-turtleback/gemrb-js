// GameControl::DrawArrowMarker (GameControl.cpp:302–316): HUD lock, inside-viewport
// skip, direction from the viewport center, blit at the edge intercept minus origin.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { Point, Region } from "../src/core/Region.js";
import { BlitFlags } from "../src/core/Sprite2D.js";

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
	const gc = new GameControl(new Region(), services);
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
