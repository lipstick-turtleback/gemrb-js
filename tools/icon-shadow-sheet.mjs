/**
 * What is taken for the shadow of an item (apps/game/icon-shadow.js), on every icon of the game: run it after any change
 * to those rules and look. Each tile has the icon as it is, then without its shadow, on a light ground that shows
 * what was left.
 *
 *   npm run icons:shadows -- [--only found|none|all|left] [--page N] [--names ISW1H01,…] [--finder FILE.bin] [--out DIR]
 *
 * `left` shows those with the most dark pixels still at their lower right edge first; some of them are dark things.
 *
 * `--finder` takes the network of apps/game/shadow-network.js with these numbers in place of the rules.
 * Writes icon-shadows-<only>-<page>.png and the list of names in the order of the tiles.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseBamSync, SClassID } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { toRGBA } from "../apps/game/fine-frames.js";
import { findShadow, plausible } from "../apps/game/icon-shadow.js";
import { SLOTS } from "../apps/game/prepare-game.js";
import { markShadow, readFinder } from "../apps/game/shadow-network.js";
import { contentName } from "../apps/game/window-art.js";
import { encodePng, openHarness, parseArgs } from "./chu-harness.mjs";

const TILE = 68;
const ZOOM = 2;
const [ACROSS, DOWN] = [7, 13];

/** Each different picture of the items: `{ name, rgba, w, h }`. */
export const itemIcons = (engine) =>
	iconsOf(engine, SClassID.IE_ITM_CLASS_ID, (name) => {
		const item = engine.gameData.getItem(name, true);
		if (!item) return [];
		const refs = [item.ItemIcon, ...item.extHeaders.map(({ UseIcon }) => UseIcon)];
		engine.gameData.freeItem(item, name, true);
		return refs;
	});
/** Each different picture of the spells. */
export const spellIcons = (engine) =>
	iconsOf(engine, SClassID.IE_SPL_CLASS_ID, (name) => {
		const spell = engine.gameData.getSpell(name, true);
		if (!spell) return [];
		const refs = [
			spell.SpellbookIcon,
			...spell.ext_headers.map(({ memorisedIcon }) => memorisedIcon),
		];
		engine.gameData.freeSpell(spell, name, true);
		return refs;
	});

/** Each different sign on an empty slot or a small button. They are carved: dark at their upper left. */
export const slotSigns = (engine) =>
	iconsOf(engine, SClassID.IE_BAM_CLASS_ID, (name) => (SLOTS.test(name) ? [name] : []), 12);

/** Pictures 0 to `count` - 1 of all that `refsOf` names for the files of the `wanted` type. */
function iconsOf({ key, scheduler }, wanted, refsOf, count = 2) {
	const seen = new Set();
	const icons = [];
	for (const { type, resRef } of key.resources.values()) {
		if (type !== wanted) continue;
		for (const ref of refsOf(resRef).map((name) => name?.toUpperCase())) {
			if (!ref || seen.has(ref)) continue;
			seen.add(ref);
			const bytes = scheduler.getBytesSync(ref, SClassID.IE_BAM_CLASS_ID);
			const bam =
				bytes && parseBamSync({ name: ref, bytes }, { compression: nodeCompression, scheduler });
			const art = bam?.getAnimationFactory({ logger: console });
			for (let n = 0; n < count; n++) {
				const sprite = art?.getFrameWithoutCycle(n);
				if (!sprite?.pixels || sprite.format?.Bpp !== 1) continue; // no other kind has a shadow
				const { w, h } = sprite.Frame;
				const rgba = toRGBA(sprite, sprite.getPalette?.());
				if (!rgba || w > TILE * 1.5 || h > TILE * 1.5) continue;
				const content = contentName({ pixels: rgba, Frame: { w, h } });
				if (seen.has(content)) continue;
				seen.add(content);
				icons.push({ name: `${ref}#${n}`, rgba, w, h });
			}
		}
	}
	return icons;
}

