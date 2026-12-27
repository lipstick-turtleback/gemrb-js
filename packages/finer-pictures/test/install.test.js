// Everything at once, on a driver that draws nothing.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, GameControl } from "@gemrb-js/engine";
import { frameTimings, installFinerPictures, renderSummary } from "@gemrb-js/finer-pictures";

function driver() {
	const calls = [];
	const call = (name) => () => calls.push(name);
	return {
		calls,
		density: 2,
		setCopyStyle: () => true,
		getStats: () => ({}),
		...Object.fromEntries(
			["blitSprite", "blitGameSprite", "swapBuffers", "spriteFit"].map((name) => [
				name,
				call(name),
			]),
		),
	};
}
class Button {
	setPicture() {}
	stackPicture() {}
	drawSelf() {}
}
class WindowManager {
	drawCursor() {}
}

test("the counters on the page get the numbers of the worker too", async (t) => {
	const { stats, stop } = installFinerPictures(driver(), {
		detail: { art: true },
		edges: { outline: true, circles: true },
		Button,
		WindowManager,
		redraw() {},
	});
	t.after(stop);
	const now = await stats(false);
	assert.equal(now.tasks.art.state, "idle", "asking starts no worker");
	const lines = renderSummary(now, now, 1, frameTimings(16).take());
	assert.match(lines, /^Enlarger {3}0 pending · 0 done\/s/m);
	assert.match(lines, /^Outlines/m);
});

test("after `stop` the next game inherits no picture hooks", () => {
	const { drawActorSprite, drawCircle } = Actor.prototype;
	const video = driver();
	const hooks = [
		[Button.prototype, "setPicture"],
		[Button.prototype, "stackPicture"],
		[WindowManager.prototype, "drawCursor"],
		[GameControl.prototype, "drawTargetReticle"],
		[video, "spriteFit"],
		[video, "swapBuffers"],
		[video, "blitSprite"],
	].map(([owner, key]) => [owner, key, owner[key]]);
	const { stop } = installFinerPictures(video, {
		detail: { art: false },
		edges: { outline: true, circles: false },
		Button,
		WindowManager,
		redraw() {},
	});
	assert.notEqual(Actor.prototype.drawActorSprite, drawActorSprite);
	for (const [owner, key, original] of hooks) assert.notEqual(owner[key], original, key);
	stop();
	for (const [owner, key, original] of hooks) assert.equal(owner[key], original, key);
	assert.equal(Actor.prototype.drawActorSprite, drawActorSprite);
	assert.equal(Actor.prototype.drawCircle, drawCircle);
});
