// r1407 — rule-12: the last GUI-cluster upstream logs restored:
//  - ScrollView ctor: "Unable to add scrollbars: missing default scrollbar template."
//    (ScrollView.cpp:114–118) — upstream always calls SetVScroll(nullptr), which fails
//    the SBGLOB fetch without a template; the port skipped the call silently.
//  - Window::DispatchEvent default: "Unhandled event type generated: {}"
//    (Window.cpp:608–611) — gated on !GamepadSupport upstream (controller events are
//    expected to fall through when gamepad support is on).
// (GameControl "Invalid pick target" and TextArea "No selection found" were already
// covered, rephrased.)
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
import { Point, Region, ScrollBar, ScrollView, Sprite2D, Window } from "../src/index.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("r1407 ScrollView without a template logs the missing-scrollbar ERROR (ScrollView.cpp:118)", () => {
	const { lines } = capture(() => new ScrollView(new Region(0, 0, 100, 100), null));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [ScrollView]") &&
				l.includes("Unable to add scrollbars: missing default scrollbar template."),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1407 Window dispatch of an unknown event type logs ERROR when gamepad support is off (Window.cpp:611)", () => {
	const win = new Window(new Region(0, 0, 100, 100), null); // no manager -> no config -> off
	const { lines, result } = capture(() => win.dispatchEvent({ pos: new Point(5, 5), type: 9999 }));
	// Window.cpp:608–615 — logged, then break → return true ("absorb other screen events")
	assert.equal(result, true);
	assert.ok(
		lines.some(
			(l) => l.startsWith("ERROR [Window]") && l.includes("Unhandled event type generated: 9999"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// gamepad support on -> silent (controller events may fall through)
	const mgr = { services: { config: { GamepadSupport: true } } };
	const win2 = new Window(new Region(0, 0, 100, 100), mgr);
	const ok = capture(() => win2.dispatchEvent({ pos: new Point(5, 5), type: 9999 }));
	assert.equal(ok.result, true); // still absorbed, just not logged
	assert.ok(
		!ok.lines.some((l) => l.includes("Unhandled event type")),
		`got: ${JSON.stringify(ok.lines)}`,
	);
});

test("r1407 Window passes the SBGLOB template to the ScrollView base ctor — no spurious ERROR, vscroll is a copy", () => {
	// Window.cpp:18–29 — `Window::Window : ScrollView(frame)`: the base ctor's
	// SetVScroll(nullptr) is the SBGLOB lookup, so the template must reach it
	// (r1407 fix); a templated window logs nothing and owns a copied bar.
	const template = new ScrollBar(
		new Region(0, 0, 12, 10),
		Array.from({ length: 6 }, () => new Sprite2D(new Region(0, 0, 12, 10))),
	);
	const { lines, result: win } = capture(
		() => new Window(new Region(0, 0, 100, 100), null, template),
	);
	assert.ok(
		!lines.some((l) => l.includes("Unable to add scrollbars")),
		`got: ${JSON.stringify(lines)}`,
	);
	assert.ok(win.vscroll, "the base ctor cloned the template into vscroll");
	assert.notEqual(win.vscroll, template, "a copy, not the template itself (ScrollView.cpp:119)");
	assert.equal(win.scrollbarTemplate, template);
});
