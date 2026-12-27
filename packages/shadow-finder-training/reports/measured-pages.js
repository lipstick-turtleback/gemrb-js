/** The pictures of `measure`: the marks, the worst mistakes on made examples, and the real icons to look at. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { iconPage, safe, VIEWS } from "./labeled-pictures.js";

const { asItIs, without, marked } = VIEWS;

/** The rows of the marks, as `measure` names them. */
const MARKS = {
	all: ["Ordinary items", "the four rows below together; compare this one with older marks"],
	bright: ["– bright things", "easy: the shadow is much darker"],
	dark: ["– dark things", ""],
	"nearly black": ["– nearly black things", "hard: thing and shadow have one color"],
	"without a shadow": ["– without a shadow", "nothing may be taken away"],
	"to the left": ["Shadow to the left", "rare in the games"],
	drawn: ["Drawn, group 1", "thin, dark, in pieces, gems"],
	threads: ["Drawn, group 2", "on threads: chains, cords, bowstrings"],
	openwork: ["Drawn, group 3", "with openings: harps, webs, cages"],
	models: ["Drawn, group 4", "small models with light on them"],
};
const COLUMNS = {
	"shadow left": "shadow left",
	"thing lost": "thing lost",
	"nearly perfect": "nearly perfect",
};

/** What the finders are called over the columns. */
const HEADS = { "in the game": "network in the game", new: "new network" };

/**
 * @param {Map<string, {row: () => object}>} table the marks, by "<row>, <finder>"
 * @param {string[]} finders their names
 */
export function marksPage(table, finders) {
	const rowsOf = (group) => finders.map((finder) => table.get(`${group}, ${finder}`)?.row());
	const heads = finders
		.map((one) => `<th colspan="3" class="first top">${safe(HEADS[one] ?? one)}</th>`)
		.join("");
	const kinds = finders
		.map(() =>
			Object.values(COLUMNS)
				.map((one, i) => `<th class="${i ? "" : "first"}"><small>${one}</small></th>`)
				.join(""),
		)
		.join("");
	const body = Object.entries(MARKS).map(([group, [title, text]]) => {
		const rows = rowsOf(group);
		if (!rows[0]) return "";
		const cells = rows.flatMap((row) =>
			Object.keys(COLUMNS).map((column, i) => {
				const values = rows.map((one) => Number.parseFloat(one[column]));
				const best = column === "nearly perfect" ? Math.max(...values) : Math.min(...values);
				const isBest = Number.parseFloat(row[column]) === best;
				return `<td class="${i ? "" : "first"}">${isBest ? `<b class="good">${row[column]}</b>` : row[column]}</td>`;
			}),
		);
		return `<tr><td>${title} <small>${rows[0].examples} examples${text && `; ${text}`}</small></td>${cells.join("")}</tr>`;
	});
	return `<h1>How good is it?</h1>
		<p>Measured on examples made for the test, where the right answer is known for every pixel. The best of each row is green.</p>
		<p><b>Shadow left</b>: the share of the shadow that is still there; less is better.
		<b>Thing lost</b>: the share of the thing that was taken away with it; less is better.
		<b>Nearly perfect</b>: the share of pictures with at most one wrong pixel in a hundred; more is better.</p>
		<table><thead><tr><th></th>${heads}</tr><tr><th></th>${kinds}</tr></thead><tbody>${body.join("")}</tbody></table>
		<p><b>The other pictures here.</b> <b>1-made-…</b>: the worst mistakes on such examples.
		<b>2-icons-…</b>: real icons on which a mistake is likely. <b>3-spells-…</b>: pictures of spells and signs.</p>`;
}

/** The made examples with the most wrong pixels. */
const [WORST, PERCENT] = [30, (part, all) => `${Math.round((100 * part) / Math.max(1, all))}%`];
const MADE = {
	recolored: ["made-items", "ordinary items"],
	drawn: ["made-drawn-1", "drawn things, group 1: thin, dark, in pieces, gems"],
	threads: ["made-drawn-2", "drawn things, group 2: on threads"],
	openwork: ["made-drawn-3", "drawn things, group 3: with openings"],
	models: ["made-drawn-4", "drawn things, group 4: small models"],
	left: ["made-left", "shadows that fall to the left"],
};

/** Which pixels are wrong: shadow that is left, and parts of the thing that are lost. */
export function mistakesOf({ rgba, label }, mask) {
	const [left, lost] = [new Uint8Array(label.length), new Uint8Array(label.length)];
	const count = { left: 0, lost: 0, shadow: 0, thing: 0 };
	for (let i = 0; i < label.length; i++) {
		if (!rgba[i * 4 + 3]) continue;
		count[label[i] ? "shadow" : "thing"]++;
		if (label[i] && !mask?.[i]) count.left += left[i] = 1;
		if (!label[i] && mask?.[i]) count.lost += lost[i] = 1;
	}
	return { left, lost, count };
}

/** @param {{kind: string, rgba: Uint8Array, label: Uint8Array, mask: Uint8Array|null}[]} examples with the answer of the network */
export function madePages(examples) {
	const pages = Object.entries(MADE).map(([kind, [file, title]]) => {
		const all = examples.filter((one) => one.kind === kind);
		const wrong = all
			.map((one) => ({ one, ...mistakesOf(one, one.mask) }))
			.filter(({ count }) => count.left + count.lost)
			.sort((a, b) => b.count.left + b.count.lost - a.count.left - a.count.lost)
			.slice(0, WORST);
		if (!wrong.length) return [`1-${file}`, null];
		const rows = wrong.map(({ one, left, lost, count }, n) => ({
			icon: { ...one, name: `${n + 1}.` },
			note: `${PERCENT(count.left, count.shadow)} of the shadow left, ${PERCENT(count.lost, count.thing)} of the thing lost`,
			views: [asItIs(), without(one.label), without(one.mask), marked(left, lost)],
		}));
		const text = `The ${rows.length} with the most wrong pixels of ${all.length}, the worst first. A script made them, so the right answer is known.
			In the last picture of each, <b class="bad">red</b> is shadow that was left and <b class="lost">blue</b> is a part of the thing that was lost.
			A kind of thing that is here again and again is worth more examples.`;
		return [
			`1-${file}`,
			iconPage({
				title: `Worst mistakes: ${title}`,
				text,
				rows,
				columns: ["the example", "right answer", "by the network", "its mistakes"],
			}),
		];
	});
	return Object.fromEntries(pages);
}

/** @param {Record<string, {title: string, text: string, icons: object[]}>} groups as hard-icons.js chooses them */
export function realPages(groups) {
	const pages = Object.entries(groups).map(([file, { title, text, icons }]) => {
		if (!icons.length) return [file, null];
		const rows = icons.map(({ note, ...icon }) => ({
			icon,
			note,
			views: [asItIs(), without(icon.rules), without(icon.mask), marked(icon.mask)],
		}));
		const more = `Nobody marked these shadows, so one has to look. <b class="bad">Red</b> is what the network takes for shadow.`;
		return [
			file,
			iconPage({
				title,
				text: `${text} ${more}`,
				rows,
				columns: ["as it is", "by the rules", "by the network", "taken away"],
			}),
		];
	});
	return Object.fromEntries(pages);
}
