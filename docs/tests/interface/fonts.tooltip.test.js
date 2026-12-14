// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/fonts.md § "Two `[resources]` ini keys …":
// the TooltipFont call site. `Interface::CreateTooltip` builds its tooltip with
// `GetFont(TooltipFontResRef)` (Interface.cpp:1519, :1973–1980), a third resref next to
// TextFont/ButtonFont — not the text font, and with no fallback when the row is missing
// (`GetFont` is a silent nullptr, Interface.cpp:1665–1672).

import assert from "node:assert/strict";
import test from "node:test";

import { Font } from "../../../packages/engine/src/core/GUI/TextSystem/Font.js";
import {
	createTooltip,
	getFont,
	loadFonts,
	setFontConfigResRefs,
	setTooltipFontResRef,
} from "../../../packages/engine/src/core/Interface.js";

/** A tagged Font, so identity survives the map lookup. */
function taggedFont(id) {
	const font = new Font(null, 10, 8, false);
	font.tag = id;
	return font;
}

/** fonts.2da stand-in: RESREF -> FONT_NAME, one row per engine-wide default. */
function fontsTable(rows) {
	const names = Object.keys(rows);
	const field = (name, col) => (col === "RESREF" ? name : rows[name]);
	return {
		getRowCount: () => names.length,
		getRowName: (i) => names[i],
		queryField: (name, col) => field(name, col),
		queryFieldUnsigned: () => 0,
		queryFieldSigned: () => 0,
	};
}

/**
 * Loads one fonts.2da. `rows` maps RESREF -> FONT_NAME and must resolve; a row that is
 * absent from `rows` is simply not in the map afterwards.
 */
async function load(fonts, rows = { TooltipFont: "TTF_TIP", TextFont: "TTF_TEXT" }) {
	await loadFonts({
		loadTable: () => fontsTable(rows),
		resolveFont: (name) => fonts[name] ?? null,
	});
}

const tip = taggedFont("tip");
const text = taggedFont("text");

test("createTooltip resolves TooltipFont, not TextFont (Interface.cpp:1519, :1973–1980)", async () => {
	setFontConfigResRefs({ textFont: "TextFont", buttonFont: "", movieFont: "" });
	setTooltipFontResRef("TooltipFont");
	await load({ TTF_TIP: tip, TTF_TEXT: text });
	assert.equal(getFont("TooltipFont")?.tag, "tip", "the row loaded under its own resref");
	assert.equal(createTooltip(null).font?.tag, "tip");
});

test("the tooltip follows TooltipFontResRef wherever it points (mutant: the text-font default)", async () => {
	setFontConfigResRefs({ textFont: "TextFont", buttonFont: "", movieFont: "" });
	// Point the TooltipFont resref at the text font's row: a tooltip that used the text
	// font as a fallback would pass the first test and fail this one.
	setTooltipFontResRef("TextFont");
	await load({ TTF_TIP: tip, TTF_TEXT: text });
	assert.equal(createTooltip(null).font?.tag, "text");
	setTooltipFontResRef("TooltipFont");
});

test("an unresolvable TooltipFont leaves the tooltip with no font — no TextFont fallback (Interface.cpp:1665–1672, :1979)", async () => {
	setFontConfigResRefs({ textFont: "TextFont", buttonFont: "", movieFont: "" });
	// A resref that no fonts.2da row defines: `GetFont` returns the silent nullptr and
	// CreateTooltip passes it straight through rather than falling back to TextFont.
	setTooltipFontResRef("TooltipFontMissing");
	await load({ TTF_TIP: tip, TTF_TEXT: text });
	assert.equal(createTooltip(null).font, null);
	setTooltipFontResRef("TooltipFont");
});
