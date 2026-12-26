/** Many small pictures on one, to look at. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { encodePng } from "../../tools/chu-harness.mjs";
import { GROUND } from "../../tools/icon-shadow-sheet.mjs";
import { SIDE } from "../examples/make-example.js";

const ZOOM = 2;
/** The dark line between two groups. */
const [LINE, INK] = [12, [40, 40, 40]];

/**
 * Writes a PNG. Each picture is shown once for every mask, without the pixels that the mask marks; null shows it as it is.
 * @param {{rgba: Uint8Array, w: number, h: number, masks: (Uint8Array|null)[]}[][]} groups each begins below a dark line
 * @param {number} [across] pictures in a row
 */
export async function writeSheet(path, groups, across = 5) {
	const columns = groups.flat()[0]?.masks.length ?? 1;
	const tile = SIDE * ZOOM;
	const [wide, high] = [columns * tile + 10, tile + 4];
	const rows = groups.map((group) => Math.ceil(group.length / across));
	const W = across * wide;
	const H = Math.max(
		1,
		rows.reduce((sum, count) => sum + count * high + LINE, -LINE),
	);
	const sheet = new Uint8Array(W * H * 4).fill(255);
	const paint = ({ rgba, w, h }, mask, left, top) => {
		for (let y = 0; y < tile; y++)
			for (let x = 0; x < tile; x++) {
				const [u, v] = [Math.floor(x / ZOOM), Math.floor(y / ZOOM)];
				const i = v * w + u;
				const isShown = u < w && v < h && !mask?.[i] && rgba[i * 4 + 3] >= 128;
				const color = isShown ? rgba.subarray(i * 4, i * 4 + 3) : GROUND;
				sheet.set(color, ((top + y) * W + left + x) * 4);
			}
	};
	let top = 0;
	for (const [g, group] of groups.entries()) {
		if (g) for (let i = (top - LINE) * W; i < top * W; i++) sheet.set(INK, i * 4);
		for (const [n, picture] of group.entries())
			for (const [column, mask] of picture.masks.entries())
				paint(
					picture,
					mask,
					(n % across) * wide + column * tile,
					top + Math.floor(n / across) * high,
				);
		top += rows[g] * high + LINE;
	}
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, encodePng(sheet, W, H));
}
