// What the figure in the inventory holds and wears, enlarged ahead by "Prepare pictures" (owner request 2026-12-25;
// packages/finer-pictures/docs/how-it-works.md § Prepared before the game). A weapon, shield or helmet brings the color of
// every material it shows, so it looks the same on everybody. The body has the colors of its owner, and is made when first shown.
// SPDX-License-Identifier: GPL-2.0-or-later

import { joinHalves } from "../drawing/window-art.js";
import { COST } from "./prepare-pictures.js";

/** The sizes of figures, by the letter in the names of their pictures (PDOLLS.2DA, SIZE). */
const SIZES = [..."SLMNH"];
/** What an effect's Parameter2 >> 4 colors (Actor::SetColor, Actor.cpp:8090-8118), and the pictures that are drawn with it. */
const WEAPON = 1;
const OFF_HAND = 2;
const HELMET = 3;
const PARTS = [
	{ colors: WEAPON, type: WEAPON, suffix: "INV" },
	{ colors: WEAPON, type: OFF_HAND, suffix: "OIN" }, // a second weapon (EffectQueue.cpp:2234-2258)
	{ colors: OFF_HAND, type: OFF_HAND, suffix: "INV" },
	{ colors: HELMET, type: HELMET, suffix: "INV" },
];
const SET_COLOR = 7; // the opcode, Color:SetPalette
const MATERIALS = 7;
/** Two people who share no color. */
const WEARERS = [1, 60].map((gradient) => [...Array(MATERIALS).fill(gradient * 0x01010101), 0]);

/** The seven colors of one who wears it, with those of the item in the byte of its part. */
export function colorsWith(wearer, effects, part) {
	const colors = [...wearer];
	const shift = 8 * part.type;
	for (const { Opcode, Parameter1: gradient, Parameter2: place } of effects) {
		const material = place & 15;
		if (Opcode !== SET_COLOR || place >> 4 !== part.colors || material >= MATERIALS) continue;
		colors[material] = ((colors[material] & ~(255 << shift)) | ((gradient & 255) << shift)) >>> 0;
	}
	return colors;
}

const sameLook = (one, other) => {
	const [a, b] = [one, other].map((sprite) => sprite.getPalette()?.colorData());
	const shown = new Set(one.pixels); // joined pictures are never packed
	return (
		!!a && !!b && [...shown].every((i) => [0, 1, 2, 3].every((c) => a[i * 4 + c] === b[i * 4 + c]))
	);
};

/**
 * One entry for each item that shows on a figure.
 * @param {object} engine `items`, their names; `getItem(name)`, `freeItem(item, name)`; `titleOf(item)`; `has(picture)`;
 *   `halves(picture, colors, type)`, the two halves the engine draws (GetPaperdollImage, CharAnimations.cpp:2988-3029)
 */
export function figures({ items, getItem, freeItem, titleOf, has, halves }) {
	const seen = new Set();
	const partsOf = (item) =>
		SIZES.flatMap((size) =>
			PARTS.map((part) => ({ part, picture: `WP${size}${item.AnimationType}${part.suffix}` })),
		).filter(({ part, picture }) => {
			const colored = item.equipping_features.some(
				({ Opcode, Parameter2 }) => Opcode === SET_COLOR && Parameter2 >> 4 === part.colors,
			);
			return colored && has(picture);
		});
	return items.map((name) => ({
		name,
		cost: COST.figure,
		title: null,
		sprites() {
			const item = getItem(name);
			if (!item) return [];
			this.title = titleOf(item);
			const out = [];
			for (const { part, picture } of item.AnimationType ? partsOf(item) : []) {
				const [colors, others] = WEARERS.map((wearer) =>
					colorsWith(wearer, item.equipping_features, part),
				);
				const key = `${picture} ${part.type} ${colors}`;
				if (seen.has(key)) continue;
				seen.add(key);
				const [whole, other] = [colors, others].map((all) => {
					const both = halves(picture, all, part.type);
					return both.length === 2 ? joinHalves(...both) : null;
				});
				if (whole && other && sameLook(whole, other)) out.push(whole);
			}
			freeItem(item, name);
			return out;
		},
	}));
}
