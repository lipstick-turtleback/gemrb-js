// Round 1053: the faithful window-loading chain — WindowManager::LoadWindow
// (WindowManager.cpp:87–100) driving the CHUImporter GUIFactory
// (LoadWindowPack CHUImporter.cpp:479–495, GetWindow CHUImporter.cpp:377–475).
// Nothing in the host ever built a GUIFactory before this round, so the whole
// LoadWindow path was dead code; these pins make the seam real.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AnimationFactory, CycleEntry } from "../src/core/AnimationFactory.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlType } from "../src/core/GUI/Control.js";
import { getControl, getWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { WindowFlags, WindowPosition } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { Region } from "../src/core/Region.js";
import { Sprite2D } from "../src/core/Sprite2D.js";
import { SClassID } from "../src/includes/SClassID.js";
import {
	CHU_CONTROL,
	CHUImporter,
	createWindowFromChu,
	parseChu,
} from "../src/plugins/CHUImporter/CHUImporter.js";

const CHU_HEADER_SIZE = 20;
const CHU_WINDOW_SIZE = 28;
const CHU_CONTROL_SLOT = 64;

const encoder = new TextEncoder();

function writeResRef(bytes, offset, ref) {
	encoder.encodeInto(ref ?? "", bytes.subarray(offset, offset + 8));
}

/** Encode one control record (common 14-byte prefix + the fields we author). */
function controlRecord(c) {
	const bytes = new Uint8Array(CHU_CONTROL_SLOT);
	const w = new DataView(bytes.buffer);
	w.setUint32(0, c.controlId, true);
	w.setUint16(4, c.x ?? 0, true);
	w.setUint16(6, c.y ?? 0, true);
	w.setUint16(8, c.width ?? 0, true);
	w.setUint16(10, c.height ?? 0, true);
	w.setUint8(12, c.type);
	switch (c.type) {
		case CHU_CONTROL.BUTTON: // CHUImporter.cpp:41–116
			writeResRef(bytes, 14, c.image);
			bytes[22] = c.cycle ?? 0;
			bytes[23] = c.justification ?? 0;
			bytes[24] = c.frameUnpressed ?? 0;
			bytes[26] = c.framePressed ?? 1;
			bytes[28] = c.frameSelected ?? 0;
			bytes[30] = c.frameDisabled ?? 1;
			break;
		case CHU_CONTROL.LABEL: // CHUImporter.cpp:296–314
			w.setUint32(14, c.textStrRef ?? 0, true);
			writeResRef(bytes, 18, c.font);
			w.setUint32(26, c.textColour ?? 0, true);
			w.setUint32(30, c.backgroundColour ?? 0, true);
			w.setUint16(34, c.justification ?? 0x08 | 0x20, true); // left | top
			break;
		case CHU_CONTROL.TEXTAREA: // CHUImporter.cpp:267–281
			writeResRef(bytes, 14, c.fontMain);
			writeResRef(bytes, 22, c.fontInitials);
			w.setUint32(30, c.textColour ?? 0, true);
			w.setUint32(34, c.initialsColour ?? 0, true);
			w.setUint32(38, c.backgroundColour ?? 0, true);
			w.setUint32(42, c.scrollbarId ?? 0, true);
			break;
		case CHU_CONTROL.SCROLLBAR: // CHUImporter.cpp:356–372
			writeResRef(bytes, 14, c.image);
			w.setUint16(22, c.cycle ?? 0, true);
			w.setUint16(24, c.frameUpUnpressed ?? 0, true);
			w.setUint16(26, c.frameUpPressed ?? 1, true);
			w.setUint16(28, c.frameDownUnpressed ?? 2, true);
			w.setUint16(30, c.frameDownPressed ?? 3, true);
			w.setUint16(32, c.frameTrough ?? 4, true);
			w.setUint16(34, c.frameSlider ?? 5, true);
			w.setUint32(36, c.textareaId ?? 0, true);
			break;
		default:
			break;
	}
	return bytes;
}

/** Encode a whole CHU pack: header, window table, control table, records. */
function chuBytes(pack) {
	const { windows, controls } = pack;
	const controlsOffset = CHU_HEADER_SIZE + windows.length * CHU_WINDOW_SIZE;
	const recordsOffset = controlsOffset + controls.length * 8;
	const bytes = new Uint8Array(recordsOffset + controls.length * CHU_CONTROL_SLOT);
	const view = new DataView(bytes.buffer);
	encoder.encodeInto("CHUIV1  ", bytes.subarray(0, 8));
	view.setUint32(8, windows.length, true);
	view.setUint32(12, controlsOffset, true); // control table offset
	view.setUint32(16, CHU_HEADER_SIZE, true); // window table offset
	for (const [i, w] of windows.entries()) {
		const o = CHU_HEADER_SIZE + i * CHU_WINDOW_SIZE;
		view.setUint16(o + 0, w.windowId, true);
		view.setUint16(o + 4, w.x ?? 0, true);
		view.setUint16(o + 6, w.y ?? 0, true);
		view.setUint16(o + 8, w.width, true);
		view.setUint16(o + 10, w.height, true);
		view.setUint16(o + 12, w.backgroundFlag ?? 0, true);
		view.setUint16(o + 14, w.controlCount, true);
		writeResRef(bytes, o + 16, w.backgroundMos);
		view.setUint16(o + 24, w.firstControlIndex, true);
	}
	for (const [i, c] of controls.entries()) {
		const rec = recordsOffset + i * CHU_CONTROL_SLOT;
		view.setUint32(controlsOffset + i * 8, rec, true);
		view.setUint32(controlsOffset + i * 8 + 4, CHU_CONTROL_SLOT, true); // length
		bytes.set(controlRecord(c), rec);
	}
	return bytes;
}

// The GUIW loot-window shape (GUICommon.py OpenContainerWindow drives buttons
// 0–12, bars 52/53, labels 54 and the done button 51): a button, a label and a
// textarea/scrollbar pair, enough to pin control creation and linking.
const LOOT_WINDOW = {
	windowId: 8,
	x: 5,
	y: 6,
	width: 100,
	height: 50,
	firstControlIndex: 0,
	controlCount: 4,
};
const LOOT_CONTROLS = [
	{
		controlId: 0,
		type: CHU_CONTROL.BUTTON,
		x: 4,
		y: 4,
		width: 20,
		height: 20,
		image: "BUTTON",
	},
	{
		controlId: 54,
		type: CHU_CONTROL.LABEL,
		x: 40,
		y: 4,
		width: 40,
		height: 12,
		textStrRef: 1403,
		font: "NUMBER",
	},
	{
		controlId: 4,
		type: CHU_CONTROL.TEXTAREA,
		x: 0,
		y: 26,
		width: 80,
		height: 20,
		fontMain: "NORMAL",
		fontInitials: "NORMAL",
	},
	{
		controlId: 5,
		type: CHU_CONTROL.SCROLLBAR,
		x: 80,
		y: 26,
		width: 8,
		height: 20,
		image: "SCROLL",
		textareaId: 4,
	},
];

const PACK_A = chuBytes({
	windows: [LOOT_WINDOW, { ...LOOT_WINDOW, windowId: 0, controlCount: 0, firstControlIndex: 4 }],
	controls: LOOT_CONTROLS,
});
// The same window numbers under a different pack name with only window 7 —
// exercises the CHUImporter pack switch (LoadWindowPack re-reads when the ref
// differs, CHUImporter.cpp:479–495).
const PACK_B = chuBytes({
	windows: [{ windowId: 7, x: 0, y: 0, width: 10, height: 10, controlCount: 0 }],
	controls: [],
});

const frames = Array.from({ length: 6 }, () => new Sprite2D());
const scrollFactory = new AnimationFactory(
	"SCROLL",
	frames,
	[new CycleEntry(1, 0), new CycleEntry(6, 1)],
	[0, 1, 2, 3, 4, 5],
);

const font = { LineHeight: 12 };
const SCREEN = { w: 800, h: 600 };

function makeManager(bytes) {
	const seen = [];
	const services = {
		getScreenSize: () => SCREEN,
		getMilliseconds: () => 0,
		getBytes(ref, type) {
			seen.push([ref, type]);
			return bytes.get(ref) ?? null;
		},
		getString: (ref) => `str:${ref}`,
		getFont: () => font,
		getButtonFont: () => font,
		getAnimationFactory: (ref) => (ref === "SCROLL" ? scrollFactory : null),
		hasFeature: () => false,
	};
	const manager = new WindowManager(services);
	const factory = manager.setGUIFactory(new CHUImporter(services));
	return { manager, factory, seen };
}

// The scripting alias table is process-global (GUIScriptInterface.cpp), so every
// test names its packs freshly; otherwise a window from an earlier test answers
// the alias lookup and the assertion below would pin the wrong window.
let packSeq = 0;
function freshPacks() {
	packSeq += 1;
	const nameA = `PACK_A${packSeq}`;
	const nameB = `PACK_B${packSeq}`;
	const bytes = new Map([
		[nameA, PACK_A],
		[nameB, PACK_B],
	]);
	return { nameA, nameB, bytes };
}

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(m);
		},
		flush() {},
	});
	// Upstream's main gate is `msg.level >= LL` (Logging.cpp:80), so INTERNAL(-1)
	// is the floor that lets ERROR and WARNING through.
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

