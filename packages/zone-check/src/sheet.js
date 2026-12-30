// SPDX-License-Identifier: GPL-2.0-or-later
// A contact sheet of an install's zones: every zone's floor, shrunk into one grid, so a person
// can see at a glance that the whole game draws — port addition (rule 13, test tooling).
//
// The audit (`audit.js`) answers "did every zone load and draw" with numbers; a sheet answers
// "does it look right", which numbers cannot. Nothing here names a game: the zones come from
// the install's own KEY, the floors from the engine's own compositor.

import { composeAreaView } from "@gemrb-js/engine/core/Video/AreaView.js";
import { encodePng } from "@gemrb-js/formats";
import { QUIET_LOGGER } from "./audit.js";

/** The colour a cell is painted before its zone is drawn: a miss must read as a hole, not as art. */
export const EMPTY_CELL = Object.freeze([24, 24, 28, 255]);

/**
 * Where each zone's cell goes, in row-major order.
 *
 * Split from the drawing so the layout can be tested without an install (rule 21: the bounds
 * are proved by a test, not by looking at a picture).
 *
 * @param {number} count how many zones are to be placed
 * @param {{cols?: number, cell?: number, gap?: number}} [options]
 * @returns {{width: number, height: number, cols: number, rows: number, cell: number, gap: number,
 *   at: (index: number) => {x: number, y: number, width: number, height: number}}}
 */
export function layout(count, { cols = 8, cell = 192, gap = 2 } = {}) {
	const n = Math.max(0, Math.trunc(count));
	const side = Math.max(8, Math.trunc(cell));
	const columns = Math.max(1, Math.trunc(cols));
	const space = Math.max(0, Math.trunc(gap));
	const rows = Math.ceil(n / columns);
	return {
		width: Math.max(1, columns * side + (columns - 1) * space),
		height: Math.max(1, rows * side + Math.max(0, rows - 1) * space),
		cols: columns,
		rows,
		cell: side,
		gap: space,
		at: (index) => {
			const i = Math.max(0, Math.trunc(index));
			return {
				x: (i % columns) * (side + space),
				y: Math.floor(i / columns) * (side + space),
				width: side,
				height: side,
			};
		},
	};
}

/**
 * Paint a whole grid in the empty colour.
 *
 * @param {{width: number, height: number}} grid from `layout`
 * @param {ArrayLike<number>} [colour] RGBA of one pixel
 * @returns {Uint8Array} RGBA bytes, `width * height * 4`
 */
export function blankGrid(grid, colour = EMPTY_CELL) {
	const out = new Uint8Array(grid.width * grid.height * 4);
	for (let p = 0; p < out.length; p += 4) {
		out[p] = colour[0];
		out[p + 1] = colour[1];
		out[p + 2] = colour[2];
		out[p + 3] = colour[3];
	}
	return out;
}

/**
 * Draw one surface into one box of the sheet, keeping its shape and leaving the rest of the box
 * in the empty colour.
 *
 * Shrinking is a box average over the source area each destination pixel covers, so a 3840×2880
 * outdoor zone and a 640×448 cellar both fit the same cell and neither aliases into noise. The
 * source is only read: the caller drops it afterwards (rule 19 — a game's worth of floors at
 * once does not fit the cap).
 *
 * @param {Uint8Array} dst the sheet's RGBA bytes
 * @param {{width: number, height: number}} grid from `layout`
 * @param {{x: number, y: number, width: number, height: number}} box from `grid.at`
 * @param {{width: number, height: number, data: ArrayLike<number>|Uint8Array}|null} surface the zone's floor
 * @returns {boolean} whether anything was drawn
 */
