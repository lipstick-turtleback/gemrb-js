// SPDX-License-Identifier: GPL-2.0-or-later
// Measure every element of a window as it is drawn: text that does not fit, elements that leave
// the window, buttons whose picture and frame differ, and buttons that cover each other. It reads
// the engine's own drawing (Font::Print returns how many letters it placed), so nothing is guessed.
// Every box it reports is on the screen: a view's `frame` is measured from its parent's origin
// (View::SetFrameOrigin), so comparing raw frames would invent overlaps between a subview and the
// control that holds it, and miss real ones when the parent is not at the window's corner.
/**
 * Watch the engine's classes and return the measuring function. It stands on its own, so that the
 * picture check can run it inside the page of a game.
 */
export function createMeasure({ Button, Font, Label, Point }) {
	/** Smallest overlap or overshoot, in pixels a side, that counts: a few pixels are the art's own. */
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

	/** Where a control sits on the screen, which is the only space two controls can be compared in. */
	const box = (c) => {
		const p = c.convertPointToScreen(new Point(0, 0));
		return { x: p.x, y: p.y, w: c.frame.w, h: c.frame.h };
	};
	const overlap = (a, b) => ({
		w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
		h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y),
	});
	const clickable = (c) => c.actions instanceof Map && c.actions.size > 0 && !c.isDisabled?.();
	/** A scrollbar is a control of its own, drawn over the text area that holds it (ScrollView.cpp). */
	const isBar = (c) => /ScrollBar$/.test(c.constructor.name);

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
			const f = box(c);
			if (f.w <= 0 || f.h <= 0) {
				if (clickable(c)) add("no size", c, {});
				continue;
			}
			const w = { x: win.frame.x, y: win.frame.y, w: win.frame.w, h: win.frame.h };
			// The same few pixels as an overlap: stock windows author a button one or two pixels past
			// their edge (GUIW's 71×91 side buttons in an 80-wide window), which is not a defect.
			if (
				f.x < w.x - TOUCH ||
				f.y < w.y - TOUCH ||
				f.x + f.w > w.x + w.w + TOUCH ||
				f.y + f.h > w.y + w.h + TOUCH
			)
				add("leaves the window", c, { window: { x: w.x, y: w.y, w: w.w, h: w.h } });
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
				// A text area holds its own bar; either one may come first in the window's list.
				if ((a.scrollview && isBar(b)) || (b.scrollview && isBar(a))) continue;
				// A control that holds the other one is meant to: the picture sits inside its button.
				if (a.containsView?.(b) || b.containsView?.(a)) continue;
				const o = overlap(box(a), box(b));
				if (o.w > TOUCH && o.h > TOUCH) add("covers another", a, { other: b.controlId, by: o });
			}
		return issues;
	}
	return measureWindow;
}
