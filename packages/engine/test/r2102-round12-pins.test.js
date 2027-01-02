// SPDX-License-Identifier: GPL-2.0-or-later
// r2102 — round 12 (audit: docs/engine/archive/audits/audit-round12-messages-dialog-time-2026-12-16.md).
// One pin per finding: MWD-1 (a packed colour is not a GUIColors ordinal), MWD-2 (PrintColors copies,
// so the overhead fade never touches the colors.2da cache), MWD-3 (boot supplies core->HasFeature to
// displaymsg), CLK12-1 (GlobalTimer shares the live TimeStruct), GUIOPT-1 (CloseContainerWindow is the
// first statement), GUIOPT-2 (the QuitMsgWindow re-entrancy guard), GUIOPT-3 (DisplayHelpBPP).
//
// Every case fails against the pre-fix code (measured by stashing the five source files).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_TOP,
	PrintColors,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { Color, ColorBlack, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { bootEngine } from "../src/boot.js";
import { ScriptableType, TimeStruct } from "../src/core/Core.js";
import { DisplayMessage, GUIColors } from "../src/core/DisplayMessage.js";
import { GlobalTimer } from "../src/core/GlobalTimer.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { registerScriptableWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { applyMaximumFrameRate, getDisplayMessage } from "../src/core/Interface.js";
import { OverHeadMsg } from "../src/core/Scriptable/OverHeadText.js";
import { gain } from "../src/GUIScripts/GUICommon.js";
import { openQuitMsgWindow, openVideoOptions } from "../src/GUIScripts/GUIOPT.js";
import { bootSource } from "./boot-source.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
const SRC = new URL("../src/", import.meta.url);
const read = (file) => readFileSync(new URL(file, SRC), "utf8");

/** A DisplayMessage with the seams the projection touches; every seam records its call. */
function makeDisplay({ hasFeature = null, colors = null } = {}) {
	const calls = [];
	// colors.2da's row names (DisplayMessage.cpp:236–245): the enum resolves through the table.
	const colorsTable = { getRowName: (i) => (i === GUIColors.WHITE ? "WHITE" : `C${i}`) };
	const services = {
		getString: (ref) => `[${ref}]`,
		loadTable: (name) => (name === "colors" ? colorsTable : null),
		getColor: (name) => colors?.(name) ?? ColorWhite,
		getMessageLabel: () => null,
		getMessageTextArea: () => null,
		hasFeedback: () => true,
		displayMessage: (text, color) => calls.push(["display", text, color?.packed?.()]),
		setDisplayText: (...args) => calls.push(["centred", ...args]),
	};
	if (hasFeature) services.hasFeature = hasFeature;
	return { dm: new DisplayMessage(services), calls };
}

// --- MWD-1 -------------------------------------------------------------------------------------

test("MWD-1: Gain passes ColorWhite as a Color, never as a packed number (GUICommon.py:132–134)", () => {
	const seen = [];
	gain("26320", "10514", {
		SetToken: () => {},
		getString: (ref) => `[${ref}]`,
		displayString: (ref, color) => seen.push([ref, color]),
	});
	assert.equal(seen.length, 1);
	const [, color] = seen[0];
	assert.notEqual(typeof color, "number", "a packed number would be read as a GUIColors ordinal");
	assert.equal(color.packed(), 0xffffffff, "ColorWhite");
	// and the projection hands that Color through untouched, instead of resolving a packed
	// number as the "" ordinal (whose cache miss is the refusal red, GameData.cpp:566–570)
	const { dm, calls } = makeDisplay({
		colors: (name) => (name === "" || name == null ? new Color(0xff0000ff) : ColorWhite),
	});
	dm.displayStringRef(26320, color, 0);
	assert.equal(calls[0][2], 0xffffffff, "the sink receives ColorWhite");
});

// --- MWD-2 -------------------------------------------------------------------------------------

test("MWD-2: PrintColors copies its colours (Font.h:83–89 value members)", () => {
	const shared = new Color(0x00, 0xff, 0x00, 0xff);
	const colors = new PrintColors(shared, null);
	colors.fg.a = 7;
	assert.equal(shared.a, 0xff, "the caller's Color must not be written through");
	assert.equal(colors.fg.a, 7);
	assert.notEqual(colors.fg, shared);
});

test("MWD-2: the overhead fade dims a copy, not the colors.2da cache entry", () => {
	const cached = new Color(0x00, 0xff, 0x00, 0xff); // FLOAT_TXT_ACTOR's cache entry
	const msg = new OverHeadMsg();
	msg.text = "hello";
	msg.pos.invalidate();
	// time = ticks2Ms(75) = 5000 ms < 6000 (maxDelay) ⇒ fade: (6000-5000)/10 = 100 ⇒ alpha 155
	let painted = null;
	const font = {
		print(rgn, text, flags, colors) {
			painted = { rgn, text, flags, colors };
		},
	};
	const s = {
		hasFeature: () => false,
		game: { gameTime: 75 },
		time: { ticksPerSec: 15, defaultTicksPerSec: 15, ticks2Ms: (t) => Math.trunc((t * 1000) / 15) },
		video: {},
		getTextFont: () => font,
		displaymsg: {
			getColor: (which) => (which === GUIColors.FLOAT_TXT_ACTOR ? cached : ColorBlack),
		},
		getGameControl: () => ({ viewport: new Region(0, 0, 800, 600) }),
	};
	msg.draw(0, new Point(40, 40), ScriptableType.ST_ACTOR, s);
	assert.ok(painted, "the message painted");
	assert.equal(painted.flags, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_TOP);
	assert.equal(painted.colors.fg.a, 155, "the printed copy is faded");
	assert.equal(cached.a, 0xff, "the shared colors.2da entry keeps its alpha");
	assert.notEqual(painted.colors.fg, cached);
});

// --- MWD-3 -------------------------------------------------------------------------------------

test("MWD-3: boot hands core->HasFeature to displaymsg (DisplayMessage.cpp:378,395)", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	await bootEngine({ filesystem, logger: quiet });
	const dm = getDisplayMessage();
	assert.equal(typeof dm.services.hasFeature, "function", "the bag must carry a HasFeature reader");
	// the reader answers the same store the rest of the engine reads
	assert.equal(
		dm.services.hasFeature(GFFlags.ONSCREEN_TEXT),
		false,
		"BG2 does not set OnScreenText",
	);
	assert.equal(
		dm.services.hasFeature(GFFlags.ONSCREEN_TEXT),
		dm.services.hasFeature(GFFlags.ONSCREEN_TEXT),
	);
	// with the seam live, the centred limb reaches SetDisplayText instead of the message log
	const { dm: hooked, calls } = makeDisplay({ hasFeature: (f) => f === GFFlags.ONSCREEN_TEXT });
	hooked.displayMsgCentered(17, 0);
	assert.deepEqual(calls, [["centred", 17, 120]]);
});

