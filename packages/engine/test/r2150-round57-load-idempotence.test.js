// SPDX-License-Identifier: GPL-2.0-or-later
// Round 57 — the load path does not decode what it throws away, and the ctor's
// console hotkey is registered once per EventMgr (LI57-1, LI57-5).
//
// Audit: docs/engine/archive/audits/audit-round57-load-idempotence-2026-12-16.md

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	EventMgr,
	EventType,
	GEM_MOD,
	registerInterfaceHotKeys,
	resetInterfaceHotKeys,
} from "../src/index.js";

// `RegisterHotKeyCallback(ToggleConsole, ' ', GEM_MOD_CTRL)` (Interface.cpp:670).
const CTRL_SPACE = (GEM_MOD.CTRL << 16) | 0x20;

function keyDown() {
	return { type: EventType.KeyDown };
}

test("LI57-5: the console hotkey is registered once per EventMgr, never appended", () => {
	resetInterfaceHotKeys();
	const events = new EventMgr();
	let toggles = 0;
	const run = (module, fn) => {
		assert.equal(module, "Console");
		assert.equal(fn, "ToggleConsole");
		toggles++;
	};

	// The Interface ctor (Interface.cpp:665–671) registers it exactly once.
	assert.equal(registerInterfaceHotKeys(events, run), true);
	assert.equal(events.hotKeys.get(CTRL_SPACE).length, 1, "one callback on Ctrl+Space");

	// The host attaches its EventMgr on every boot; the callback must not double.
	assert.equal(registerInterfaceHotKeys(events, run), true);
	assert.equal(registerInterfaceHotKeys(events, run), true);
	assert.equal(
		events.hotKeys.get(CTRL_SPACE).length,
		1,
		"a repeated attach keeps one callback (upstream's EventMgr is static)",
	);

	const handled = events.hotKeys.get(CTRL_SPACE)[0](keyDown());
	assert.equal(handled, true, "KeyDown is consumed (:667)");
	assert.equal(toggles, 1, "one toggle per press");

	// A different EventMgr takes the callback over instead of adding a second one.
	const replacement = new EventMgr();
	assert.equal(registerInterfaceHotKeys(replacement, run), true);
	assert.equal(replacement.hotKeys.get(CTRL_SPACE).length, 1, "registered on the new instance");
	assert.equal(
		(events.hotKeys.get(CTRL_SPACE) ?? []).length,
		0,
		"and removed from the old one — one EventMgr, one callback",
	);
	replacement.hotKeys.get(CTRL_SPACE)[0](keyDown());
	assert.equal(toggles, 2);

	// A KeyUp is not the ctor's arm (:666).
	assert.equal(replacement.hotKeys.get(CTRL_SPACE)[0]({ type: EventType.KeyUp }), false);
	assert.equal(toggles, 2);

	// A non-EventMgr is refused (rule 12), and refused without throwing.
	assert.equal(registerInterfaceHotKeys(null, run), false);
	resetInterfaceHotKeys();
	assert.equal(
		replacement.hotKeys.get(CTRL_SPACE).length,
		1,
		"the reset only forgets, never mutates",
	);
});

test("LI57-1: no load-path statement decodes the area and discards the result", () => {
	const source = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	// A bare call at statement position is the shape that wasted 0.71 ms per load.
	const discarded = [...source.matchAll(/^[\t ]*parseAreEntities\(/gm)];
	assert.deepEqual(
		discarded.map((m) => m[0].trim()),
		[],
		"every parseAreEntities call in boot.js must be used (LI57-1)",
	);
	// The one legitimate call assigns its result.
	assert.match(
		source,
		/const entities = parseAreEntities\(bytes, header, \{ hasFeature \}\);/,
		"the map loader still decodes the entity sections it uses (AREImporter.cpp:1184–1222)",
	);
	// And the load path says why it does not decode there.
	assert.match(source, /No area decode here: `Interface::LoadGame`/);
});
