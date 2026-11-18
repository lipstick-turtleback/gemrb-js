// SPDX-License-Identifier: GPL-2.0-or-later
// Host game-UI renderer: decode a CHU window (background MOS + Button/Label controls)
// into an offscreen canvas using the ported CHUImporter/Font/BAM/MOS pipeline. This is
// the view projection of the engine's GUI model (rule 5); the engine owns the controls.

import {
	ControlType,
	createWindowFromChu,
	extToType,
	loadBamFont,
	parseBam,
	parseChu,
	parseMos,
} from "@grb/engine";

async function bitmapFromRgba(rgba, w, h) {
	const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length);
	return createImageBitmap(new ImageData(clamped, w, h));
}

/** Render a CHU window's background + controls to a canvas (engine GUI model → view). */
export async function renderGuiWindow(eng, chuName, winIndex, compression) {
	const chuBytes = await eng.scheduler.getBytes(chuName, extToType("chu"));
	if (!chuBytes) return null;
	const chu = parseChu(chuBytes, chuName);
	const w = chu.windows[winIndex];
	if (!w) return null;

	// prefetch label strings + fonts so the sync getString/getFont seams resolve
	const labels = chu.controls.filter((c) => c.type === ControlType.LABEL);
	await Promise.all(labels.map((l) => eng.prefetchString?.(l.textStrRef).catch(() => {})));
	const fonts = new Map();
	for (const ref of new Set(labels.map((l) => l.font).filter(Boolean))) {
		const b = await eng.scheduler.getBytes(ref, extToType("bam")).catch(() => null);
		if (b) {
			const bam = await parseBam({ name: ref, bytes: b }, { compression });
			fonts.set(ref, loadBamFont(bam, ref));
		}
	}
	const win = createWindowFromChu(chu, winIndex, {
		getString: (r) => eng.getString(r),
		getFont: (ref) => fonts.get(ref) ?? null,
	});

	const canvas = document.createElement("canvas");
	canvas.width = w.width;
	canvas.height = w.height;
	const ctx = canvas.getContext("2d");

	if (w.backgroundMos) {
		const mb = await eng.scheduler.getBytes(w.backgroundMos, extToType("mos")).catch(() => null);
		if (mb) {
			try {
				const mos = await parseMos({ name: w.backgroundMos, bytes: mb }, { compression });
				const d = mos.decode();
				ctx.drawImage(await bitmapFromRgba(d.rgba, d.width, d.height), 0, 0);
			} catch {
				/* V2/PVRZ backgrounds not decoded yet */
			}
		}
	}

	const glyphCache = new Map();
	const glyphBitmap = async (font, chr) => {
		const key = `${font.LineHeight}:${chr}`;
		if (glyphCache.has(key)) return glyphCache.get(key);
		const g = font.getGlyph(chr);
		const bmp = g.pixels ? await bitmapFromRgba(g.pixels, g.size.w, g.size.h) : null;
		glyphCache.set(key, bmp);
		return bmp;
	};

	for (const ctrl of win.subViews) {
		const fx = ctrl.frame.x;
		const fy = ctrl.frame.y;
		if (ctrl.ControlType === ControlType.LABEL && ctrl.font) {
			let penX = fx;
			for (const ch of ctrl.text) {
				const g = ctrl.font.getGlyph(ch.charCodeAt(0));
				const bmp = await glyphBitmap(ctrl.font, ch.charCodeAt(0));
				if (bmp) ctx.drawImage(bmp, penX, fy + g.pos.y);
				penX += g.size.w;
			}
		} else if (ctrl.ControlType === ControlType.BUTTON && ctrl.images?.bam) {
			const b = await eng.scheduler.getBytes(ctrl.images.bam, extToType("bam")).catch(() => null);
			if (b) {
				try {
					const bam = await parseBam({ name: ctrl.images.bam, bytes: b }, { compression });
					const cyc = bam.cycles[ctrl.images.cycle] ?? bam.cycles[0];
					const d = bam.decodeFrame(cyc.firstFrame + (ctrl.images.unpressed ?? 0), null);
					ctx.drawImage(await bitmapFromRgba(d.rgba, d.w, d.h), fx + d.x, fy + d.y);
				} catch {
					/* missing button image */
				}
			}
		}
	}
	return canvas;
}