export function drawInto(dst, grid, box, surface) {
	const sw = Math.trunc(surface?.width ?? 0);
	const sh = Math.trunc(surface?.height ?? 0);
	const src = surface?.data;
	if (!src || sw <= 0 || sh <= 0 || src.length < sw * sh * 4) return false;
	// the inner box the floor keeps: its own aspect ratio, centred in the cell
	const scale = Math.min(box.width / sw, box.height / sh);
	const w = Math.max(1, Math.min(box.width, Math.round(sw * scale)));
	const h = Math.max(1, Math.min(box.height, Math.round(sh * scale)));
	const left = box.x + Math.floor((box.width - w) / 2);
	const top = box.y + Math.floor((box.height - h) / 2);
	for (let y = 0; y < h; y++) {
		const y0 = Math.floor((y * sh) / h);
		const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / h));
		for (let x = 0; x < w; x++) {
			const x0 = Math.floor((x * sw) / w);
			const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / w));
			let r = 0;
			let g = 0;
			let b = 0;
			let n = 0;
			for (let sy = y0; sy < y1; sy++) {
				let p = (sy * sw + x0) * 4;
				for (let sx = x0; sx < x1; sx++, p += 4) {
					r += src[p];
					g += src[p + 1];
					b += src[p + 2];
					n++;
				}
			}
			const q = ((top + y) * grid.width + (left + x)) * 4;
			dst[q] = Math.round(r / n);
			dst[q + 1] = Math.round(g / n);
			dst[q + 2] = Math.round(b / n);
			dst[q + 3] = 255;
		}
	}
	return true;
}

/**
 * Compose every zone's floor and shrink the lot into one RGBA sheet.
 *
 * @param {object} options
 * @param {{scheduler: object}} options.engine the booted engine, only its scheduler is used
 * @param {string[]} options.refs the zones, in grid order
 * @param {number} [options.cols]
 * @param {number} [options.cell]
 * @param {object} [options.logger] where the engine's own lines go
 * @param {(ref: string, index: number, total: number) => void} [options.onZone] progress
 * @returns {Promise<{image: {width: number, height: number, rgba: Uint8Array}, grid: object,
 *   drawn: string[], missed: Array<{ref: string, why: string}>}>}
 */
export async function zoneSheet({
	engine,
	refs,
	cols = 8,
	cell = 192,
	logger = QUIET_LOGGER,
	onZone,
}) {
	const grid = layout(refs.length, { cols, cell });
	const rgba = blankGrid(grid);
	const drawn = [];
	const missed = [];
	for (const [index, ref] of refs.entries()) {
		const name = String(ref).toUpperCase();
		onZone?.(name, index, refs.length);
		let view = null;
		try {
			// one floor at a time: it is dropped before the next zone is composed (rule 19)
			view = await composeAreaView({ scheduler: engine.scheduler, name, logger });
		} catch (err) {
			// rule 12: the cell stays empty and the reason is named, with the zone it belongs to
			const why = err?.message ?? String(err);
			logger.warning("[zone-check] {}: the floor did not compose — {}", name, why);
			missed.push({ ref: name, why });
			continue;
		}
		if (drawInto(rgba, grid, grid.at(index), view.surface)) {
			drawn.push(name);
		} else {
			const why = "the floor composed to an empty surface";
			logger.warning("[zone-check] {}: {}", name, why);
			missed.push({ ref: name, why });
		}
		view = null;
	}
	return { image: { width: grid.width, height: grid.height, rgba }, grid, drawn, missed };
}

/**
 * The sheet as PNG bytes.
 *
 * @param {{image: {width: number, height: number, rgba: Uint8Array}}} sheet from `zoneSheet`
 * @param {{deflate?(bytes: Uint8Array): Promise<Uint8Array>}} [compression] the platform's deflate
 * @returns {Promise<Uint8Array>}
 */
export async function sheetPng(sheet, compression) {
	return encodePng(sheet.image, compression);
}

/**
 * The legend of the sheet: which zone is in which cell, in the order the grid was filled.
 *
 * @param {{grid: object, drawn: string[], missed: Array<{ref: string, why: string}>}} sheet
 * @param {string[]} refs the zones the sheet was asked for, in grid order
 * @returns {string} one line per row of the grid, then the misses
 */
export function sheetLegend(sheet, refs) {
	const { cols } = sheet.grid;
	const lines = [];
	const names = refs.map((ref) => String(ref).toUpperCase());
	for (let row = 0; row * cols < names.length; row++) {
		lines.push(`row ${row + 1}: ${names.slice(row * cols, (row + 1) * cols).join(" ")}`);
	}
	for (const miss of sheet.missed) lines.push(`missed ${miss.ref}: ${miss.why}`);
	return `${lines.join("\n")}\n`;
}
