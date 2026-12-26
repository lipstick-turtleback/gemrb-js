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

/** Fills one group after the other, each icon into the first that wants it, those with the highest amount first. */
function groupBy(icons, amounts) {
	const taken = new Set(icons.filter(({ rgba }) => pixelsOf(rgba) < PIXELS));
	return Object.fromEntries(
		Object.entries(amounts).map(([name, amountOf]) => {
			const group = icons
				.filter((icon) => !taken.has(icon))
				.map((icon) => ({ icon, amount: amountOf(icon) }))
				.filter(({ amount }) => amount > 0)
				.sort((a, b) => b.amount - a.amount)
				.slice(0, MOST)
				.map(({ icon }) => icon);
			for (const icon of group) taken.add(icon);
			return [name, group];
		}),
	);
}

/** @param {{name: string, w: number, h: number, rgba: Uint8Array, rules: Uint8Array|null, mask: Uint8Array|null, unsure: number}[]} icons */
export const chooseHardIcons = (icons) =>
	groupBy(icons, {
		"that were hard before": ({ name }) => (KNOWN.has(name.replace("#0", "")) ? 1 : 0),
		"that fall into more pieces: strings, chains and handles may be lost": piecesMore,
		"on which the network is least sure": ({ unsure }) => unsure,
		"on which it differs most from the rules": disagreement,
	});

/** Stones and carved signs have no shadow, but dark edges that look like one; scrolls have one. */
export const chooseSpellsAndSigns = (icons) =>
	groupBy(icons, {
		"with a shadow, by the network: right for scrolls only": ({ mask }) => (mask ? 1 : 0),
		"with a shadow by the rules, but not by the network": ({ rules }) => (rules ? 1 : 0),
		"on which the network is least sure": ({ unsure }) => unsure,
		"others, all without a shadow": () => 1,
	});
