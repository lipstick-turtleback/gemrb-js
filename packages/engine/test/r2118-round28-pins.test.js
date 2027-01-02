// SPDX-License-Identifier: GPL-2.0-or-later
// r2118 — round-28 pins: one behaviour per finding, each failing on the pre-fix tree.
//
// WP28-1/2   the window pack is the *script* law (`GUICommon.GetWindowPack`, GUICommon.py:21–53),
//            computed from the facade's own SV_WIDTH/SV_HEIGHT + HasResource, and the EE fallback
//            no longer names a pack the install does not ship (PST:EE keeps GUIWORLD).
// WP28-6     `SV_GAMEPATH` answers InterfaceConfig's "." so `GameCheck.HasMod` can read
//            `./weidu.log` at all (GUIScript.cpp:9709–9715, InterfaceConfig.h:38).
// CRE-27-2   a script slot holding `None` is written as eight NULs (Scriptable.cpp:133–138).
// TA28-1/2/3/4/5  ScrollBar's value range, its rounding, the `Clamp<int>` narrowing of
//            `ScrollBySteps`, the press branches' missing repaint, and the first glyph's `ieWord`
//            advance (ScrollBar.h:70–83, ScrollBar.cpp:44, :88–91, :169–178, Font.cpp:553).
// CACHE28-1/2/4/5/6/7  the teardown owns every module-level root a boot fills: the ITM
//            proficiency cache (ITMImporter.cpp:371 via PluginMgr.cpp:51–67), the resource-cache
//            slot, the label-feature provider, the PVRZ page source, and the script registry;
//            `eng.dispose()` is the host-callable `~Interface` + `RunCleanup` (Interface.cpp:676–699,
//            GemRB.cpp:51–59).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { importItem } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { bootEngine } from "../src/boot.js";
import {
	getGuiDictionary,
	labelFeature,
	setGuiDictionary,
	setLabelFeatureProvider,
} from "../src/core/GUI/GUIScriptInterface.js";
import { ScrollBar, UP_PRESS } from "../src/core/GUI/ScrollBar.js";
import { destroyInterface } from "../src/core/Interface.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { hasMod } from "../src/GUIScripts/GameCheck.js";
import * as GUICommonModule from "../src/GUIScripts/GUICommon.js";
import {
	CRE_V1_0,
	Cre,
	importCreature,
	parseCre,
	putActor,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

// The law under test may not exist at all on the pre-fix tree; a namespace read keeps the module
// importable so each *behaviour* fails rather than the whole file (the pre-fix measurement below).
const getWindowPack = (...args) => (GUICommonModule.getWindowPack ?? (() => "<missing>"))(...args);
const windowPack = (...args) => (GUICommonModule.windowPack ?? (() => "<missing>"))(...args);

const quietLogger = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** A facade that answers the four things `GetWindowPack` reads from `GemRB`. */
function packFacade({
	width = 1024,
	height = 768,
	gameType = "bg2ee",
	packs = [],
	wideScreen = false,
}) {
	return {
		gameType,
		getSystemVariable: (index) => (index === 1 ? width : index === 2 ? height : 0),
		hasResource: (ref) => packs.includes(ref),
		readTextFile: () => (wideScreen ? "~WIDESCREEN/SETUP-WIDESCREEN.TP2" : ""),
	};
}

// ---- WP28-1/2: the pack is the script law ------------------------------------------------

test("WP28-1: windowPack reads the facade, and the EE fallback matches the shipped packs", () => {
	const bg2 = packFacade({ packs: ["GUIW10", "GUIW13", "GUIW19", "GUIW20"] });
	assert.equal(windowPack(bg2), "GUIW10", "1024×768 lands on the 10-pack");
	// 1920×1080 without GUIW19/GUIW13 present falls back to the 10-pack.
	assert.equal(windowPack(packFacade({ width: 1920, height: 1080, packs: ["GUIW10"] })), "GUIW10");
	const wide = packFacade({ width: 1920, height: 1080, packs: ["GUIW19"] });
	assert.equal(windowPack(wide), "GUIW19", "h≥768 && w≥1920 with GUIW19 present");
	const big = packFacade({ width: 3840, height: 2160, packs: ["GUIW19", "GUIW20"] });
	assert.equal(windowPack(big), "GUIW20", "h≥1500 with GUIW20 present");
	const whole = packFacade({ width: 3840, height: 2160, packs: ["GUIW10", "GUIW19", "GUIW20"] });
	assert.equal(windowPack(whole), "GUIW10", "the finished pack wins at every size (HUDPACK-1)");
	// The widescreen branch (GUICommon.py:42–46) keeps BG2 on GUIW10 and PST/BG1 on the default.
	assert.equal(windowPack(packFacade({ wideScreen: true, packs: ["GUIW10"] })), "GUIW10");
	assert.equal(windowPack(packFacade({ wideScreen: true, gameType: "pst" })), "GUIWORLD");
});

test("HUDENDS-1: Icewind Dale II takes the panel without ornaments at its ends, on every screen", () => {
	const both = ["GUIW", "GUIW08", "GUIW10"];
	const pack = (options) => windowPack(packFacade({ gameType: "iwd2", packs: both, ...options }));
	assert.equal(pack({}), "GUIW08");
	assert.equal(pack({ width: 1366 }), "GUIW08");
	assert.equal(pack({ width: 2560, height: 1440 }), "GUIW08");
	assert.equal(pack({ width: 800, height: 600 }), "GUIW08");
	// The wide pack serves an install without the narrow one, and the widescreen mod keeps its own.
	assert.equal(pack({ packs: ["GUIW", "GUIW10"] }), "GUIW10");
	assert.equal(pack({ wideScreen: true }), "GUIW10");
	// Another classic game keeps upstream's choice.
	assert.equal(pack({ gameType: "bg2" }), "GUIW10");
});

test("WP28-2: PST:EE asks for a pack it ships (GUIWORLD), never an absent GUIW10", () => {
	// Port deviation (owner directive 2026-12-12, rule 25): upstream's last EE branch returns
	// "GUIW10" unconditionally (GUICommon.py:58–59) although PST:EE ships only GUIWORLD and GUIW08.
	const pst = packFacade({ gameType: "pstee", packs: ["GUIW08", "GUIWORLD"] });
	assert.equal(windowPack(pst), "GUIWORLD");
	// ... and an install that *does* ship GUIW10 keeps the oracle's answer.
	assert.equal(
		windowPack(packFacade({ gameType: "pstee", packs: ["GUIW08", "GUIW10", "GUIWORLD"] })),
		"GUIW10",
	);
	// The rest of the families are unchanged by the guard.
	assert.equal(windowPack(packFacade({ gameType: "bg2ee", packs: ["GUIW10"] })), "GUIW10");
});

test("WP28-1: a host-less boot answers the computed pack, not an empty string", async () => {
	// The seam used to be `guiHooks.windowPack?.() ?? ""`: with no host the facade answered "",
	// which is not nullish, so `?? "GUIW"` could never fire and GUIWORLD's window 17 refused.
	const eng = await bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		logger: quietLogger,
	});
	const facade = eng.guiScriptSvc();
	assert.equal(typeof facade.getWindowPack, "function");
	assert.equal(typeof facade.windowPack, "function");
	const pack = facade.getWindowPack();
	assert.notEqual(pack, "", "a host-less boot resolves a pack");
	assert.equal(facade.windowPack(), pack, "both facade keys answer the same law");
	assert.equal(getWindowPack({ width: 640, height: 480, hasChu: () => false }), "GUIW");
	eng.dispose?.();
});

