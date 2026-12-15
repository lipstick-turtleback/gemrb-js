// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/presentation/draw-order.md, §"Entry point"
// and §"Mapping to GemRB.js".
//
// The page's rule-5/13 claim is that everything `GameControl::DrawSelf` draws *after*
// `Map::DrawMap` is the ENGINE's — the tracking arrows, the hover marker, the selection
// rect and the on-screen display text (GUI/GameControl.cpp:581–620) — and that the host
// only receives the calls. The observable is therefore the video seam, not an image:
//   - the three outline passes run BEFORE DrawMap (visible to it: the info point is
//     already highlighted when `drawMap` is entered),
//   - `drawMap` receives the injected fog renderer and `mapDebugFlags()`,
//   - the hover marker blits through `Video.blitGameSprite` (GUI/GameControl.cpp:581–585),
//   - the selection rect is translated into viewport space and stroked green
//     (GUI/GameControl.cpp:587–593),
//   - the display-text countdown decrements once per draw and is frozen by
//     DF_FREEZE_SCRIPTS (GUI/GameControl.cpp:603–620).
// The host supplies a driver and a font; it decides none of it.

import assert from "node:assert/strict";
import test from "node:test";
import { GameControl } from "../../../packages/engine/src/core/GUI/GameControl.js";
import { DF } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
} from "../../../packages/engine/src/core/GUI/TextSystem/Font.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { loadFonts, setFontConfigResRefs } from "../../../packages/engine/src/core/Interface.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { ColorRed } from "../../../packages/engine/src/core/RGBAColor.js";

const TEXT_FONT = "DRAWORDERTEST";
/** The stub face `getTextFont()` resolves; `print` records, it draws nothing. */
const prints = [];
const stubFont = {
	print: (rgn, string, align, colors, video) => {
		prints.push({ rgn, string, align, colors, video });
		return 0;
	},
};
const fontsTable = {
	getRowCount: () => 1,
	getRowName: () => TEXT_FONT,
	queryField: (_row, field) => (field === "RESREF" || field === "FONT_NAME" ? TEXT_FONT : ""),
	queryFieldUnsigned: () => 0,
	queryFieldSigned: () => 0,
};
setFontConfigResRefs({ textFont: TEXT_FONT });
await loadFonts({ loadTable: () => fontsTable, resolveFont: () => stubFont });

/** Everything one DrawSelf pass touched, in call order. */
function harness() {
	const log = [];
	const seen = {};
	const marker = { kind: "scroll-arrow" };
	const infoPoint = { visibleTrap: () => true, Highlight: false, outlineColor: null };
	const area = {
		tileMap: {
			getInfoPoints: () => [infoPoint],
			getDoors: () => [],
			getContainers: () => [],
		},
		getActorByGlobalID: (id) => (id === 7 ? { Pos: new Point(900, 900), getStat: () => 0 } : null),
		getAllActorsInRadius: () => [],
		// Map::DrawMap (Map.cpp:920) — the one world call.
		drawMap: (vp, fog, flags) => {
			log.push("drawMap");
			// the outline passes ran first, so the map sees the highlight
			seen.infoPointHighlightedAtDrawMap = infoPoint.Highlight;
			seen.drawMapSeams = { vp, fog, flags };
		},
	};
	const fogRenderer = { kind: "fog" };
	const video = {
		blitGameSprite: (spr, p, flags, tint) => {
			log.push("blit");
			seen.blit = { spr, p, flags, tint };
		},
		drawRect: (r, color, fill, flags) => {
			log.push("drawRect");
			seen.rect = { r, color, fill, flags };
		},
	};
	const services = {
		video,
		fogRenderer,
		gameData: { getBAMSprite: () => marker },
		windowManager: { drawHUD: () => ({ [Symbol.dispose]() {} }) },
		displaymsg: { getColor: () => ColorRed },
		hasFeature: (flag) => flag === GFFlags.ONSCREEN_TEXT,
		getCurrentArea: () => area,
		game: { getCurrentArea: () => area, getPartySize: () => 0 },
	};
	const gc = new GameControl(new Region(0, 0, 640, 480), services);
	gc.viewport = new Region(100, 50, 640, 480);
	gc.DialogueFlags = 0; // the field starts at DF_FREEZE_SCRIPTS (ctor)
	return { gc, video, fogRenderer, area, infoPoint, marker, log, seen };
}