export const GROUND = [150, 160, 175];
/** Lay `rgba` over the ground of tile `x0`, `y0`; pixels of `mask` are left out. */
function lay(sheet, width, { rgba, w, h }, mask, x0, y0) {
	const step = Math.max(1, w / TILE, h / TILE) / ZOOM;
	for (let y = 0; y < TILE * ZOOM; y++)
		for (let x = 0; x < TILE * ZOOM; x++) {
			const [sx, sy] = [Math.floor(x * step), Math.floor(y * step)];
			const i = sy * w + sx;
			const a = sx < w && sy < h && !mask?.[i] ? rgba[i * 4 + 3] / 255 : 0;
			const o = ((y0 + y) * width + x0 + x) * 4;
			for (let c = 0; c < 3; c++)
				sheet[o + c] = a ? rgba[i * 4 + c] * a + GROUND[c] * (1 - a) : GROUND[c];
			sheet[o + 3] = 255;
		}
}

/** How many pixels without a shadow are nearly black and have at most two such between them and the outside, to the right and below. */
function remains({ rgba, w, h, mask }) {
	const clear = (x, y) => {
		const i = y * w + x;
		return x >= w || y >= h || mask?.[i] || rgba[i * 4 + 3] < 128;
	};
	const dark = (x, y) => {
		const i = (y * w + x) * 4;
		return !clear(x, y) && Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 48;
	};
	let count = 0;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			let n = 0;
			while (n < 3 && dark(x + n, y + n)) n++;
			if (n && n < 3 && clear(x + n, y + n)) count++;
		}
	return count;
}

/** The network with the numbers of `path`, as the game uses it: `(icon) => mask`, or null without a shadow. */
export async function openFinder(path) {
	const file = await readFile(path);
	const finder = readFinder(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
	return ({ rgba, w, h }) => plausible(markShadow(finder, rgba, w, h), rgba, w, h);
}

async function main() {
	const args = parseArgs(process.argv.slice(2), {
		only: "all",
		page: "0",
		out: "grb-tmp/icon-shadows",
	});
	const { engine } = await openHarness();
	const names = args.names?.split(",");
	const maskOf = args.finder
		? await openFinder(args.finder)
		: ({ rgba, w, h }) => findShadow(rgba, w, h);
	const icons = itemIcons(engine)
		.map((icon) => ({ ...icon, mask: maskOf(icon) }))
		.filter(({ name, mask }) =>
			names
				? names.includes(name.split("#")[0])
				: ["all", "left"].includes(args.only) || !mask === (args.only === "none"),
		);
	if (args.only === "left") {
		const left = new Map(icons.map((icon) => [icon, remains(icon)]));
		icons.sort((a, b) => left.get(b) - left.get(a));
		console.log(
			`${[...left.values()].filter((n) => n > 12).length} icons with more than 12 such pixels`,
		);
	}
	const shown = icons.slice(args.page * ACROSS * DOWN, (Number(args.page) + 1) * ACROSS * DOWN);
	const [stepX, stepY] = [2 * TILE * ZOOM + 6, TILE * ZOOM + 4];
	const [width, height] = [ACROSS * stepX, Math.ceil(shown.length / ACROSS) * stepY];
	const sheet = new Uint8Array(width * height * 4).fill(255);
	for (const [n, icon] of shown.entries()) {
		const [x, y] = [(n % ACROSS) * stepX, Math.floor(n / ACROSS) * stepY];
		lay(sheet, width, icon, null, x, y);
		lay(sheet, width, icon, icon.mask, x + TILE * ZOOM, y);
	}
	await mkdir(args.out, { recursive: true });
	const file = resolve(args.out, `icon-shadows-${args.only}-${args.page}`);
	await writeFile(`${file}.png`, encodePng(sheet, width, height));
	const rows = [];
	for (let n = 0; n < shown.length; n += ACROSS)
		rows.push(
			shown
				.slice(n, n + ACROSS)
				.map(({ name }) => name)
				.join(" "),
		);
	await writeFile(`${file}.txt`, `${rows.join("\n")}\n`);
	console.log(`${icons.length} icons, ${shown.length} on ${file}.png`);
	process.exit(0);
}
if (import.meta.filename === process.argv[1]) await main();
