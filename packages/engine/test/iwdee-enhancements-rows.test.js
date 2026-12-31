// SPDX-FileCopyrightText: 2026 Contributors to the GemRB.js project
//
// SPDX-License-Identifier: GPL-2.0-or-later

// The IWD:EE Enhancements page keeps all eight rows (GUIOPTExtra.py:19–31, :300–368).
//
// IWD:EE is not IsIWD1 (`GameCheck.py:79–82` covers classic `iwd`/`how`), so GUIOPTExtra's
// `else` branch gives row 8 the shipped pair of GUIOPT window 10 — checkbox 26 and caption 27 —
// and upstream keeps both (`DeleteControlsFrom(28)` sweeps only from 28). The page is drawn in
// two columns over that same autopause window, so the profile has to place all eight rows: while
// it placed seven, the re-laid sixth row landed on the untouched eighth caption and the picture
// (`iwdee-enhancements`) showed "Dim dialog replies already picked" printed over
// "Remember already identified items" (IWDEEROW-1, 2026-12-31).

import assert from "node:assert/strict";
import test from "node:test";
import { iwdee } from "@gemrb-js/game-profiles/iwdee.js";

/** The rows of a page as rectangles, with the ids that own them. */
const rects = (page) =>
	(iwdee.places?.[page] ?? []).map(([id, x, y, w, h]) => ({
		id,
		x,
		y,
		w: w ?? 0,
		h: h ?? 0,
	}));

const overlap = (a, b) =>
	Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0 &&
	Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0;

test("the enhancements page places all eight rows, including the shipped 26/27 pair", () => {
	const places = iwdee.places?.enhancements ?? [];
	const ids = new Set(places.map(([id]) => id));
	for (const box of [1, 2, 3, 4, 5, 13, 25, 26])
		assert.ok(ids.has(box), `check box ${box} has no place`);
	for (const caption of [17, 18, 19, 20, 21, 22, 24, 27])
		assert.ok(ids.has(caption), `caption ${caption} has no place`);
	// Its checkbox and caption are placed together: 26 at the right column, 27 under it.
	const box26 = places.find(([id]) => id === 26);
	const caption27 = places.find(([id]) => id === 27);
	assert.deepEqual(box26.slice(1), [743, 345, 32, 32]);
	assert.deepEqual(caption27.slice(1), [439, 335, 292, 52]);
});

test("no two rows of the enhancements page overlap", () => {
	const all = rects("enhancements");
	assert.equal(all.length, 24, "eight rows of box, caption and shadow caption");
	for (let i = 0; i < all.length; i++) {
		for (let j = i + 1; j < all.length; j++) {
			const [a, b] = [all[i], all[j]];
			// A caption and its shadow carry one frame on purpose (the EE outline), and the
			// profile names both: skip the pair whose rectangles are identical.
			const shadow = a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
			if (shadow) continue;
			assert.ok(!overlap(a, b), `${a.id} and ${b.id} overlap`);
		}
	}
});