// ---- CACHE28-1/4/6: the teardown owns every module-level root ---------------------------

test("CACHE28-1: the ITM proficiency cache releases the caller's loadTable on cleanup", () => {
	// `getProficiency` keeps the caller's `loadTable` closure in a module static; that closure
	// reaches a whole boot scope, so PluginMgr's cleanup (which upstream runs at exit,
	// GemRB.cpp:59) must drop it (CACHE28-1).
	let reads = 0;
	const loader = (ref) => {
		reads += 1;
		// `getProficiency` reads proftype.2da column 0 through queryFieldSigned
		// (ITMImporter.cpp:GetProficiency).
		return ref === "proftype" ? { queryFieldSigned: () => 1, getRowCount: () => 1 } : null;
	};
	const item = () => ({ itemType: 3, price: 0, stackAmount: 0, longNameStrRef: 0, flags: 0 });
	importItem(item(), { loadTable: loader });
	const first = reads;
	importItem(item(), { loadTable: loader });
	assert.equal(reads, first, "the same loader is cached while it lives");
	PluginMgr.Get().runCleanup();
	importItem(item(), { loadTable: loader });
	assert.ok(reads > first, "the cleanup dropped the closure, so the table is re-read");
});

test("CACHE28-4/7: destroyInterface clears the label provider, the GUI dictionary and GUIDict", () => {
	setLabelFeatureProvider(() => true);
	setGuiDictionary(new Map([["Tooltips", 50]]));
	ScriptEngine.GUIDict.set(7, { stale: true });
	destroyInterface();
	assert.equal(labelFeature(1), false, "the label feature provider is uninstalled");
	assert.equal(getGuiDictionary().size, 0, "the GUI dictionary is a fresh map");
	assert.equal(ScriptEngine.GUIDict.size, 0, "ScriptEngine's scripting refs are gone");
});

