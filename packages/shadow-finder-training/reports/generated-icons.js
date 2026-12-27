/** Pages of icons that scripts draw, each without its shadow and with it. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { drawKind, inWords, SCRIPTS } from "../examples/draw-kind.js";
import { createRandom } from "../examples/random.js";
import { VIEWS } from "./labeled-pictures.js";
import { numberedPages } from "./numbered-pages.js";

const KINDS = SCRIPTS.flatMap((script) => script.kinds.map((kind) => ({ script, kind })));

/** An icon of any kind, always with a shadow. The same number always gives the same one. */
export function generatedIcon(number) {
	const random = createRandom();
	random.start(-number - 1); // not the numbers that draw it, or a kind would always begin with the same ones
	const { script, kind } = KINDS[random.whole(0, KINDS.length - 1)];
	return { ...drawKind(script, kind, number, true), name: inWords(kind) };
}

/** @returns {Record<string, string>} the pages, for `writePages` */
export function generatedPages(count, first) {
	const icons = Array.from({ length: count }, (_, n) => {
		const icon = generatedIcon(first + n);
		return { icon, name: icon.name, views: [VIEWS.without(icon.label), VIEWS.asItIs()] };
	});
	const text = `${KINDS.length} kinds of things, drawn by scripts: each without a shadow, then with one. Kind, shape, size, turn, colors and shadow are left to chance.
		In the training one in five has no shadow; here all have one. The same pages again: <b>--count ${count} --first ${first}</b>`;
	return numberedPages("page", { title: "Generated icons", text, icons });
}
