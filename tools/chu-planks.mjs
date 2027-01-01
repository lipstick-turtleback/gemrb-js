// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Measures the planks that the art of IWD:EE paints behind the titles and names of its windows, and writes their
 * middles for the profile of the game (PLANK-1). Wood is red in this art and stone is green, so a plank is the run of
 * red rows behind a label, down to the dark line along its edge.
 *
 * Usage: npm run mem:guard -- --limit 2G --label planks -- node --max-old-space-size=1024 tools/chu-planks.mjs
 */
import { writeFile } from "node:fs/promises";
import { parseChu } from "@gemrb-js/engine";
import { bootInstall, resolveInstall } from "@gemrb-js/zone-check/boot";

const OUT = new URL("../packages/game-profiles/src/iwdee-planks.js", import.meta.url);
const PACKS =
	"GUIJRNL GUIINV GUIREC GUIMG GUIPR GUIMAP GUIWMAP GUISTORE GUIOPT GUISAVE GUILOAD GUICG GUIMOVIE".split(
		" ",
	);
/** Labels on something else than a plank of their own: the armor class, a caption on a frame, a title over a second line. */
const SKIP = new Set(["GUIINV 2:56", "GUIINV 2:64", "GUIOPT 2:3", "GUICG 4:2"]);
const LABEL = 6;
/** The edge is darker than this part of the middle row of the plank, by brightness. */
const EDGE = 0.45;

const engine = await bootInstall(resolveInstall("Icewind Dale Enhanced Edition"));
const bytes = (pack) => engine.scheduler.getBytesSync(pack, 0x3ea);

function plankBehind(art, { x, y, width, height }) {
	const rowAt = (row) => {
		let seen = 0;
		let green = 0;
		let light = 0;
		for (let at = x + Math.trunc(width / 10); at < x + width * 0.9; at += 3) {
			const pixel = art.getPixel({ x: at, y: row });
			if (!pixel) continue;
			seen++;
			light += pixel.r;
			green += pixel.g;
		}
		return { red: light > green * 1.2, light: seen ? light / seen : 0 };
	};
	const inside = Array.from({ length: height }, (_, at) => rowAt(y + at))
		.filter((row) => row.red)
		.map((row) => row.light)
		.sort((a, b) => a - b);
	const edge = inside[inside.length >> 1] * EDGE;
	const wood = (row) => {
		const { red, light } = rowAt(row);
		return red && light >= edge;
	};
	let top = Math.trunc(y + height / 2);
	let bottom = top;
	if (!wood(top) && !wood(++bottom)) return null;
	// The grain has dark lines of one row; the edge is darker than that.
	while (top > 0 && (wood(top - 1) || (top > 1 && wood(top - 2)))) top--;
	while (bottom < art.Frame.h - 1 && (wood(bottom + 1) || wood(bottom + 2))) bottom++;
	const size = bottom - top + 1;
	return size < 16 || size > 64 ? null : (top + bottom + 1) / 2;
}

const planks = {};
for (const pack of PACKS) {
	const found = bytes(pack);
	if (!found) continue;
	const chu = parseChu(found, pack);
	for (const window of chu.windows) {
		const art = window.backgroundMos && engine.cache.peekMosSprite(window.backgroundMos);
		if (!art) continue;
		const from = window.firstControlIndex;
		for (const control of chu.controls.slice(from, from + window.controlCount)) {
			if (control.type !== LABEL) continue;
			const id = control.controlId === 0x0fffffff ? -1 : control.controlId - 0x10000000;
			const at = `${window.windowId}:${id}`;
			if (id < -1 || SKIP.has(`${pack} ${at}`)) continue;
			const middle = plankBehind(art, control);
			// The file is never further off than this; another middle is that of something else in the art.
			if (middle == null || Math.abs(middle - control.y - control.height / 2) > 4) continue;
			planks[pack] ??= {};
			planks[pack][at] = middle;
			console.log(pack, at, "plank", middle, "label", control.y + control.height / 2);
		}
	}
}
await writeFile(
	OUT,
	`// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: written by tools/chu-planks.mjs, do not edit. The middles of the planks behind the titles and names of IWD:EE (PLANK-1).
/** Window file → "window:label" → y of the middle of its plank, in the window. */
export const PLANKS_IWDEE = Object.freeze(${JSON.stringify(planks, null, "\t")});
`,
);
process.exit(0);
