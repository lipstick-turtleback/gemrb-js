// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { bindFilmGrain, grainPixels } from "./film-grain.js";

test("the noise is grey, opaque, even all over and neither brightens nor darkens", () => {
	let state = 7;
	const random = () => {
		state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
		return state / 0x80000000;
	};
	const px = grainPixels(128, random);
	assert.equal(px.length, 128 * 128 * 4);
	let [sum, square] = [0, 0];
	for (let i = 0; i < px.length; i += 4) {
		assert.ok(px[i] === px[i + 1] && px[i] === px[i + 2] && px[i + 3] === 255);
		sum += px[i];
		square += (px[i] - 128) ** 2;
	}
	const count = px.length / 4;
	assert.ok(Math.abs(sum / count - 128) < 1, `mean ${sum / count}`);
	const spread = Math.sqrt(square / count);
	assert.ok(spread > 7.5 && spread < 10.5, `spread ${spread}`);
});

test("the switch is off at first, and the noise is made once and only when it is wanted", (t) => {
	const before = {
		document: globalThis.document,
		localStorage: globalThis.localStorage,
		ImageData: globalThis.ImageData,
	};
	t.after(() => Object.assign(globalThis, before));
	const made = [];
	const box = { checked: false, addEventListener: (_, call) => (box.click = call) };
	const laid = [];
	const kept = new Map();
	globalThis.ImageData = class {};
	globalThis.localStorage = {
		getItem: (k) => kept.get(k) ?? null,
		setItem: (k, v) => kept.set(k, v),
	};
	globalThis.document = {
		getElementById: (id) => (id === "film-grain" ? box : null),
		createElement: (tag) => {
			made.push(tag);
			return { style: {}, getContext: () => ({ putImageData() {} }), toDataURL: () => "data:," };
		},
	};
	const stage = { querySelector: () => ({ after: (el) => laid.push(el) }) };
	bindFilmGrain(stage, new URLSearchParams());
	assert.deepEqual(made, []);
	const flip = (on) => {
		box.checked = on;
		box.click();
	};
	flip(true);
	assert.equal(laid.length, 1);
	assert.equal(laid[0].hidden, false);
	flip(false);
	assert.equal(laid[0].hidden, true);
	flip(true);
	assert.equal(laid.length, 1);
	assert.equal(laid[0].hidden, false);
	assert.equal(kept.get("grb.filmGrain"), "1");
});
