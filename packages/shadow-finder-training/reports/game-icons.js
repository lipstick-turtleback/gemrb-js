/** All icons of the games, each marked as one with a shadow or without: pages to look through, and a table. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { findShadow } from "@gemrb-js/shadow-finder";
import { sizeOf } from "./changes.js";
import { VIEWS } from "./labeled-pictures.js";
import { numberedPages } from "./numbered-pages.js";
import { runNetworks } from "./run-networks.js";

const KINDS = { items: "item", spells: "spell", signs: "sign" };

const isEmpty = ({ rgba }) => !rgba.some((v, i) => i % 4 === 3 && v >= 128);
const lookOf = ({ w, h, rgba }) => `${w}x${h}:${Buffer.from(rgba).toString("base64")}`;

/**
 * @param {import("../examples/icon-file.js").GameIcons[]} games
 * @param {string} network the file of the one that decides
 * @returns {Promise<{game: string, kind: string, icon: object, mask: Uint8Array|null, marks: Uint8Array, rules: Uint8Array|null, isEmpty: boolean, sameAs?: object}[]>}
 *   every icon. `mask` is what the game takes away, `marks` what the network marked before its check, `rules` what the rules alone find.
 *   `sameAs` is the one before it with the same picture
 */
export async function markIcons(games, network) {
	const all = games.flatMap((game) =>
		Object.entries(KINDS).flatMap(([list, kind]) =>
			game[list].map((icon) => ({ game: game.name, kind, icon })),
		),
	);
	const looks = new Map();
	for (const one of all) {
		const look = lookOf(one.icon);
		if (looks.has(look)) one.sameAs = looks.get(look);
		else looks.set(look, one);
	}
	const own = [...looks.values()];
	const answers = await runNetworks(
		[network],
		own.map(({ icon }) => icon),
	);
	for (const [n, one] of own.entries()) {
		const { w, h, rgba } = one.icon;
		one.isEmpty = isEmpty(one.icon);
		const { mask, marks } = answers[n][0];
		one.mask = sizeOf(mask) ? mask : null;
		one.marks = marks;
		one.rules = findShadow(rgba, w, h);
	}
	return all.map((one) => {
		const { mask, marks, rules, isEmpty } = one.sameAs ?? one;
		return { ...one, mask, marks, rules, isEmpty };
	});
}

/** From this share of the picture on, what the network marked and the check refused may well be a shadow. */
const LARGE = 0.2;

/** Whether it needs a look: the rules say otherwise, or the network found a large shadow that its check did not believe. */
export function isDoubtful({ icon, mask, rules, marks }) {
	const there = icon.rgba.reduce((sum, v, i) => sum + (i % 4 === 3 && v >= 128 ? 1 : 0), 0);
	return !mask !== !rules || (!mask && sizeOf(marks) >= there * LARGE);
}

/** The name of a folder: letters, digits and dashes. */
export const folderOf = (game) =>
	game
		.toLowerCase()
		.replace(/'/g, "")
		.replace(/[^a-z0-9]+/g, "-");

/**
 * The pages of one game: icons with a shadow, icons without, and those in doubt. A picture that is there twice, in this game or one before
 * it, is shown once.
 * @returns {Record<string, string>} for `writePages`
 */
export function gamePages(marked, game) {
	const own = marked.filter((one) => one.game === game && !one.sameAs && !one.isEmpty);
	const sure = own.filter((one) => !isDoubtful(one));
	const pagesOf = (name, title, text, list, noteOf, viewsOf) =>
		numberedPages(name, {
			title: `${game}, ${title}`,
			text,
			icons: list.map((one) => ({
				icon: one.icon,
				name: one.icon.name,
				note: `${one.kind}, ${noteOf(one)}`,
				views: viewsOf(one),
			})),
		});
	const answer = ({ mask, marks, rules }) =>
		`network: ${mask ? "shadow" : sizeOf(marks) ? "not sure enough" : "none"}, rules: ${rules ? "shadow" : "none"}`;
	return {
		...pagesOf(
			"with-shadow",
			"with a shadow",
			`Network and rules both find one. What the game takes away is <b class="bad">red</b>.`,
			sure.filter(({ mask }) => mask),
			() => "shadow",
			({ mask }) => [VIEWS.asItIs(), VIEWS.marked(mask)],
		),
		...pagesOf(
			"without-shadow",
			"without a shadow",
			"Neither network nor rules find one. Look for a dark copy of the thing at its lower right.",
			sure.filter(({ mask }) => !mask),
			() => "no shadow",
			() => [VIEWS.asItIs()],
		),
		...pagesOf(
			"in-doubt",
			"in doubt",
			`Network and rules disagree, or the network's answer was not believed. Each as it is, then in <b class="bad">red</b> what the network marks, then what the rules mark. Only where it says "network: shadow" does the game take it away.`,
			own.filter(isDoubtful),
			answer,
			({ mask, marks, rules }) => [
				VIEWS.asItIs(),
				VIEWS.marked(mask ?? marks),
				VIEWS.marked(rules),
			],
		),
	};
}

const cell = (value) => `"${String(value).replaceAll('"', '""')}"`;
const answer = (mask) => (mask ? "yes" : "no");

/** Every icon in a line, also those that are there twice. */
export function iconTable(marked) {
	const head =
		"game,kind,icon,width,height,shadow,shadow pixels,shadow by the rules,in doubt,same picture as";
	const lines = marked.map((one) => {
		const { game, kind, icon, mask, rules, isEmpty, sameAs } = one;
		return [
			game,
			kind,
			icon.name,
			icon.w,
			icon.h,
			isEmpty ? "empty picture" : answer(mask),
			sizeOf(mask),
			answer(rules),
			answer(!isEmpty && isDoubtful(one)),
			sameAs ? `${sameAs.game}: ${sameAs.icon.name}` : "",
		]
			.map(cell)
			.join(",");
	});
	return `${[head, ...lines].join("\n")}\n`;
}
