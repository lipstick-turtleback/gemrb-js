// SPDX-License-Identifier: GPL-2.0-or-later
// ColorFromPy (PythonConversions.cpp:16–39): script colour dicts become opaque Colors.
import assert from "node:assert/strict";
import test from "node:test";
import { colorFromPy } from "../src/plugins/GUIScript/PythonConversions.js";

const rgba = (c) => [c.r, c.g, c.b, c.a];

test("a three-channel dict is opaque, an explicit alpha is kept", () => {
	assert.deepEqual(rgba(colorFromPy({ r: 255, g: 128, b: 0 })), [255, 128, 0, 255]);
	assert.deepEqual(rgba(colorFromPy({ r: 33, g: 44, b: 44, a: 205 })), [33, 44, 44, 205]);
	assert.deepEqual(rgba(colorFromPy({ r: 1, g: 2, b: 3, a: 0 })), [1, 2, 3, 0]);
});

test("missing channels and -1 read 0; out-of-range values wrap as unsigned char", () => {
	// PyLong_AsLong(NULL) == -1 → the `== -1 ? 0` guard (:21–26)
	assert.deepEqual(rgba(colorFromPy({ g: 7 })), [0, 7, 0, 255]);
	assert.deepEqual(rgba(colorFromPy({ r: -1, g: -1, b: -1, a: -1 })), [0, 0, 0, 0]);
	// Clamp<unsigned char> converts the long before clamping, so 300 → 44 and -2 → 254
	assert.deepEqual(rgba(colorFromPy({ r: 300, g: -2, b: 256 })), [44, 254, 0, 255]);
});

test("a non-dict is Color()", () => {
	assert.deepEqual(rgba(colorFromPy(null)), [0, 0, 0, 0]);
	assert.deepEqual(rgba(colorFromPy(5)), [0, 0, 0, 0]);
});
