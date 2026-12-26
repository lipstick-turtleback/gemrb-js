// SPDX-License-Identifier: GPL-2.0-or-later
// r2122 — round-32 pins (TT30): the tooltip's trimming law and the library-host guard.
//
// TT30-4: `View::SetTooltip` stores `TrimString(text)` over WHITESPACE_STRING (`"\n\t\r "`,
// String.h:21–25). JS's `String.prototype.trim` also strips NBSP, VT, FF, EN QUAD and the BOM, so a
// hint carrying one of those kept a different string than upstream (unreachable from shipped content —
// 0/207 198 TLK entries and 0/24 literal script calls carry one — but a different string is a
// different law).
//
// TT30-5: `Interface.cpp:1532` builds the tooltip background only `if (!tooltipBG.IsEmpty() &&
// !config.UseAsLibrary)`, the same rule the Start script (`boot.js:2873`) and the fog renderer
// (`:3056`) already follow. The port ignored the flag: latent, since no shipped caller sets it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { View } from "../src/core/GUI/View.js";

test("TT30-4: SetTooltip trims exactly WHITESPACE_STRING, not JS's trim set", () => {
	const view = new View();
	const keep = (text) => {
		view.setTooltip(text);
		return view.tooltipText();
	};
	// Upstream's set: space, tab, CR, LF — trimmed from both ends.
	assert.equal(keep(" \t\r\nHaste\r\n\t "), "Haste");
	// These are NOT upstream whitespace, so they survive at the edges: NBSP, VT, FF, EN QUAD, BOM.
	for (const ch of ["\u00a0", "\v", "\f", "\u2000", "\ufeff"]) {
		assert.equal(
			keep(`${ch}Haste${ch}`),
			`${ch}Haste${ch}`,
			`0x${ch.codePointAt(0).toString(16)} kept`,
		);
	}
	// An all-whitespace hint is empty, exactly as upstream.
	assert.equal(keep(" \t\r\n "), "");
});

test("TT30-5: a library host builds no tooltip background", () => {
	// The guard is what a headless test can see (the art path needs a BAM); it mirrors the two other
	// `!config.UseAsLibrary` gates in the same boot.
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	assert.match(
		boot,
		/if \(tooltipBackRef && !config\.UseAsLibrary\) \{/,
		"Interface.cpp:1532's guard is present",
	);
});

// ---- KEY30-1/2/3: the focus locks and the repeat counter -------------------------------------

test("KEY30-1: the world view keeps the keyboard focus through a dialog or a cutscene", async () => {
	// `GameControl.h:138` is `bool CanLockFocus() const override { return true; }` — unconditional.
	// The base view answers `!(flags & (IgnoreEvents|Disabled))`, and a dialog/cutscene *sets*
	// IgnoreEvents (`GameControl.cpp:2706,2786`), so the world lost the focus exactly when it had to
	// keep it: `DispatchKey` then had no keyView and no gameWin proxy, so Space stopped pausing,
	// `=`/digits stopped selecting and ESC reached `Window::OnKeyPress`'s hide-the-window arm.
	const { GameControl } = await import("../src/core/GUI/GameControl.js");
	const { ViewFlags } = await import("../src/core/GUI/View.js");
	const { BitOp } = await import("@gemrb-js/formats/core/globals.js");
	const control = new GameControl();
	assert.equal(control.canLockFocus(), true, "fresh");
	control.setFlags(ViewFlags.IgnoreEvents, BitOp.OR); // the dialog/cutscene state
	assert.equal(control.flags & ViewFlags.IgnoreEvents, ViewFlags.IgnoreEvents, "the flag is set");
	assert.equal(control.canLockFocus(), true, "and the control still holds the focus");
	control.setFlags(ViewFlags.Disabled, BitOp.OR);
	assert.equal(control.canLockFocus(), true, "even disabled — the override is unconditional");
});

test("KEY30-2: the dialog option selector is not a focus holder", async () => {
	// `TextArea.h:111` — `SpanSelector` answers false, so a click on the option margin cannot steal
	// the focus from the text area's text input.
	const { SpanSelector } = await import("../src/core/GUI/TextArea.js");
	const selector = Object.create(SpanSelector.prototype);
	assert.equal(selector.canLockFocus(), false);
});

test("KEY30-3: the key-repeat counter is an unsigned char", async () => {
	// `static unsigned char repeatCount` (EventMgr.cpp:190) wraps at 255, so a held key re-fires the
	// hotkey chain every 256 presses; the port grew the counter without bound.
	const { EventMgr } = await import("../src/core/GUI/EventMgr.js");
	const { EventType } = await import("../src/core/GUI/EventMgr.js");
	let fired = 0;
	const mgr = new EventMgr({ getMilliseconds: () => 0 });
	// `DPDelay` is a class static read through a getter (EventMgr.cpp:48) — press 1 ms apart, so
	// every press is the same repeat run.
	assert.equal(mgr.DPDelay, 250, "the default delay");
	mgr.registerHotKeyCallback(
		() => {
			fired++;
			return false;
		},
		0x44, // 'D'
		2, // GEM_MOD_CTRL
	);
	const down = (time) => {
		mgr.dispatchEvent({
			type: EventType.KeyDown,
			keycode: 0x44,
			mod: 2,
			time,
			repeats: 1,
		});
	};
	for (let i = 0; i < 257; i++) down(i); // 1 ms apart, well inside DPDelay
	assert.equal(fired, 257, "every press reaches the hotkey");
	assert.equal(mgr.repeatCount, 1, "257 presses wrap the unsigned char back to 1");
});
