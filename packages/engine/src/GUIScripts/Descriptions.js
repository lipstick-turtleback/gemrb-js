// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: one layout for the texts of items and spells in all games (owner request; DESCTEXT-1).
//
// The texts come from the games with spaces and line breaks typed by hand: one space before "12 Strength",
// two before the range of an ability, spaces at the ends of lines, and a long line of a list that goes on
// at the left edge. Upstream shows them as they are (InventoryCommon.py:406, GUISTORE.py:1566, GUIMG.py:305).
// Here a text is read into parts first, by its signs and not by its words, so that it works in any language.

import { TextSpan } from "../core/GUI/TextSystem/TextContainer.js";
import { corrects, gameProfile } from "../games/index.js";

/** What a line is. `Row` is "label: value", `Detail` belongs to the line of a list above it. */
export const Part = Object.freeze({
	Blank: "blank",
	Text: "text",
	Heading: "heading",
	Row: "row",
	Item: "item",
	Detail: "detail",
});

const DASH = /^\s*[–—•*-]\s+(.*)$/;
const ROW = /^[^\s:][^:]{0,29}:\s+\S/;
/** "12 Strength" */
const NUMBER = /^\d[^:]*$/;
/** A longer line with a colon is a sentence. */
const LONGEST_ROW = 200;
/** A row this short stands right under another, without an empty line. */
const SHORT = 60;
/** A first line this short, without a full stop, is the name over a story at least `STORY` long. */
const STORY = 80;

function readLine(raw, before) {
	const above = before?.part;
	const text = raw.trim().replace(/\s+/g, " ");
	if (!text) return { part: Part.Blank, text };
	const dash = DASH.exec(raw);
	if (dash) return { part: Part.Item, text: dash[1].trim().replace(/\s+/g, " ") };
	if (/^\s/.test(raw) && [Part.Heading, Part.Item, Part.Detail].includes(above))
		return {
			// a list without dashes goes on with its next entry
			part:
				above === Part.Heading || (above === Part.Item && before.plain) ? Part.Item : Part.Detail,
			text,
			plain: true,
		};
	if (/^\S.{0,59}:$/.test(text)) return { part: Part.Heading, text };
	if (ROW.test(text) && text.length <= LONGEST_ROW) return { part: Part.Row, text };
	return { part: Part.Text, text };
}

/**
 * Read a description into its parts.
 *
 * @param {string} text
 * @returns {{part: string, text: string, plain?: boolean}[]} `plain`: a line of a list without a dash
 */
export function readDescription(text) {
	const lines = [];
	for (const raw of String(text ?? "").split(/\r?\n/)) {
		const above = lines.at(-1);
		const line = readLine(raw, above);
		// "BASTARD SWORD: The bastard sword is …" begins a text, whatever its length
		if (!above && line.part === Part.Row && line.text.length > SHORT && line.text.endsWith("."))
			line.part = Part.Text;
		if (line.part === Part.Blank) {
			if (above && above.part !== Part.Blank) lines.push(line);
			continue;
		}
		// "Requires:" and " 12 Strength" under it: one line, like every other number of the item
		if (line.plain && NUMBER.test(line.text) && above?.part === Part.Heading) {
			above.part = Part.Row;
			above.numbers = true;
			above.text += ` ${line.text}`;
			continue;
		}
		if (above?.numbers && /^\s/.test(raw) && NUMBER.test(line.text)) {
			above.text += `, ${line.text}`;
			continue;
		}
		// the name of a thing right over its story
		const named = lines.length === 1 && above.text.length <= SHORT && !/[.!?:,;]$/.test(above.text);
		if (named && line.part === Part.Text && line.text.length >= STORY)
			lines.push({ part: Part.Blank, text: "" });
		lines.push(line);
	}
	if (lines.at(-1)?.part === Part.Blank) lines.pop();
	const short = (line) => line?.part === Part.Row && line.text.length <= SHORT;
	return lines.filter(
		(line, i) => line.part !== Part.Blank || !(short(lines[i - 1]) && short(lines[i + 1])),
	);
}

/** Show the description of an item or a spell. Lists stand under their heading, and a long line goes on under its text. */
export function showDescription(area, text, svc) {
	if (!area) return;
	// a text with colors of its own comes from a game with other rules (InventoryCommon.py:250–274)
	const own = typeof text !== "string" || text.includes("[");
	if (own || !area.textContainer || !area.font?.stringSizeWidth || !corrects(svc, "DESCTEXT-1")) {
		area.setText(text);
		return;
	}
	area.clearText();
	const { font } = area;
	const step = Math.round(font.LineHeight * 0.75);
	const dash = font.stringSizeWidth("– ", 0);
	const indents = {
		[Part.Row]: [0, step],
		[Part.Item]: [step, step + dash],
		[Part.Detail]: [step + dash, 2 * step + dash],
	};
	const parts = readDescription(text);
	parts.forEach(({ part, text: line, plain }, i) => {
		const span = new TextSpan(
			(part === Part.Item && !plain ? "– " : "") + line + (i < parts.length - 1 ? "\n" : ""),
			null,
			null,
		);
		[span.indent, span.hang] = indents[part] ?? [0, 0];
		if (plain && part === Part.Item) span.hang = 2 * step;
		area.textContainer.appendContent(span);
	});
	area.updateScrollview();
	area.markDirty();
}

/** What a hint leaves free inside its dark box, more than the small margin all boxes have. */
const HINT_ROOM = { left: 6, top: 5, right: 6, bottom: 4 };
const roomy = new WeakSet();

/** Show what a page of the creation says about a race, a class or a skill: laid out the same way, clear of its frame. */
export function showHint(area, text, svc) {
	const room = !gameProfile(svc).textRoom && corrects(svc, "DESCTEXT-1"); // else the box has its margin already
	if (area?.textContainer && room && !roomy.has(area)) {
		roomy.add(area);
		const margins = area.getMargins();
		area.setMargins(
			Object.fromEntries(
				Object.entries(HINT_ROOM).map(([side, more]) => [side, margins[side] + more]),
			),
		);
	}
	showDescription(area, text, svc);
}
