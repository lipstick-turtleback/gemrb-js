// SPDX-License-Identifier: GPL-2.0-or-later
// r1486 pins: WindowManager::DrawTooltip's tooltip sound (WindowManager.cpp:562–568)
// and the storehasitem link triple's flags slot.
//
// Upstream stops the previous SoundHandle and then plays
// `core->GetAudioPlayback().PlayDefaultSound(DS_TOOLTIP, SFXChannel::GUI)` when the
// tooltip text is not empty. The port asked `services.stopTooltipSound` /
// `services.playTooltipSound`, which nothing ever supplied, so the tooltip was
// silent and the previous handle was never stopped.
import assert from "node:assert/strict";
import test from "node:test";
import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { setAudioPlayback } from "../src/core/Interface.js";
import { DS } from "../src/includes/defsounds.js";

/** A tooltip control that records setText and reports a size. */
function fakeTooltip() {
	return {
		text: "",
		setText(t) {
			this.text = t;
		},
		getText() {
			return this.text;
		},
		textSize: { w: 20, h: 10 },
		draw() {},
	};
}

/** AudioPlayback whose PlayDefaultSound records calls and returns a stoppable handle. */
function fakePlayback() {
	const calls = [];
	const handles = [];
	return {
		calls,
		handles,
		playDefaultSound(index, channel) {
			calls.push([index, channel]);
			const handle = {
				stopped: false,
				stop() {
					this.stopped = true;
				},
			};
			handles.push(handle);
			return handle;
		},
	};
}

function mkManager(clock) {
	const tt = fakeTooltip();
	const manager = new WindowManager({
		getMilliseconds: () => clock.value,
		createTooltip: () => tt,
	});
	// the hover gate needs a started tooltip clock (WindowManager.cpp:531–537)
	WindowManager.TooltipTime = 1;
	WindowManager.ToolTipDelay = 500;
	return { manager, tt };
}

test("TIPLIVE-1: a hint on screen follows what lies under the resting pointer, without a new sound", () => {
	const previous = WindowManager.TooltipTime;
	const clock = { value: 1000 };
	const playback = fakePlayback();
	setAudioPlayback(playback);
	const { manager, tt } = mkManager(clock);
	let text = "Orc: Uninjured";
	manager.hoverWin = { tooltipText: () => text };
	try {
		manager.drawTooltip({}, { x: 100, y: 100 });
		manager.drawTooltip({}, { x: 100, y: 100 });
		text = "Orc: Almost dead";
		clock.value = 1100;
		manager.drawTooltip({}, { x: 100, y: 100 });
		assert.equal(tt.text, "Orc: Almost dead");
		text = "";
		manager.drawTooltip({}, { x: 100, y: 100 });
		assert.equal(tt.text, "", "the orc died");
		assert.equal(playback.calls.length, 1);
	} finally {
		WindowManager.TooltipTime = previous;
		setAudioPlayback(null);
	}
});

test("DrawTooltip plays DS_TOOLTIP on the GUI channel (WindowManager.cpp:562–568)", () => {
	const previous = WindowManager.TooltipTime;
	const clock = { value: 1000 };
	const playback = fakePlayback();
	setAudioPlayback(playback);
	const { manager, tt } = mkManager(clock);
	manager.hoverWin = { tooltipText: () => "Long Sword" };
	try {
		manager.drawTooltip({}, { x: 100, y: 100 });
		assert.deepEqual(playback.calls, [[DS.DS_TOOLTIP, SFXChannel.GUI]], "one tooltip sound");
		assert.equal(tt.getText(), "Long Sword");
		assert.ok(manager.tooltip.tooltipSound, "the handle is kept for the next reset");

		// a new text resets the tooltip: the old handle is stopped and replaced
		const first = manager.tooltip.tooltipSound;
		manager.hoverWin = { tooltipText: () => "Short Bow" };
		clock.value = 2000;
		manager.tooltip.reset = true; // what the hover compare sets when the text changes
		manager.drawTooltip({}, { x: 100, y: 100 });
		assert.equal(first.stopped, true, "the previous handle is stopped");
		assert.notEqual(manager.tooltip.tooltipSound, first, "a fresh handle is stored");
		assert.equal(playback.calls.length, 2);

		// empty text: no playback, and the stored handle is cleared
		manager.hoverWin = { tooltipText: () => "" };
		manager.tooltip.reset = true;
		manager.drawTooltip({}, { x: 100, y: 100 });
		assert.equal(playback.calls.length, 2, "no sound for an empty tooltip");
		assert.equal(manager.tooltip.tooltipSound, null);
	} finally {
		setAudioPlayback(null);
		WindowManager.TooltipTime = previous;
	}
});

test("DrawTooltip without audio playback stays a quiet no-op (sounds skipped)", () => {
	const previous = WindowManager.TooltipTime;
	const clock = { value: 1000 };
	setAudioPlayback(null);
	const { manager } = mkManager(clock);
	manager.hoverWin = { tooltipText: () => "Cursed Ring" };
	try {
		manager.drawTooltip({}, { x: 10, y: 10 });
		assert.equal(manager.tooltip.tooltipSound, null);
	} finally {
		WindowManager.TooltipTime = previous;
	}
});

test("storehasitem carries its flags slot like every other link triple", () => {
	const link = statTriggerLinks.find(([name]) => name === "storehasitem");
	assert.ok(link, "the link exists");
	assert.equal(link.length, 3, "name, handler, flags");
	assert.equal(link[2], 0, "Triggers.cpp:1042 — no flags");
});