test("setGUIFactory wires the factory's back-reference to the manager", () => {
	const { manager, factory } = makeManager(new Map());
	// GUIFactory::SetWindowManager (GUIFactory.h) — the factory creates windows
	// into the manager that owns it (WindowManager.cpp:87–100).
	assert.equal(factory.winmgr, manager);
	assert.equal(manager.guifact, factory);
});

test("LoadWindow loads the pack, instantiates the CHU window and focuses it", () => {
	const { nameA, bytes } = freshPacks();
	const { manager, factory, seen } = makeManager(bytes);
	const win = manager.loadWindow(8, nameA, WindowPosition.Bottom | WindowPosition.Hmid);
	assert.ok(win, "window 8 loaded through the factory");
	// LoadWindowPack read the pack through the GameData stream seam.
	assert.deepEqual(seen[0], [nameA, SClassID.IE_CHU_CLASS_ID]);
	assert.equal(factory.winPack, nameA);
	assert.equal(factory.getWindowsCount(), 2);
	// The authored frame size survives; SetPosition anchors it (Window.cpp:262–280).
	assert.equal(win.frame.w, 100);
	assert.equal(win.frame.h, 50);
	assert.equal(win.frame.x, 400 - 50);
	assert.equal(win.frame.y, 600 - 50);
	// GUIScript.cpp:527–529 — the GemRB.LoadWindow binding turns AlphaChannel on.
	assert.ok(win.flags & WindowFlags.AlphaChannel);
	// GUIFactory.cpp:14–22 — the (pack, windowId) scripting alias.
	assert.equal(getWindow(8, nameA), win);
	assert.ok(manager.windows.includes(win));
	assert.equal(manager.getFocusWindow(), win);
	// CHUImporter::GetWindow instantiated the controls with their own aliases.
	const button = win.getControl(0);
	assert.ok(button instanceof Button);
	assert.equal(getControl(0, win), button);
	const label = win.getControl(54);
	assert.ok(label instanceof Label);
	assert.equal(label.text, "str:1403");
	const area = win.getControl(4);
	assert.equal(area.ControlType, ControlType.TEXTAREA);
	// The linked scrollbar resolves through the authored ids (CHUImporter.cpp:356–372).
	assert.equal(area.scrollbar, win.getControl(5));
	assert.equal(area.scrollbar.textareaId, 4);
});

