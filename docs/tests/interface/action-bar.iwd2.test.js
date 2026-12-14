// SPDX-License-Identifier: GPL-2.0-or-later
// Pins **current** behaviour of docs/engine/mechanics/interface/message-window-and-action-bar.md
// §"The action bar: twelve slots, and the controls around them", and names the missing port it
// documents. `ActionsWindow.py:22–24` sets `ActionBarControlOffset = 6` on IWD2 ("portrait and
// action window were merged") and `:42`, `:62`, `:75–99`, `:181`, `:248`, `:292`, `:417` read
// every action-bar control as `i + ActionBarControlOffset`; the clock (`:124`) and the EE loot
// button (`:1323`) keep their own ids. The port binds the twelve slots unshifted
// (`ActionsWindow.js:258`), ledger row **ABAR-IWD2-1** (open), so the IWD2 case below asserts
// 0–11 *today*: landing the offset means flipping that expectation to 6–17, and that row is the
// only place the change is tracked. The two assertions that do not depend on the fix are the
// fixed ids 62/63, which upstream reads without the offset.

import assert from "node:assert/strict";
import test from "node:test";
import { bindActionsWindow } from "../../../packages/engine/src/GUIScripts/ActionsWindow.js";

/** A CHU window just real enough for `bindActionsWindow`: it records every control id it is
 * asked for and answers with a no-op control whose snapshot fields a refresh reads
 * (`ActionsWindow.js:2073–2087`). A pack without a dial or a loot button answers `null` for
 * those two ids, which is what BG2:EE ships (the `GUIW*` packs carry 60/61/62 or 63). */
function bindAndRecord(gameType) {
	const ids = [];
	const control = new Proxy(
		{
			hotKey: { key: 0 },
			flags: 0,
			state: 0,
			text: "",
			tooltip: "",
			picture: null,
			pictureList: [],
			borders: [{ enabled: 0 }, { enabled: 0 }],
			getStateImage: () => 0,
			supportsAction: () => false,
		},
		{
			get: (target, prop) => (prop in target ? target[prop] : () => undefined),
			set: (target, prop, value) => {
				target[prop] = value;
				return true;
			},
		},
	);
	const win = {
		manager: null,
		assignScriptingRef: () => {},
		removeScriptingRef: () => {},
		setVisible: () => {},
		getControl: (id) => {
			ids.push(id);
			return id >= 60 ? null : control;
		},
	};
	const gs = {
		// Refresh's `selected` (ActionsWindow.py:443–447): no party member selected, so the
		// binder takes the empty-action arm instead of touching a real actor.
		GetSelectedSize: () => 0,
		getString: () => "",
		getVar: () => undefined,
		setVar: () => {},
	};
	bindActionsWindow(win, {
		gameType,
		vars: new Map(),
		gs,
		game: { selected: [], getFirstSelectedPC: () => null, formations: [0], whichFormation: 0 },
		gc: { getTargetMode: () => 0, setTargetMode: () => {}, targetTypes: 0 },
		getFont: () => null,
		isEE: false,
	});
	return ids;
}

test("the twelve slots are controls 0–11 on every game the port binds today", () => {
	for (const gameType of ["bg2ee", "iwd2"]) {
		assert.deepEqual(
			bindAndRecord(gameType),
			[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 62, 63],
			`${gameType}: twelve slots, then the clock and the loot button`,
		);
	}
	// ABAR-IWD2-1: the iwd2 row is the documented gap — `ActionsWindow.py:22–24` shifts it by
	// six, and the page says so. Flip this case with the patch, not before it.
});

test("the clock and the loot button keep their own ids on both arms", () => {
	for (const gameType of ["bg2ee", "iwd2"]) {
		const ids = bindAndRecord(gameType);
		assert.deepEqual(ids.slice(-2), [62, 63], `${gameType}: ActionsWindow.py:124, :1323`);
		assert.equal(
			ids.filter((id) => id === 62).length,
			1,
			`${gameType}: the clock is asked for once`,
		);
	}
});
