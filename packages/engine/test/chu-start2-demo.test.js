// SPDX-License-Identifier: GPL-2.0-or-later
// Start2.py:51–61 — the BG2 demo leaves the Multiplayer and Movies captions as authored
// (only the full game sets 15414/15415), and both stay disabled with no Movies action.

import assert from "node:assert/strict";
import test from "node:test";
import { onLoad } from "../src/GUIScripts/Start2.js";

function mockWindow() {
	const controls = new Map();
	const get = (id) => {
		if (!controls.has(id)) {
			const c = {
				text: `authored-${id}`,
				disabled: false,
				action: undefined,
				frame: { x: 0, y: 0, w: 10, h: 10 },
				setText(t) {
					c.text = t;
				},
				setAction(_a, fn) {
					c.action = fn;
				},
				setHotKey() {},
				setDisabled(v) {
					c.disabled = v;
				},
			};
			controls.set(id, c);
		}
		return controls.get(id);
	};
	return {
		windowId: 0,
		frame: { x: 0, y: 0, w: 640, h: 480 },
		getControl: (id) => (id === 7 ? null : get(id)),
		addSubview() {},
		focus() {},
		scriptingRefs: [],
		firstScriptingRef: () => null,
		assignScriptingRef: () => ({}),
		get,
	};
}

for (const demo of [true, false]) {
	test(`Start2 OnLoad captions Multiplayer/Movies only outside the demo (demo=${demo})`, () => {
		const window = mockWindow();
		const svc = {
			gameType: "bg2",
			bg2Demo: demo,
			loadWindow: () => window,
			getVar: () => 0,
			getString: (ref) => `#${ref}`,
			SetToken() {},
			setNextScript() {},
			gs: {},
		};
		onLoad(svc);
		const multi = window.get(1);
		const movies = window.get(2);
		assert.equal(multi.disabled, true, "Multiplayer is always disabled");
		assert.equal(movies.disabled, demo, "Movies is disabled only in the demo");
		if (demo) {
			assert.equal(multi.text, "authored-1", "the demo keeps the authored caption");
			assert.equal(movies.text, "authored-2");
			assert.equal(movies.action, null, "no Movies action in the demo");
		} else {
			assert.equal(multi.text, "#15414");
			assert.equal(movies.text, "#15415");
			assert.equal(typeof movies.action, "function");
		}
	});
}
