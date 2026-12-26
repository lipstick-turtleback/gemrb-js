// SPDX-License-Identifier: GPL-2.0-or-later
// r1968 — SFB-1: SpriteFromPy's string branch (PythonConversions.cpp:94–107).
// A resref handed to a picture/background argument is an image resource — MOS included,
// because MOSImporter is an ImageMgr — and a missing one is an error, never a silent
// empty background (rule 12).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { installPythonBindings, spriteFromPy } from "../src/plugins/GUIScript/GUIScript.js";

/** The installed Python surface (GUIScript.cpp:12811–13136) over a facade with getImage. */
function facade(images = {}) {
	const gs = spyGs(images);
	const svc = installPythonBindings({
		loadWindow() {},
		getView() {},
		getImage: gs.getImage.bind(gs),
		getMosaic: () => null,
		getPicture: () => null,
	});
	return { svc, gs };
}

/** Collect engine log lines while a case runs. */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

/** A facade whose ImageMgr lookup is a map of resref → sprite. */
function spyGs(images = {}) {
	const lookups = [];
	return {
		lookups,
		getImage(ref) {
			lookups.push(ref);
			return images[ref] ?? null;
		},
	};
}

/** A view stub that records what it was given. */
function stubView() {
	return {
		background: null,
		backgroundColor: null,
		calls: [],
		setBackground(sprite, color = null) {
			this.calls.push([sprite, color]);
			this.background = sprite;
			this.backgroundColor = color;
		},
	};
}

/** A button stub that records its picture. */
function stubButton() {
	return {
		picture: undefined,
		setPicture(pic) {
			this.picture = pic;
		},
	};
}

test("r1968 SpriteFromPy resolves a resref through the ImageMgr seam (PythonConversions.cpp:94–105)", () => {
	const art = { Frame: { x: 0, y: 0, w: 8, h: 8 } };
	const gs = spyGs({ STARTOLD: art });
	assert.equal(spriteFromPy(gs, "STARTOLD"), art, "the string is a resource reference");
	assert.deepEqual(gs.lookups, ["STARTOLD"], "looked up by resref");
});

test("r1968 SpriteFromPy passes a sprite through and maps null to null (PythonConversions.cpp:99–104)", () => {
	const sprite = { Frame: { x: 0, y: 0, w: 8, h: 8 } };
	const gs = spyGs();
	assert.equal(spriteFromPy(gs, sprite), sprite, "a Sprite2D is used as it is");
	assert.deepEqual(gs.lookups, [], "no resource lookup for an object");
	assert.equal(spriteFromPy(gs, null), null);
	assert.equal(spriteFromPy(gs, undefined), null);
});

test("r1968 a resref that does not resolve is a logged error, not a silent null (rule 12)", () => {
	const gs = spyGs();
	let sprite;
	const lines = captureLogs(() => {
		sprite = spriteFromPy(gs, "NOSUCHART");
	});
	assert.equal(sprite, null);
	assert.equal(lines.length, 1);
	assert.equal(lines[0].level, LogLevel.ERROR);
	assert.match(lines[0].message, /NOSUCHART/, "the log names the missing resource");
});

test("r1968 View_SetBackground: resref, colour and None keep their three laws (GUIScript.cpp:2242–2266)", () => {
	const art = { Frame: { x: 0, y: 0, w: 640, h: 480 } };
	const { svc } = facade({ STARTOLD: art });
	const view = stubView();

	svc.View_SetBackground(view, "STARTOLD"); // :2257–2263 → SpriteFromPy
	assert.equal(view.background, art, "the resref became the background sprite");

	const color = { r: 0, g: 0, b: 0, a: 180 };
	svc.View_SetBackground(view, color); // :2254–2256 ColorFromPy
	assert.deepEqual(view.calls.at(-1), [null, color], "a colour dict is a flat fill");

	svc.View_SetBackground(view, null); // :2252–2253
	assert.deepEqual(view.calls.at(-1), [null, null], "None clears the background");
});

test("r1968 View_SetBackground leaves the background alone when the resref is missing (rule 12)", () => {
	const { svc } = facade();
	const view = stubView();
	const lines = captureLogs(() => svc.View_SetBackground(view, "GONE"));
	assert.equal(view.calls.length, 0, "nothing was blitted");
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /GONE/);
});

test("r1968 Button_SetPicture resolves the resref, then the default, then clears (GUIScript.cpp:3371–3399)", () => {
	const art = { Frame: { x: 0, y: 0, w: 8, h: 8 } };
	const fallback = { Frame: { x: 0, y: 0, w: 8, h: 8 } };
	const { svc } = facade({ ICON: art, NOPORTSM: fallback });

	const button = stubButton();
	svc.Button_SetPicture(button, "ICON"); // :3385
	assert.equal(button.picture, art, "the resref is the picture");

	// a missing picture falls back to the default one (:3387–3390) — the portraits'
	// NOPORTSM law
	svc.Button_SetPicture(button, "NOTHERE", "NOPORTSM");
	assert.equal(button.picture, fallback);

	// neither resolves: the picture is cleared and the refusal logged (:3391–3395)
	const lines = captureLogs(() => svc.Button_SetPicture(stubButton(), "NOTHERE", "ALSONOT"));
	assert.equal(lines.length, 3, "one line per unresolved argument, plus the refusal");
	for (const line of lines) assert.equal(line.level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /neither picture resource found/);
});