// --- CLK12-1 -----------------------------------------------------------------------------------

test("CLK12-1: GlobalTimer reads the live TimeStruct ticksPerSec (GlobalTimer.cpp:111)", () => {
	const time = new TimeStruct();
	assert.equal(
		applyMaximumFrameRate(time, { get: (k) => (k === "Maximum Frame Rate" ? 60 : 0) }),
		true,
	);
	assert.equal(time.ticksPerSec, 30, "Interface.cpp:476 — half the frame rate");
	const timer = new GlobalTimer({ time, getMilliseconds: () => 0, game: null, gameControl: null });
	assert.equal(timer.svc().time, time, "the timer keeps the struct, not a snapshot");
	// 34 ms passes the 33 ms tick at 30/s …
	assert.equal(timer.updateViewport(34), true);
	// … while a snapshot of the 15/s constant refuses the very same sample
	const snapshot = new GlobalTimer({
		time: { ticksPerSec: 15, fade_default: time.fade_default, fade_reset: time.fade_reset },
		getMilliseconds: () => 0,
		game: null,
		gameControl: null,
	});
	assert.equal(snapshot.updateViewport(34), false);
	// the boot's own construction shares the struct (the constructor's own body, not a
	// later `time: timeStruct` elsewhere in the file)
	const boot = bootSource;
	const start = boot.indexOf("const timer = new GlobalTimer({");
	assert.ok(start > 0, "boot builds the GlobalTimer");
	const ctor = boot.slice(start, boot.indexOf("});", start));
	assert.match(ctor, /time: timeStruct,/, "the timer takes the live TimeStruct");
});

// --- GUIOPT-1 ----------------------------------------------------------------------------------