test("LoadWindow reuses the aliased window instead of instantiating twice", () => {
	const { nameA, bytes } = freshPacks();
	const { manager } = makeManager(bytes);
	const first = manager.loadWindow(8, nameA, WindowPosition.Bottom | WindowPosition.Hmid);
	const second = manager.loadWindow(8, nameA, WindowPosition.Top | WindowPosition.Left);
	// GetWindow(windowId, group) hits the alias first (WindowManager.cpp:95–98).
	assert.equal(second, first);
	assert.equal(manager.windows.length, 1);
	assert.equal(first.frame.x, 0);
	assert.equal(first.frame.y, 0);
	assert.equal(manager.getFocusWindow(), first);
});

test("LoadWindow refuses an unknown pack and reports it on both sides", () => {
	const { manager, factory } = makeManager(new Map());
	let win;
	const lines = captureLogs(() => {
		win = manager.loadWindow(8, "MISSING", WindowPosition.Bottom);
	});
	assert.equal(win, null);
	assert.equal(manager.windows.length, 0);
	assert.equal(factory.winPack, "");
	// CHUImporter.cpp:479–495 logs the missing stream, LoadWindow logs the refusal.
	assert.ok(
		lines.some(
			(m) =>
				m.owner === "CHUImporter" && m.level === LogLevel.ERROR && m.message.includes("MISSING"),
		),
		"CHUImporter logged the missing pack",
	);
	assert.ok(
		lines.some(
			(m) => m.owner === "GUI" && m.level === LogLevel.ERROR && m.message.includes("MISSING"),
		),
		"LoadWindow logged the unavailable pack",
	);
});

test("LoadWindow of a window the pack does not contain creates nothing", () => {
	const { nameA, bytes } = freshPacks();
	const { manager, factory } = makeManager(bytes);
	const win = manager.loadWindow(42, nameA, WindowPosition.Bottom);
	assert.equal(win, null);
	assert.equal(manager.windows.length, 0);
	// The pack itself loaded (CHUImporter.cpp:477 GetWindowsCount).
	assert.equal(factory.getWindowsCount(), 2);
});