// ---- WP28-6: SV_GAMEPATH is a resolvable path -------------------------------------------

test("WP28-6: SV_GAMEPATH answers '.' so HasMod reads ./weidu.log", () => {
	const seen = [];
	const svc = {
		getSystemVariable: (index) => (index === 3 ? "." : 0),
		readTextFile: (path) => {
			seen.push(path);
			return "~WIDESCREEN/SETUP-WIDESCREEN.TP2";
		},
	};
	assert.equal(hasMod(svc, "~WIDESCREEN/"), true);
	assert.deepEqual(
		seen,
		["./weidu.log"],
		"InterfaceConfig's GamePath default (InterfaceConfig.h:38)",
	);
	// An unset path answers the int 0 upstream (GUIScript.cpp:9709–9715); the probe still resolves.
	const seenAgain = [];
	assert.equal(
		hasMod({ getSystemVariable: () => 0, readTextFile: (p) => (seenAgain.push(p), "") }, "~X/"),
		false,
	);
	assert.deepEqual(seenAgain, ["./weidu.log"]);
});

// ---- CRE-27-2: a `None` script slot is written as blanks --------------------------------

test("CRE-27-2: a script slot holding None is written as eight NULs", () => {
	const cre = new Cre();
	cre.version = CRE_V1_0;
	cre.scripts = ["None", "MYSCRIPT", "", "", ""];
	const actor = importCreature(parseCre({ name: "t", bytes: serializeCre(cre) }), {
		getString: () => "",
	});
	assert.deepEqual(
		actor.creScripts.slice(0, 2),
		["None", "MYSCRIPT"],
		"the reader keeps the file's names",
	);
	assert.equal(
		actor.getScript(0, true),
		"",
		"SetScript skipped the None slot (Scriptable.cpp:133–138)",
	);
	const out = putActor(actor);
	const slot = (index) =>
		Buffer.from(out.subarray(0x248 + index * 8, 0x248 + (index + 1) * 8)).toString("latin1");
	assert.equal(slot(0), "\0\0\0\0\0\0\0\0", "None is blank, not the literal name");
	assert.equal(slot(1), "MYSCRIPT", "a real script survives");
});

// ---- TA28-1..5: the scroll bar and the font advance -------------------------------------

const bar = (frame = new Region(0, 0, 20, 100)) => new ScrollBar(frame, []);

test("TA28-1: a bar shorter than its chrome stores an unsigned value range", () => {
	// ScrollBar.h:70–83 — `SetValueRange(0, SliderPxRange())` takes a `value_t`, so the helper's
	// −15 becomes 4294967281. A 2 px bar with 6+6 px buttons and a 5 px thumb: 2 − 12 − 5 = −15.
	const sprite = (h) => ({ Frame: { x: 0, y: 0, w: 20, h } });
	const frames = [sprite(6), sprite(6), sprite(6), sprite(6), sprite(0), sprite(5)];
	const short = new ScrollBar(new Region(0, 0, 20, 2), frames);
	assert.equal(short.sliderPxRange(), -15, "the helper's own value is signed, like upstream's int");
	const [min, max] = short.getValueRange();
	assert.equal(min, 0);
	assert.equal(max, 4294967281, "the range stores the unsigned counterpart");
});

test("TA28-2: the thumb offset rounds a half away from zero", () => {
	// ScrollBar.cpp:44's `Round`: raw −0.5 must land on −1, where Math.round gives −0.
	const short = bar(new Region(0, 0, 20, 4)); // sliderPxRange() = 4 − 0 − 0 = 4? see below
	short.setValueRange(0, 16);
	short.value = 4;
	const raw = (short.sliderPxRange() / (short.max - short.min)) * short.value;
	const expected = Math.sign(raw) * Math.round(Math.abs(raw));
	assert.equal(short.axisPosFromValue().y, expected);
	// the half case, explicitly
	const half = bar(new Region(0, 0, 20, 100));
	half.sliderPxRange = () => -1;
	half.setValueRange(0, 2);
	half.value = 1;
	assert.equal(half.axisPosFromValue().y, -1, "std::round(-0.5) is -1, Math.round(-0.5) is -0");
});

