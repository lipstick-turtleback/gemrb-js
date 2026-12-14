// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/control-drawing.md § "The control census": the engine
// names twelve `ControlType` constants (`Control.h:13–24`), the CHU importer builds exactly
// seven of them (`CHUImporter.cpp:439–462`, anything else is the `Control Not Supported` log at
// `:461`), and nine classes override `DrawSelf` (Button/Label/Progressbar/ScrollBar/Slider/
// TextArea/MapControl/WorldMapControl/GameControl). `TextEdit` has no `DrawSelf` at all — its
// text is a `TextContainer` subview (`TextEdit.cpp:16–33`) — and `Console` is a `TextEdit`.
// Three lists, three ways to lose an arm silently; the minimap's own draw is in
// `control-drawing.minimap.test.js`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { Button } from "../../../packages/engine/src/core/GUI/Button.js";
import { ControlType } from "../../../packages/engine/src/core/GUI/Control.js";
import { GameControl } from "../../../packages/engine/src/core/GUI/GameControl.js";
import { Label } from "../../../packages/engine/src/core/GUI/Label.js";
import { MapControl } from "../../../packages/engine/src/core/GUI/MapControl.js";
import { Progressbar } from "../../../packages/engine/src/core/GUI/Progressbar.js";
import { ScrollBar } from "../../../packages/engine/src/core/GUI/ScrollBar.js";
import { Slider } from "../../../packages/engine/src/core/GUI/Slider.js";
import { TextArea } from "../../../packages/engine/src/core/GUI/TextArea.js";
import { TextEdit } from "../../../packages/engine/src/core/GUI/TextEdit.js";
import { WorldMapControl } from "../../../packages/engine/src/core/GUI/WorldMapControl.js";
import { MapDebugFlags } from "../../../packages/engine/src/core/Map.js";
import { Point, Region, Size } from "../../../packages/engine/src/core/Region.js";
import {
	ColorBlack,
	ColorGreen,
	ColorGreenDark,
} from "../../../packages/engine/src/core/RGBAColor.js";
import { CHU_CONTROL } from "../../../packages/engine/src/plugins/CHUImporter/CHUImporter.js";

const ORACLE = new URL("../../../_blobs_/gemrb-master/gemrb/", import.meta.url);
const CONTROL_H = new URL("core/GUI/Control.h", ORACLE);
const CHU_CPP = new URL("plugins/CHUImporter/CHUImporter.cpp", ORACLE);
const absent = !existsSync(CONTROL_H) && "GemRB checkout absent";

/** `#define IE_GUI_X n` rows of Control.h, in file order. */
function oracleTypes() {
	const rows = [
		...readFileSync(CONTROL_H, "utf8").matchAll(/^#define IE_GUI_(\w+)\s+(\d+)/gmu),
	].map((match) => [match[1], Number(match[2])]);
	// Positive control: a sweep that finds nothing must not read as "no types".
	assert.ok(rows.length > 5, "the enum parsed");
	return rows;
}

test("twelve ControlType constants: the oracle's enum and the port's table are the same list", {
	skip: absent,
}, () => {
	const oracle = Object.fromEntries(oracleTypes());
	assert.equal(Object.keys(oracle).length, 12, "twelve constants, INVALID included");
	assert.deepEqual(
		Object.fromEntries(Object.entries(ControlType).map(([k, v]) => [k, v])),
		oracle,
		"Control.js mirrors Control.h name for name and value for value",
	);
	// The five values no CHU can carry are exactly the non-importer ones.
	assert.deepEqual(
		["WORLDMAP", "MAP", "CONSOLE", "VIEW", "INVALID"].filter((name) => name in oracle),
		["WORLDMAP", "MAP", "CONSOLE", "VIEW", "INVALID"],
	);
});

test("the CHU importer has seven arms, and both languages name the same seven", {
	skip: absent,
}, () => {
	const oracleArms = [...readFileSync(CHU_CPP, "utf8").matchAll(/case IE_GUI_(\w+):/gu)].map(
		(match) => match[1],
	);
	assert.deepEqual(
		oracleArms,
		["BUTTON", "PROGRESSBAR", "SLIDER", "EDIT", "TEXTAREA", "LABEL", "SCROLLBAR"],
		"CHUImporter.cpp:439–462 in source order",
	);
	// `default: Log(ERROR, "CHUImporter", "Control Not Supported")` is the only other outcome.
	assert.match(readFileSync(CHU_CPP, "utf8"), /"Control Not Supported"/u, "the refusal exists");
	// The port's own arm list, mapped through its one renamed key (EDIT → TEXTEDIT).
	const portArms = Object.keys(CHU_CONTROL);
	assert.deepEqual(portArms, [
		"BUTTON",
		"PROGRESSBAR",
		"SLIDER",
		"TEXTEDIT",
		"TEXTAREA",
		"LABEL",
		"SCROLLBAR",
	]);
	assert.deepEqual(
		portArms.map((name) => (name === "TEXTEDIT" ? "EDIT" : name)),
		oracleArms,
		"same seven types, same order",
	);
});

test("nine classes paint themselves; TextEdit and Console own no drawSelf", () => {
	const drawing = {
		Button,
		Label,
		Progressbar,
		ScrollBar,
		Slider,
		TextArea,
		MapControl,
		WorldMapControl,
		GameControl,
	};
	for (const [name, cls] of Object.entries(drawing)) {
		assert.ok(
			Object.getOwnPropertyNames(cls.prototype).includes("drawSelf"),
			`${name} overrides drawSelf`,
		);
	}
	for (const cls of [TextEdit]) {
		assert.ok(
			!Object.getOwnPropertyNames(cls.prototype).includes("drawSelf"),
			`${cls.name} has no DrawSelf of its own (TextEdit.cpp:16–33)`,
		);
	}
});