test("Loading another pack re-reads the stream and keeps both window aliases", () => {
	const { nameA, nameB, bytes } = freshPacks();
	const { manager, factory, seen } = makeManager(bytes);
	const loot = manager.loadWindow(8, nameA, WindowPosition.Bottom | WindowPosition.Hmid);
	const other = manager.loadWindow(7, nameB, WindowPosition.Top | WindowPosition.Left);
	assert.ok(other, "window 7 loaded from the second pack");
	assert.equal(other.windowId, 7);
	assert.equal(factory.winPack, nameB);
	assert.equal(factory.getWindowsCount(), 1);
	// CHUImporter.cpp:479–495: a different ref re-reads and re-parses the pack.
	assert.deepEqual(
		seen.map(([ref]) => ref),
		[nameA, nameB],
	);
	// The aliased PACK_A window is still reachable and was not duplicated.
	assert.deepEqual(
		manager.windows.map((w) => w.windowId),
		[7, 8],
	);
	assert.equal(manager.loadWindow(8, nameA, WindowPosition.Bottom), loot);
	assert.equal(manager.windows.length, 2);
	// Re-anchored, still the same object from the first pack.
	assert.equal(loot.frame.y, 600 - 50);
});

test("A CHU window built through the factory matches the direct path", () => {
	const { nameA, bytes } = freshPacks();
	const { manager } = makeManager(bytes);
	const viaFactory = manager.loadWindow(8, nameA, WindowPosition.Bottom);
	const direct = createWindowFromChu(parseChu(PACK_A, "PACK_DIRECT"), 0, {
		windowManager: new WindowManager({ getScreenSize: () => SCREEN }),
		getString: (r) => `str:${r}`,
		getFont: () => font,
		getAnimationFactory: (ref) => (ref === "SCROLL" ? scrollFactory : null),
	});
	assert.deepEqual(
		viaFactory.contentView.subViews.map((c) => c.controlId),
		direct.contentView.subViews.map((c) => c.controlId),
	);
	// Window ids are aliased per pack group, so the alias still resolves.
	assert.ok(getWindow(8, nameA));
});

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("the authored GUIW packs really carry the Container window 8", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { extToType } = await import("../src/core/Resources/resource-types.js");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const services = {
		// The same synchronous GameData read the host wires (ResourceManager.cpp:166).
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		getScreenSize: () => SCREEN,
		getMilliseconds: () => 0,
		getString: (ref) => `str:${ref}`,
		getFont: (ref) => eng.getFont?.(ref) ?? null,
		getButtonFont: () => eng.getButtonFont?.() ?? null,
		getAnimationFactory: (ref) => eng.cache.peekBamFactory?.(ref) ?? null,
		getBackgroundSprite: (ref) => eng.cache.peekMosSprite?.(ref) ?? null,
		hasFeature: eng.gameData?.services?.hasFeature ?? (() => false),
		scrollbarTemplate: eng.cache.peekScrollbarTemplate?.() ?? null,
	};
	const manager = new WindowManager(services);
	const factory = manager.setGUIFactory(new CHUImporter(services));
	// GUICommon.py:48–71 resolves the pack by screen size; both variants carry the
	// same authored window numbers, so the Container script works on either.
	const authored = { GUIW: 19, GUIW10: 18 };
	for (const [pack, controlCount] of Object.entries(authored)) {
		assert.ok(factory.loadWindowPack(pack), `${pack} loads through the stream seam`);
		const win = manager.loadWindow(8, pack, WindowPosition.Bottom | WindowPosition.Hmid);
		assert.ok(win, `${pack} window 8 loaded`);
		assert.equal(getWindow(8, pack), win);
		// Container.py drives buttons 0–13 (item slots) plus the done button 51.
		for (const id of [0, 5, 10, 12, 13, 51]) {
			assert.ok(win.getControl(id), `${pack} has control ${id}`);
		}
		// The two loot scrollbars (52/53) exist as ScrollBar controls.
		for (const id of [52, 53]) {
			assert.equal(win.getControl(id)?.ControlType, ControlType.SCROLLBAR);
		}
		assert.equal(win.contentView.subViews.length, controlCount);
		// Window.cpp:262–280 anchors the authored 640-wide pack in an 800×600 screen.
		assert.equal(win.frame.w, pack === "GUIW" ? 640 : 1024);
		assert.ok(win.flags & WindowFlags.AlphaChannel);
	}
});