test("GUIOPT-1: bindOptionsWindow closes the container window first (GUIOPT.py:35)", () => {
	const text = read("GUIScripts/GUIOPT.js");
	const body = text.slice(text.indexOf("export function bindOptionsWindow"));
	const firstOptButton = body.indexOf("optButton(");
	const closeAt = body.indexOf("closeContainerWindow(svc)");
	assert.ok(closeAt > 0, "the port calls Container.CloseContainerWindow");
	assert.ok(
		closeAt < firstOptButton,
		"it is the first statement, before the Return button is built (GUIOPT.py:35)",
	);
	assert.match(body.slice(0, firstOptButton), /closeContainerWindow\(svc\);/);
});

// --- GUIOPT-2 ----------------------------------------------------------------------------------

test("GUIOPT-2: a second OpenQuitMsgWindow is refused while the dialog is up (GUIOPT.py:483–484)", () => {
	const manager = new WindowManager();
	let loads = 0;
	const loadWindow = () => {
		loads++;
		const w = manager.createWindow(5, new Region(0, 0, 300, 200));
		registerScriptableWindow(w, "GUIOPT", 5);
		for (const cid of [0, 1, 2]) {
			const b = new Button(new Region(10, cid * 25, 80, 20));
			b.controlId = cid;
			w.addSubview(b);
		}
		return w;
	};
	const svc = { loadWindow, getString: (ref) => `[${ref}]`, getView: () => null };
	openQuitMsgWindow(svc);
	const first = manager.modalWindow();
	assert.ok(first, "the confirmation opened");
	openQuitMsgWindow(svc); // AskAndExit again
	assert.equal(loads, 1, "the second request must not load a second dialog");
	assert.equal(manager.modalWindow(), first, "no dialog is stacked on the first");
	// Cancel clears the handle, so the next request opens a fresh one
	first.getControl(2).performAction(ControlAction.Click);
	assert.equal(manager.modalWindow(), null, "Cancel closes it");
	openQuitMsgWindow(svc);
	assert.equal(loads, 2, "after closing, a new request opens again");
	manager.modalWindow().close();
	openQuitMsgWindow(svc);
	assert.equal(loads, 3, "a direct close also releases the guard");
	manager.modalWindow().close();
});

// --- GUIOPT-3 ----------------------------------------------------------------------------------

test("GUIOPT-3: a BitsPerPixel radio puts 17205 in OPTHELP, not the page default (GUIOPT.py:180–182)", () => {
	const manager = new WindowManager();
	const window = manager.createWindow(2, new Region(0, 0, 400, 400));
	// the graphics page's controls (GUIOPT.py's ids run 5…59, plus the buddy label 37)
	for (let cid = 0; cid < 60; cid++) {
		const b = new Button(new Region(10, cid * 12, 80, 20));
		b.controlId = cid;
		window.addSubview(b);
	}
	const help = {
		text: "",
		setText(v) {
			this.text = v;
		},
	};
	// OpenVideoOptionsWindow (GUIOPT.py:131–174) builds the graphics page; the radios live
	// there, not in the options root.
	openVideoOptions({
		loadWindow: (id) => (id === 6 ? window : null),
		getString: (ref) => `[${ref}]`,
		getView: () => null,
		GetView: (name) => (name === "OPTHELP" ? help : null),
		getOption: () => 16,
		setOption: () => {},
		isEE: false,
		gameType: "bg2",
		gs: {
			gameData: { getFactoryResource: () => null, loadTable: () => null },
			playSound: () => {},
		},
	});
	const radio = window.getControl(5);
	radio.performAction(ControlAction.Click);
	assert.equal(help.text, "[17205]", "DisplayHelpBPP's text");
});

// --- MWD-1's ordinal overload stays intact ------------------------------------------------------

test("MWD-1: the GUIColors overload is still an ordinal (Controls pass numbers)", () => {
	const { dm, calls } = makeDisplay({
		colors: (name) => (name === "WHITE" ? ColorWhite : ColorBlack),
	});
	assert.equal(dm.getColorName(GUIColors.WHITE), "WHITE", "the enum resolves to the row name");
	dm.displayStringRef(100, GUIColors.WHITE, 0);
	assert.equal(calls[0][2], 0xffffffff, "the ordinal resolved through colors.2da");
});