test("TA28-3: ScrollBySteps narrows the range to int before clamping", () => {
	// ScrollBar.cpp:88–91 `Clamp<int>(val, range.first, range.second)`; BindDictVariable's default
	// range is (0, value_t max) (Control.h:169), so the upper bound narrows to −1 and the clamp
	// answers 0 for every step.
	const bound = bar();
	bound.stepIncrement = 2;
	bound.setValueRange(0, 0xffffffff);
	bound.setValue(3);
	bound.scrollBySteps(1);
	assert.equal(bound.getValue(), 0, "a huge default range collapses to 0");
	// a normal range still steps
	const normal = bar();
	normal.stepIncrement = 1;
	normal.setValueRange(0, 10);
	normal.setValue(4);
	normal.scrollBySteps(1);
	assert.equal(normal.getValue(), 5);
	assert.equal(normal.scrollBySteps(1) ?? normal.getValue(), 6);
});

test("TA28-4: an arrow press that cannot move the bar repaints nothing", () => {
	// ScrollBar.cpp:169–178 — no MarkDirty in either press branch; only SetValue's own
	// `MarkDirty` (Control.cpp:124–130) repaints, and only when the value moves.
	const at = bar();
	at.setValueRange(0, 10);
	at.setValue(0);
	let dirty = 0;
	const original = at.markDirty.bind(at);
	at.markDirty = () => {
		dirty += 1;
		original();
	};
	at.onMouseDown(new Point(2, 0)); // the up arrow, value already at the minimum
	assert.equal(at.state & UP_PRESS, UP_PRESS, "the press state is set");
	assert.equal(dirty, 0, "no repaint of its own");
	// ... while a press that moves the value repaints exactly once
	at.onMouseUp();
	dirty = 0;
	at.onMouseDown(new Point(2, at.frame.h - 1));
	assert.equal(dirty, 1, "one repaint, from SetValue");
});

test("TA28-5: StringSizeWidth truncates every glyph advance to ieWord", () => {
	// Font.cpp:553 `ieWord chrW = curGlyph.size.w;` — the first glyph is truncated too.
	const font = Object.create(Font.prototype);
	font.getGlyph = () => ({ size: { w: 70000 }, advance: 70000 });
	font.getKerningOffset = () => 0;
	assert.equal(font.stringSizeWidth("W"), 70000 & 0xffff);
	assert.equal(font.stringSizeWidth("WW"), (70000 & 0xffff) * 2);
});

// ---- CACHE28-2/5/6: the teardown owns the boot's module-level roots ---------------------------

test("CACHE28-6: a boot exposes an idempotent dispose that runs the whole teardown", async () => {
	// Upstream's teardown is `~Interface` (`Interface.cpp:676–699`) plus `RunCleanup`, and `main`
	// then exits (`GemRB.cpp:51–59`). A page that opens a second game never exits, so the port
	// needs the same teardown on the handle — and calling it twice must be safe.
	const eng = await bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		logger: quietLogger,
	});
	assert.equal(typeof eng.dispose, "function", "the host-callable teardown exists");
	eng.dispose();
	eng.dispose();
	assert.equal(ScriptEngine.GUIDict.size, 0, "the script registry stays empty");
	assert.equal(getGuiDictionary().size, 0, "the GUI dictionary stays empty");
	assert.equal(labelFeature(1), false, "the label provider stays uninstalled");
});

test("CACHE28-2/5: the teardown drops the boot's private module roots", () => {
	// Both slots are module-private, so the shape is what a headless test can pin; the byte
	// measurement lives in the audit (`grb-tmp/round28/teardown-retention/p20-*`).
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const handle = boot.slice(boot.indexOf("dispose() {", boot.indexOf("getWindowPack:")));
	assert.match(
		handle,
		/activeResourceCache\?\.dispose\?\.\(\);\s*\n\s*activeResourceCache = null;/,
		"dispose() drops the cache root, not only its memo maps (CACHE28-2)",
	);
	const iface = readFileSync(new URL("../src/core/Interface.js", import.meta.url), "utf8");
	const teardown = iface.slice(iface.indexOf("export function destroyInterface()"));
	assert.match(
		teardown,
		/setPvrzPageSource\(null\)/,
		"destroyInterface() drops the PVRZ page source (CACHE28-5)",
	);
	assert.match(
		teardown,
		/PluginMgr\.Get\(\)\.runCleanup\(\)/,
		"GemRB.cpp:59's cleanup runs at teardown",
	);
});
