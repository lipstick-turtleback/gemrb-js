// SPDX-License-Identifier: GPL-2.0-or-later
// PAGETEXT-1: a text to read is in larger letters where its box has the room for it.
import assert from "node:assert/strict";
import test from "node:test";
import { profileFor } from "@gemrb-js/game-profiles";
import { CHU_CONTROL, createWindowFromChu } from "../src/plugins/CHUImporter/CHUImporter.js";

const fonts = { NORMAL: { LineHeight: 14 }, LABEL: { LineHeight: 17 } };

/** The font of a control of this size, in the window of a game. */
function fontOf(gameType, type, width, height) {
	const control = { controlId: 0, type, x: 0, y: 0, width, height };
	const named = type === CHU_CONTROL.TEXTEDIT ? { font: "NORMAL" } : { fontMain: "NORMAL" };
	const window = { windowId: 0, x: 0, y: 0, width: 800, height: 600 };
	const chu = {
		name: "PACK",
		windows: [{ ...window, firstControlIndex: 0, controlCount: 1 }],
		controls: [{ ...control, ...named, scrollbarId: 0xffff }],
	};
	const services = { gameType, getFont: (name) => fonts[name] ?? null };
	return createWindowFromChu(chu, 0, services).getControl(0).font;
}

for (const type of [CHU_CONTROL.TEXTAREA, CHU_CONTROL.TEXTEDIT])
	test(`a page of text is in larger letters, a small box is not (control ${type})`, () => {
		for (const game of ["bgee", "bg2ee", "iwdee"]) {
			const { width, height } = profileFor(game).pageFont;
			assert.equal(fontOf(game, type, width, height), fonts.LABEL, game);
			assert.equal(fontOf(game, type, width - 1, height), fonts.NORMAL, game);
			assert.equal(fontOf(game, type, width, height - 1), fonts.NORMAL, game);
		}
		assert.equal(fontOf("bg2", type, 600, 400), fonts.NORMAL, "a classic game");
	});
