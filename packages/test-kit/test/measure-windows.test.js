// SPDX-License-Identifier: GPL-2.0-or-later
//
// Pins the sanity rules of the window measuring tool on toy controls, because the numbers it
// prints are used to judge real game windows: a control that lives inside another one (the
// GemRB options button inside BG2:EE's logo, GUIOPTExtra.py:62–64) must not read as "covers
// another", a scrollbar must not read as covering the text area it belongs to, and a control
// that really is out of place must still be found. All of it in screen pixels, so a subview's
// parent-relative frame cannot be compared with a top-level frame by mistake.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMeasure } from "../src/measure-windows.js";

/** A point with the one field the tool reads. */
class Point {
	/** @param {number} x @param {number} y */
	constructor(x, y) {
		this.x = x;
		this.y = y;
	}
}

/**
 * The engine's three classes, reduced to what the tool touches.
 * @param {string} type "Button" or "Label"
 * @param {{prints?: boolean}} [opts]
 */
const controlClass = (type, opts = {}) => {
	const Class = class {
		constructor() {
			/** @type {{x: number, y: number, w: number, h: number}} */
			this.frame = { x: 0, y: 0, w: 10, h: 10 };
			this.controlId = 0;
			/** @type {Map<string, () => void>} */
			this.actions = new Map();
			/** @type {object[] | undefined} */
			this.buttonImages = undefined;
			/** @type {object | null} */
			this.scrollview = null;
			/** @type {object[]} the views this control holds */
			this.views = [];
			/** @type {Point} where this control's own origin sits on the screen */
			this.origin = new Point(0, 0);
			/** @type {string} */
			this.text = "";
			/** @type {object} the font this control draws with */
			this.font = null;
		}
		drawSelf() {
			if (opts.prints) this.font.print(this.frame, this.text, 0);
		}
		/** @param {object} other */
		containsView(other) {
			return this.views.includes(other);
		}
		/**
		 * Screen position of a point inside this control: the fake puts its origin wherever the
		 * test does.
		 * @param {Point} p
		 */
		convertPointToScreen(p) {
			return new Point(this.origin.x + this.frame.x + p.x, this.origin.y + this.frame.y + p.y);
		}
	};
	Object.defineProperty(Class, "name", { value: type });
	return Class;
};

/** The font the tool reads: a fixed line height and a per-letter width. */
const fontClass = () => {
	const Font = class {
		constructor() {
			this.LineHeight = 12;
		}
		/** @param {{w: number, h: number}} rgn @param {string} text */
		print(rgn, text) {
			// Like the engine: the region's width stops the letters that do not fit.
			return Math.min(text.length, Math.floor(rgn.w / 6));
		}
		/** @param {string} text */
		stringSizeWidth(text) {
			return text.length * 6;
		}
	};
	Object.defineProperty(Font, "name", { value: "Font" });
	return Font;
};

/** The stage: a window of `size` holding `controls`, each already given its frame and origin. */
const stage = (controls, size = {}) => {
	const Button = controlClass("Button");
	const Label = controlClass("Label", { prints: true });
	const Font = fontClass();
	const measure = createMeasure({ Button, Font, Label, Point });
	const font = new Font();
	for (const c of controls) {
		c.font = font;
		if (!c.actions.size) c.actions.set("click", () => {});
		// The tool patches the classes it was given; hand it controls of that same kit.
		Object.setPrototypeOf(c, c.kind === "Label" ? Label.prototype : Button.prototype);
	}
	const win = {
		frame: { x: 0, y: 0, w: size.w ?? 400, h: size.h ?? 300 },
		controls,
		scrollbarTemplate: null,
		subviewAt() {
			return null;
		},
		convertPointFromScreen: (p) => p,
	};
	return measure(win, () => {
		for (const c of controls) c.drawSelf?.();
	});
};

/** A control of the given kind with its place on the screen and in its parent. */
const at = (kind, { id, frame, origin = new Point(0, 0), parent = null, bar = false }) => {
	const control = {
		kind,
		controlId: id,
		frame,
		origin,
		actions: new Map(),
		scrollview: null,
		views: [],
	};
	if (bar) Object.defineProperty(control, "constructor", { value: { name: "_ScrollBar" } });
	if (parent) parent.views.push(control);
	return control;
};

describe("measure-windows — sanity rules in screen pixels", () => {
	it("does not report a subview as covering its own parent", () => {
		const logo = at("Button", { id: 12, frame: { x: 0, y: 0, w: 400, h: 200 } });
		const inside = at("Button", {
			id: 50,
			frame: { x: 23, y: 180, w: 60, h: 30 },
			parent: logo,
		});
		const issues = stage([logo, inside]);
		assert.deepEqual(
			issues.filter((i) => i.kind === "covers another").map((i) => i.id),
			[],
		);
	});

	it("measures a nested control by its screen position, not its frame inside the parent", () => {
		const parent = at("Button", { id: 1, frame: { x: 0, y: 0, w: 100, h: 300 } });
		const deep = at("Button", {
			id: 2,
			frame: { x: 10, y: 20, w: 50, h: 40 },
			origin: new Point(0, 500),
		});
		const issues = stage([parent, deep], { w: 400, h: 300 });
		const out = issues.filter((i) => i.kind === "leaves the window");
		assert.deepEqual(
			out.map((i) => i.id),
			[2],
		);
		assert.deepEqual(out[0].frame, { x: 10, y: 520, w: 50, h: 40 });
	});

	it("ignores the one or two pixels stock windows author past their edge", () => {
		const near = at("Button", { id: 3, frame: { x: 10, y: 10, w: 300, h: 293 } });
		assert.deepEqual(
			stage([near], { w: 400, h: 300 }).filter((i) => i.kind === "leaves the window"),
			[],
		);
	});

	it("finds two top-level controls that really overlap", () => {
		const a = at("Button", { id: 1, frame: { x: 10, y: 10, w: 100, h: 40 } });
		const b = at("Button", { id: 2, frame: { x: 60, y: 30, w: 100, h: 40 } });
		const issues = stage([a, b]);
		assert.deepEqual(
			issues.filter((i) => i.kind === "covers another").map((i) => [i.id, i.other]),
			[[1, 2]],
		);
	});

	it("lets a scrollbar stand on the text area it belongs to, in either order", () => {
		const view = at("Button", { id: 3, frame: { x: 10, y: 10, w: 300, h: 100 } });
		const bar = at("Button", {
			id: 4,
			frame: { x: 294, y: 10, w: 16, h: 100 },
			bar: true,
		});
		view.scrollview = bar;
		for (const order of [
			[view, bar],
			[bar, view],
		])
			assert.deepEqual(
				stage(order).filter((i) => i.kind === "covers another"),
				[],
				"the pair's order in the window must not matter",
			);
	});

	it("still finds a scrollbar over a control that is not its text area", () => {
		const button = at("Button", { id: 7, frame: { x: 10, y: 10, w: 100, h: 100 } });
		const bar = at("Button", {
			id: 4,
			frame: { x: 90, y: 10, w: 16, h: 100 },
			bar: true,
		});
		assert.equal(stage([button, bar]).filter((i) => i.kind === "covers another").length, 1);
	});

	it("reports text that does not fit its box", () => {
		const label = at("Label", { id: 9, frame: { x: 0, y: 0, w: 40, h: 30 } });
		label.text = "Record of ten";
		const issues = stage([label]);
		assert.ok(
			issues.some((i) => i.kind === "text cut"),
			"the letters that fit must be named",
		);
	});
});
