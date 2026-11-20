// SPDX-License-Identifier: GPL-2.0-or-later
// Host game-UI renderer: decode a CHU window (background MOS + Button/Label controls)
// into an offscreen canvas using the ported CHUImporter/Font/BAM/MOS pipeline. This is
// the view projection of the engine's GUI model (rule 5); the engine owns the controls.

import {
	ControlType,
	createWindowFromChu,
	extToType,
	LOG_LEVEL,
	loadBamFont,
	mainLogger,
	parseBam,
	parseChu,
	parseMos,
} from "@grb/engine";

/** Never skip missing GUI art silently: one warning per resource (specs/logging.md). */
const warnArt = (owner, what, err) =>
	mainLogger.once(
		`${owner}:${what}`,
		LOG_LEVEL.WARNING,
		owner,
		"{}{}",
		what,
		err ? `: ${err?.message ?? err}` : "",
	);

async function bitmapFromRgba(rgba, w, h) {
	const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length);
	return createImageBitmap(new ImageData(clamped, w, h));
}

/** Render a CHU window's background + controls to a canvas (engine GUI model → view). */
export async function renderGuiWindow(eng, chuName, winIndex, compression, services = {}) {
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
			const bam = await parseBam(
				{ name: ref, bytes: b },
				{ compression, scheduler: eng.scheduler },
			);
			fonts.set(ref, loadBamFont(bam, ref));
		} else warnArt("Font", `font BAM ${ref} missing (${chuName} window ${winIndex})`);
	}
	const win = createWindowFromChu(chu, winIndex, {
		getString: (r) => eng.getString(r),
		getFont: (ref) => fonts.get(ref) ?? null,
	});
	if (chuName === "GUIREC" && services.pc) fillRecordWindow(win, services.pc, services.IE);

	const canvas = document.createElement("canvas");
	canvas.width = w.width;
	canvas.height = w.height;
	const ctx = canvas.getContext("2d");

	// CHUImporter.cpp:404–420 loads the MOS only when the background flag is set.
	if (w.backgroundFlag === 1 && w.backgroundMos) {
		const mb = await eng.scheduler.getBytes(w.backgroundMos, extToType("mos")).catch(() => null);
		if (mb) {
			try {
				const mos = await parseMos(
					{ name: w.backgroundMos, bytes: mb },
					{ compression, scheduler: eng.scheduler },
				);
				const d = mos.decode();
				ctx.drawImage(await bitmapFromRgba(d.rgba, d.width, d.height), 0, 0);
			} catch (err) {
				warnArt("Window", `background MOS ${w.backgroundMos} not decodable`, err);
			}
		} else warnArt("Window", `background MOS ${w.backgroundMos} missing`);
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
					const bam = await parseBam(
						{ name: ctrl.images.bam, bytes: b },
						{ compression, scheduler: eng.scheduler },
					);
					const cyc = bam.cycles[ctrl.images.cycle] ?? bam.cycles[0];
					const d = bam.decodeFrame(cyc.firstFrame + (ctrl.images.unpressed ?? 0), null);
					ctx.drawImage(await bitmapFromRgba(d.rgba, d.w, d.h), fx + d.x, fy + d.y);
				} catch (err) {
					warnArt("Control", `button BAM ${ctrl.images.bam} not decodable`, err);
				}
			} else warnArt("Control", `button BAM ${ctrl.images.bam} missing`);
		}
	}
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
