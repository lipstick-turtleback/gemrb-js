/**
 * Chooses the real icons to look at. Nobody marked their shadows, so no mistake can be counted; but where one is likely can be told: the
 * thing falls into more pieces without its shadow, the network is unsure, or it says something else than the rules.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { countParts } from "../examples/choose-icons.js";
import { difference } from "./changes.js";

/** Black things, thin things, and a few easy ones that must not get worse. */
const KNOWN = new Set([
	...["OHRICLK3", "OHRICLK4", "ICLCK11", "IHALB06", "IBLUN23", "IBDBLN16", "ISCALEB", "ISLNG01"],
	...["IMISC3E", "IHAMM10", "IHELM14", "IKEY21", "IMISC4R", "OHRIBLT2", "FAMIMP", "IDDUST01"],
	...["IDPLAT01", "IBOW01", "ISHLD01", "OHNIROB3", "OHHICLK", "OHNIAML1", "IBELTTY", "ICLCK31"],
	...["IBOW19B", "IMISC8G", "ISW1H01", "IPOTN08", "ISTAF19", "ICLCK28", "ICLCK17", "IBELTSH"],
	...["IXBOW08", "IHARM", "IGEM01", "IAMUL01"],
	// strings and cords that get lost, and shadows that stay, by the network of 2026-12-26
	...["IMISC3N", "IMISC3O", "OHNISL1", "IAMUL02", "IMISCBI", "IMISC85", "OHDISIG", "IMISC59"],
	...["OHDISMS1", "OHDISMS2", "OHDISMS3"],
]);
/** Icons in a group, and the pixels that a picture has to have: a few are nearly empty. */
const [MOST, PIXELS] = [50, 20];

/** How many pieces it falls into without what the network takes for shadow. */
function piecesMore({ w, h, rgba, mask }) {
	const there = (i) => rgba[i * 4 + 3] >= 128;
	return mask ? countParts(w, h, (i) => there(i) && !mask[i]) - countParts(w, h, there) : 0;
}
function disagreement({ rules, mask }) {
	const { more, less } = difference(rules, mask);
	return more + less;
}

const pixelsOf = (rgba) => rgba.reduce((sum, v, i) => sum + (i % 4 === 3 && v >= 128 ? 1 : 0), 0);

/**
 * Fills one group after the other, each icon into the first that wants it, those with the highest amount first.
 * @param {Record<string, {title: string, text: string, amountOf: (icon: object) => number, noteOf?: (amount: number) => string}>} groups
 */
function fill(icons, groups) {
	const taken = new Set(icons.filter(({ rgba }) => pixelsOf(rgba) < PIXELS));
	return Object.fromEntries(
		Object.entries(groups).map(([file, { title, text, amountOf, noteOf }]) => {
			const group = icons
				.filter((icon) => !taken.has(icon))
				.map((icon) => ({ icon, amount: amountOf(icon) }))
				.filter(({ amount }) => amount > 0)
				.sort((a, b) => b.amount - a.amount)
				.slice(0, MOST);
			for (const { icon } of group) taken.add(icon);
			const chosen = group.map(({ icon, amount }) => ({ ...icon, note: noteOf?.(amount) }));
			return [file, { title, text, icons: chosen }];
		}),
	);
}

const UNSURE = {
	amountOf: ({ unsure }) => unsure,
	noteOf: (amount) => `unsure of ${amount} pixels`,
};

/** @param {{name: string, w: number, h: number, rgba: Uint8Array, rules: Uint8Array|null, mask: Uint8Array|null, unsure: number}[]} icons */
export const chooseHardIcons = (icons) =>
	fill(icons, {
		"2-icons-known": {
			title: "Real icons that were hard before",
			text: "Always the same ones: black things, strings and cords, and a few easy ones that must not get worse.",
			amountOf: ({ name }) => (KNOWN.has(name.replace("#0", "")) ? 1 : 0),
		},
		"2-icons-in-pieces": {
			title: "Real icons that fall into more pieces",
			text: "Without its shadow the thing has more pieces than with it. Fine for a handful of seeds that only the shadow joined; a mistake when a string, a chain or a handle is gone.",
			amountOf: piecesMore,
			noteOf: (amount) => `${amount} more ${amount === 1 ? "piece" : "pieces"}`,
		},
		"2-icons-unsure": {
			title: "Real icons on which the network is least sure",
			text: "For many pixels it says neither a clear yes nor a clear no. Look for crumbs of shadow and for holes in the thing.",
			...UNSURE,
		},
		"2-icons-unlike-rules": {
			title: "Real icons on which network and rules differ most",
			text: "One of the two is wrong. On dark things it is most often the rules; on bright ones look twice.",
			amountOf: disagreement,
			noteOf: (amount) => `${amount} pixels differ`,
		},
	});

/** Stones and carved signs have no shadow, but dark edges that look like one; scrolls have one. */
export const chooseSpellsAndSigns = (icons) =>
	fill(icons, {
		"3-spells-with-shadow": {
			title: "Spells and signs on which the network finds a shadow",
			text: "Right for scrolls only. The stones behind spells and the carved signs have dark edges, but no shadow.",
			amountOf: ({ mask }) => (mask ? 1 : 0),
		},
		"3-spells-rules-only": {
			title: "Spells and signs on which only the rules find a shadow",
			text: "The network says there is none. That is right for all but scrolls.",
			amountOf: ({ rules }) => (rules ? 1 : 0),
		},
		"3-spells-unsure": {
			title: "Spells and signs on which the network is least sure",
			text: "It takes nothing away here, but it was close to it.",
			...UNSURE,
		},
		"3-spells-others": {
			title: "Other spells and signs",
			text: "Some of those on which it was sure: they have no shadow.",
			amountOf: () => 1,
		},
	});
