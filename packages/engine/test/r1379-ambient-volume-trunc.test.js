// r1379 — AmbientSource::SetVolume (AmbientMgr.cpp:338–343) computes
// `volume * gain / 100` in C++ int arithmetic — the division truncates, JS must
// not pass a fractional volume to the backend.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { AmbientSource } from "../src/core/Audio/AmbientMgr.js";

test("r1379 SetVolume truncates volume*gain/100 (AmbientMgr.cpp:341)", () => {
	let captured = -1;
	const src = new AmbientSource(null, null, {});
	src.gain = 50;
	src.source = { setVolume: (v) => (captured = v) };
	src.setVolume(255); // 255*50/100 = 127.5 -> C++ int division gives 127
	assert.equal(captured, 127, "truncated, not 127.5");
});

test("r1379 SetVolume exact division unchanged", () => {
	let captured = -1;
	const src = new AmbientSource(null, null, {});
	src.gain = 100;
	src.source = { setVolume: (v) => (captured = v) };
	src.setVolume(80);
	assert.equal(captured, 80);
});

test("r1379 SetVolume with no source is a no-op (AmbientMgr.cpp:339 guard)", () => {
	const src = new AmbientSource(null, null, {});
	src.gain = 50;
	src.source = null;
	src.setVolume(255); // must not throw
	assert.equal(src.source, null);
});