test("drawSelf: outlines, then DrawMap, then the marker, the selection rect and the text", () => {
	const h = harness();
	const screen = new Region(0, 0, 640, 480);
	// hover marker: an actor outside the viewport gets an edge arrow (:581–585)
	h.gc.lastActorID = 7;
	// selection rect: world points (110,70) → (200,170), viewport origin (100,50)
	h.gc.isSelectionRect = true;
	h.gc.screenMousePos = new Point(10, 20);
	h.gc.gameClickPoint = new Point(200, 170);
	h.gc.setDisplayText("Seen!", 1);

	h.gc.drawSelf(h.video, screen, screen);

	// 1. the outline pass is the engine's, and it precedes DrawMap
	assert.equal(h.seen.infoPointHighlightedAtDrawMap, true, "Map.cpp:1021 outlines before the map");
	// 2. DrawMap gets the injected fog renderer and the engine's debug flags
	assert.equal(h.seen.drawMapSeams.fog, h.fogRenderer);
	assert.deepEqual(h.seen.drawMapSeams.vp, h.gc.viewport);
	assert.equal(typeof h.seen.drawMapSeams.flags, "number");
	// 3. the hover marker is a Video blit of the scroll-cursor sprite
	assert.equal(h.seen.blit.spr, h.marker);
	assert.deepEqual(h.log.slice(0, 2), ["drawMap", "blit"], "the marker follows the map");
	// 4. the selection rect is translated into viewport space, stroked (not filled),
	//    green — literal vector: (110,70)-(200,170) minus origin (100,50)
	assert.deepEqual(h.seen.rect.r, new Region(10, 20, 90, 100));
	assert.equal(h.seen.rect.fill, false);
	assert.equal(h.seen.rect.color.g, 255);
	// 5. the countdown is the engine's, and the print goes to the resolved font
	assert.equal(prints.at(-1).rgn, screen);
	assert.equal(prints.at(-1).string, "Seen!");
	assert.equal(prints.at(-1).align, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
	const colors = prints.at(-1).colors;
	assert.deepEqual({ ...colors.fg }, { ...ColorRed }, "FLOAT_TXT_INFO (:607)");
	assert.deepEqual(
		{ ...colors.bg },
		{ r: 0, g: 0, b: 0, a: 255 },
		"the text gets a black background",
	);
	assert.equal(h.gc.DisplayTextTime, 0);
	assert.deepEqual(
		h.log.filter((n) => n !== "drawMap"),
		["blit", "drawRect"],
		"nothing else is drawn by DrawSelf",
	);
});

test("the display-text countdown ticks once per draw and clears itself at zero", () => {
	const h = harness();
	const screen = new Region(0, 0, 640, 480);
	h.gc.setDisplayText("Two", 2);
	h.gc.drawSelf(h.video, screen, screen);
	assert.equal(h.gc.DisplayTextTime, 1);
	assert.equal(h.gc.DisplayText, "Two");
	h.gc.drawSelf(h.video, screen, screen);
	assert.equal(h.gc.DisplayTextTime, 0);
	assert.equal(h.gc.DisplayText, "Two", "the last frame still shows the text");
	h.gc.drawSelf(h.video, screen, screen);
	assert.equal(h.gc.DisplayText, "", "GameControl.cpp:611–614 clears it on the next draw");
});

test("DF_FREEZE_SCRIPTS freezes the countdown and the hover marker (GameControl.cpp:581,611)", () => {
	const h = harness();
	const screen = new Region(0, 0, 640, 480);
	h.gc.DialogueFlags = DF.FREEZE_SCRIPTS;
	h.gc.lastActorID = 7;
	h.gc.setDisplayText("Frozen", 3);
	h.gc.drawSelf(h.video, screen, screen);
	assert.equal(h.gc.DisplayTextTime, 3);
	assert.deepEqual(h.log, ["drawMap"], "a frozen frame draws the map only");
});

test("no current area: DrawSelf draws nothing and does not throw", () => {
	const h = harness();
	h.gc.services.game.getCurrentArea = () => null;
	h.gc.setDisplayText("Unused", 1);
	assert.doesNotThrow(() => h.gc.drawSelf(h.video, new Region(0, 0, 640, 480), null));
	assert.deepEqual(h.log, []);
	assert.equal(h.gc.DisplayTextTime, 1, "nothing ran, so nothing ticked");
});
