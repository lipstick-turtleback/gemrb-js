// SPDX-License-Identifier: GPL-2.0-or-later
// Host game-UI renderer: decode a CHU window (background MOS and controls)
// into an offscreen canvas using the ported CHUImporter/Font/BAM/MOS pipeline. This is
// the view projection of the engine's GUI model (rule 5); the engine owns the controls.

import {
	ControlType,
	createWindowFromChu,
	extToType,
	Point,
	parseChu,
	Region,
	ScrollView,
} from "@grb/engine";
import { createCanvasVideo } from "@grb/platform-web/canvas-video";

async function bitmapFromRgba(rgba, w, h) {
	const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length);
	return createImageBitmap(new ImageData(clamped, w, h));
}

/** Render a CHU window's background + controls to a canvas (engine GUI model → view). */
export async function renderGuiWindow(eng, chuName, winIndex, services = {}) {
	const chuBytes = await eng.scheduler.getBytes(chuName, extToType("chu"));
	if (!chuBytes) return null;
	const chu = parseChu(chuBytes, chuName);
	const w = chu.windows[winIndex];
	if (!w) return null;

	// The TLK string service may be asynchronous. BAM fonts are loaded on lookup.
	const controls = chu.controls.slice(w.firstControlIndex, w.firstControlIndex + w.controlCount);
	const labels = controls.filter((c) => c.type === ControlType.LABEL);
	await Promise.all(labels.map((l) => eng.prefetchString?.(l.textStrRef).catch(() => {})));
	const hasFeature = eng.gameData.services.hasFeature;
	const win = createWindowFromChu(chu, winIndex, {
		getString: (r) => eng.getString(r),
		getFont: eng.cache.peekBamFont,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		hasFeature,
	});
	if (chuName === "GUIREC" && services.pc) fillRecordWindow(win, services.pc, services.IE);

	const canvas = document.createElement("canvas");
	canvas.width = w.width;
	canvas.height = w.height;
	const video = createCanvasVideo(canvas);
	const ctx = canvas.getContext("2d");

	win.drawBackground(video, new Region(0, 0, canvas.width, canvas.height));

	const glyphCache = new WeakMap();
	const glyphBitmap = async (glyph) => {
		if (glyphCache.has(glyph)) return glyphCache.get(glyph);
		const { pixels, size } = glyph;
		const bmp =
			pixels && size.w > 0 && size.h > 0 ? await bitmapFromRgba(pixels, size.w, size.h) : null;
		glyphCache.set(glyph, bmp);
		return bmp;
	};

	const drawView = async (ctrl) => {
		if (!ctrl.isVisible()) return;
		const origin = ctrl.convertPointToWindow(new Point());
		const frame = new Region(origin, ctrl.frame.size);
		ctrl.drawBackground(video, frame);
		if (ctrl.ControlType === ControlType.LABEL && ctrl.font) {
			let penX = frame.x;
			for (const ch of ctrl.text) {
				const glyph = ctrl.font.getGlyph(ch.charCodeAt(0));
				const bitmap = await glyphBitmap(glyph);
				if (bitmap) ctx.drawImage(bitmap, penX, frame.y + glyph.pos.y);
				penX += glyph.size.w;
			}
		} else if (ctrl.ControlType === ControlType.BUTTON) {
			ctrl.drawImage(video, { frame, hasFeature });
		} else if (
			ctrl.ControlType === ControlType.SLIDER ||
			ctrl.ControlType === ControlType.SCROLLBAR
		) {
			ctrl.drawImage(video, { frame });
		}

		for (const child of ctrl.subViews) {
			if (ctrl instanceof ScrollView && child === ctrl.contentView) {
				// ScrollView.cpp:65–84 clips the content separately from its scrollbar.
				const clip = ctrl.contentRegion();
				ctx.save();
				ctx.beginPath();
				ctx.rect(frame.x + clip.x, frame.y + clip.y, clip.w, clip.h);
				ctx.clip();
				try {
					await drawView(child);
				} finally {
					ctx.restore();
				}
			} else {
				await drawView(child);
			}
		}
	};
	for (const view of win.subViews) await drawView(view);
	return canvas;
}

/** GUIREC.py UpdateRecordsWindow control IDs (0x10000000 + offset). */
const REC_IDS = {
	name: 0x1000000e,
	hp: 0x10000029,
	maxhp: 0x1000002a,
	str: 0x1000002f,
	dex: 0x10000009,
	con: 0x1000000a,
	int: 0x1000000b,
	wis: 0x1000000c,
	chr: 0x1000000d,
	class: 0x10000030,
	race: 0x1000000f,
	align: 0x10000010,
	sex: 0x10000011,
};

/** Fill the record window's dynamic labels from the engine actor (GUIREC.py projection). */
export function fillRecordWindow(win, pc, IE) {
	const byId = new Map(win.subViews.map((c) => [c.controlId, c]));
	const set = (id, txt) => {
		const c = byId.get(id);
		if (c?.setText) c.setText(String(txt));
	};
	const stat = (i) => pc.getStat(i);
	set(REC_IDS.name, pc.getName?.() || pc.getScriptName?.() || "");
	set(REC_IDS.hp, stat(IE.IE_HITPOINTS));
	set(REC_IDS.maxhp, stat(IE.IE_MAXHITPOINTS));
	const str = stat(IE.IE_STR);
	const strx = stat(IE.IE_STREXTRA);
	set(REC_IDS.str, strx > 0 && str === 18 ? `${str}/${String(strx % 100).padStart(2, "0")}` : str);
	set(REC_IDS.dex, stat(IE.IE_DEX));
	set(REC_IDS.con, stat(IE.IE_CON));
	set(REC_IDS.int, stat(IE.IE_INT));
	set(REC_IDS.wis, stat(IE.IE_WIS));
	set(REC_IDS.chr, stat(IE.IE_CHR));
	set(REC_IDS.sex, stat(IE.IE_SEX) === 1 ? "Male" : "Female");
}
