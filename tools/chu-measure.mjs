// SPDX-License-Identifier: GPL-2.0-or-later
// Measure every element of a window as it is drawn: text that does not fit, elements that leave
// the window, buttons whose picture and frame differ, and buttons that cover each other. It reads
// the engine's own drawing (Font::Print returns how many letters it placed), so nothing is guessed.
import { Button, Font, Label, Point } from "@gemrb-js/engine";

/**
 * Watch the engine's classes and return the measuring function. It stands on its own, so that the
 * release check can run it inside the game's page.
 */
export function createMeasure({ Button, Font, Label, Point }) {
	/** Smallest overlap, in pixels a side, that counts: neighbours of one pixel are the art's own. */
	const TOUCH = 3;

	const prints = [];
	let owner = null;
	let recording = false;
	for (const Class of [Label, Button]) {
		const draw = Class.prototype.drawSelf;
		Class.prototype.drawSelf = function (...args) {
			const before = owner;
			owner = this;
			try {
				return draw.apply(this, args);
			} finally {
				owner = before;
			}
		};
	}
	const print = Font.prototype.print;
	Font.prototype.print = function (rgn, text, alignment, ...rest) {
		const drawn = print.call(this, rgn, text, alignment, ...rest);
		if (recording && owner)
			prints.push({ control: owner, font: this, text, drawn, w: rgn.w, h: rgn.h, alignment });
		return drawn;
	};

	const box = (c) => ({ x: c.frame.x, y: c.frame.y, w: c.frame.w, h: c.frame.h });
	const overlap = (a, b) => ({
		w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
		h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y),
	});
	const clickable = (c) => c.actions instanceof Map && c.actions.size > 0 && !c.isDisabled?.();

	/**
	 * Draw once through `draw` and list what does not fit in `win`.
	 * @returns {{kind: string, id: number, type: string, [key: string]: unknown}[]}
	 */
	function measureWindow(win, draw) {
		prints.length = 0;
		recording = true;
		try {
			draw();
		} finally {
			recording = false;
		}
		const issues = [];
		const all = [...(win.controls ?? [])].filter((c) => c.isVisible?.() !== false);
		const add = (kind, c, extra) =>
			issues.push({ kind, id: c.controlId, type: c.constructor.name, frame: box(c), ...extra });
		for (const { control, font, text, drawn, w, h } of prints) {
			if (!all.includes(control)) continue;
			const line = font.LineHeight;
			const wide = font.stringSizeWidth(text, 0);
			if (drawn < text.trimEnd().length)
				add("text cut", control, { text, shown: text.slice(0, drawn), wide, room: w, line, h });
			else if (line > h + 2) add("text taller than its box", control, { text, line, h });
		}
		for (const c of all) {
			const f = c.frame;
			if (f.w <= 0 || f.h <= 0) {
				if (clickable(c)) add("no size", c, {});
				continue;
			}
			if (f.x < 0 || f.y < 0 || f.x + f.w > win.frame.w || f.y + f.h > win.frame.h)
				add("leaves the window", c, { window: { w: win.frame.w, h: win.frame.h } });
			const art = c.buttonImages?.find(Boolean);
			if (art && (Math.abs(art.Frame.w - f.w) > 2 || Math.abs(art.Frame.h - f.h) > 2))
				add("picture and frame differ", c, { art: { w: art.Frame.w, h: art.Frame.h } });
			if (!clickable(c)) continue;
			const centre = c.convertPointToScreen(new Point(Math.floor(f.w / 2), Math.floor(f.h / 2)));
			const hit = win.subviewAt(win.convertPointFromScreen(centre), false, true);
			// A text field answers through the text it holds, which is a view inside it.
			if (hit !== c && !c.containsView(hit))
				add("centre does not answer", c, { hit: hit?.controlId ?? null });
		}
		const buttons = all.filter((c) => clickable(c) && c.frame.w > 0 && c.frame.h > 0);
		for (const [i, a] of buttons.entries())
			for (const b of buttons.slice(i + 1)) {
				if (a.scrollview && /ScrollBar$/.test(b.constructor.name)) continue; // a text area holds its own bar
				const o = overlap(a.frame, b.frame);
				if (o.w > TOUCH && o.h > TOUCH) add("covers another", a, { other: b.controlId, by: o });
			}
		return issues;
	}
	return measureWindow;
}

export const measureWindow = createMeasure({ Button, Font, Label, Point });
