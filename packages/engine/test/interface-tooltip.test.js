// Interface::CreateTooltip (Interface.cpp:1973–1980) over the canonical
// TooltipFontResRef (:1519 default) and TooltipBG (:Interface.h:319) stores —
// the std::move semantics means the art is consumed by the first tooltip.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { TooltipBackground } from "../src/core/GUI/Tooltip.js";
import {
	createTooltip,
	getTooltipBackground,
	getTooltipFontResRef,
	setTooltipBackground,
	setTooltipFontResRef,
} from "../src/core/Interface.js";

const displaymsg = { getColor: (c) => (c === GUIColors.TOOLTIP ? "FG" : "BG") };

test("TooltipFontResRef defaults to TooltipFont (:1519)", () => {
	setTooltipFontResRef(""); // empty override keeps the default
	assert.equal(getTooltipFontResRef(), "TooltipFont");
	setTooltipFontResRef("CHUFont");
	assert.equal(getTooltipFontResRef(), "CHUFont");
});

test("CreateTooltip wires colors, font ref, and consumes the background (:1973–1980)", () => {
	const bg = new TooltipBackground({ Frame: { w: 40, h: 20 } });
	setTooltipBackground(bg);
	const tip = createTooltip(displaymsg);
	assert.equal(tip.colors.fg, "FG");
	assert.equal(tip.colors.bg, "BG");
	assert.equal(tip.background, bg);
	assert.equal(tip.getText(), ""); // empty text, upstream u""
	assert.equal(getTooltipBackground(), null); // std::move consumed
	// a second tooltip gets no background
	const tip2 = createTooltip(displaymsg);
	assert.equal(tip2.background, null);
});

test("without displaymsg the fallback colors stand in (port addition, rule 12)", () => {
	const tip = createTooltip(null);
	assert.equal(tip.colors.fg.r, 0xff);
	assert.equal(tip.colors.bg.r, 0x00);
});
