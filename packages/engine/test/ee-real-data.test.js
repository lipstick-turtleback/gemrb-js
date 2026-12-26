// SPDX-License-Identifier: GPL-2.0-or-later
// Real-data verification against Baldur's Gate II: Enhanced Edition (local-only,
// gitignored). Enable with GRB_TEST_EE=1. Re-verifies parser quality on the EE
// corpus: CRE/ITM/SPL/STO must parse cleanly and CRE must round-trip byte-identically.
// EE stores dialog.tlk under lang/en_US (UTF-8); the TLK loader handles that.

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { logFormat } from "../src/core/Logging/MainLogger.js";
import { openBifArchive } from "../src/index.js";
import { importCreature, parseCre, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";
import { parseItm } from "../src/plugins/ITMImporter/ITMImporter.js";
import { parseSpl } from "../src/plugins/SPLImporter/SPLImporter.js";
import { parseSto } from "../src/plugins/STOImporter/STOImporter.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

async function entries(bif, sig) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const fs = new NodeFilesystem(GAME);
	const file = await fs.open(`data/${bif}`);
	const ar = await openBifArchive(file);
	const out = [];
	for (const e of ar.fileEntries) {
		const bytes = ar.reader.data.subarray(e.dataOffset, e.dataOffset + e.fileSize);
		if (bytes.subarray(0, 8).join() === sig) out.push({ name: String(e.locator), bytes });
	}
	await file.close();
	return out;
}
const SIG = {
	cre: "67,82,69,32,86,49,46,48",
	itm: "73,84,77,32,86,49,32,32",
	spl: "83,80,76,32,86,49,32,32",
	sto: "83,84,79,82,86,49,46,48",
};

test("the host can put the message window's font over heads; without a choice it is FLOATTXT", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	for (const [OverheadFont, used] of [
		["NORMAL", "NORMAL"],
		["NOSUCH", "FLOATTXT"],
		[undefined, "FLOATTXT"],
	]) {
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(GAME),
			compression,
			config: { gamePath: GAME, worldMap: "FONTPROB", OverheadFont },
			logger: { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 },
		});
		assert.equal(eng.getOverheadFont(), eng.getFont(used), `${OverheadFont}`);
		assert.equal(eng.getTextFont(), eng.getFont("FLOATTXT"), "the engine's own answer stays");
	}
});

test("EE overhead font draws black outline and white ink from the authored BAM palette", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { PrintColors } = await import("../src/core/GUI/TextSystem/Font.js");
	const { ColorBlack, ColorWhite } = await import("../src/core/RGBAColor.js");
	const { Region } = await import("../src/core/Region.js");
	const { BlitFlags } = await import("../src/core/Sprite2D.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME, worldMap: "FONTPROB" },
		logger: { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 },
	});
	const font = eng.getTextFont();
	assert.equal(font, eng.getFont("FLOATTXT"));
	assert.equal(font, eng.cache.peekBamFont("FLOATTXT", true));
	assert.notEqual(font, eng.cache.peekBamFont("FLOATTXT", false));
	const glyph = font.findGlyph("F".charCodeAt(0));
	const blits = [];
	font.drawGlyph(
		glyph,
		new Region(0, 0, glyph.size.w, glyph.size.h),
		new PrintColors(ColorWhite, ColorBlack),
		{
			blitSpriteRegion: (sprite, _src, _dst, flags, color) => blits.push([sprite, flags, color]),
		},
	);
	const [[outline, outlineFlags, outlineColor], [ink, inkFlags, inkColor]] = blits;
	assert.equal(outlineFlags, BlitFlags.BLENDED | BlitFlags.COLOR_MOD);
	assert.equal(inkFlags, BlitFlags.ADD | BlitFlags.COLOR_MOD);
	assert.ok(outlineColor.equals(ColorBlack));
	assert.ok(inkColor.equals(ColorWhite));
	const fg = [];
	for (let i = 0; i < outline.pixels.length; i += 4) {
		if (outline.pixels[i + 3] !== 0) fg.push([outline.pixels[i], ink.pixels[i]]);
	}
	assert.ok(fg.some(([source, inverted]) => source === 0 && inverted === 255));
	assert.ok(fg.some(([source, inverted]) => source === 255 && inverted === 0));
});

test("EE CRE corpus round-trips byte-identically", { skip }, async () => {
	const cres = await entries("25Creatures.bif", SIG.cre);
	assert.ok(cres.length > 500, `expected 500+ EE CREs, got ${cres.length}`);
	for (const { name, bytes } of cres) {
		const out = serializeCre(parseCre({ name, bytes }));
		assert.equal(out.length, bytes.length, `${name} length`);
		assert.ok(
			out.every((v, i) => v === bytes[i]),
			`${name} round-trip`,
		);
	}
});

test("EE ITM/SPL/STO corpora parse without error", { skip }, async () => {
	for (const [bif, sig, fn, min] of [
		["25Items.bif", SIG.itm, parseItm, 400],
		["25Spells.bif", SIG.spl, parseSpl, 300],
		["25Store.bif", SIG.sto, parseSto, 20],
	]) {
		const list = await entries(bif, sig);
		assert.ok(list.length > min, `${bif}: expected ${min}+, got ${list.length}`);
		for (const { name, bytes } of list) fn({ name, bytes });
	}
});

test("EE MOS V2 resolves compressed pages through the game resource search path", {
	skip,
}, async () => {
	const { createResourceCache } = await import("../src/boot.js");
	const { createGameSources, createWindowFromChu, extToType, parseChu } = await import(
		"../src/index.js"
	);
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME),
		{ gamePath: GAME },
		{ compression },
	);
	const cache = createResourceCache(scheduler, { compression });
	for (const [chuRef, name, width, height] of [
		["START", "START", 1024, 768],
		["GUIINV", "INVENTOR", 864, 710],
	]) {
		const bytes = scheduler.getBytesSync(chuRef, extToType("chu"));
		assert.ok(bytes, chuRef);
		const chu = parseChu(bytes, chuRef);
		const i = chu.windows.findIndex((w) => w.backgroundFlag === 1 && w.backgroundMos === name);
		assert.notEqual(i, -1, name);
		const win = createWindowFromChu(chu, i, { getBackgroundSprite: cache.peekMosSprite });
		const { Frame: frame, pixels } = win.background;
		assert.equal(frame.w, width);
		assert.equal(frame.h, height);
		assert.ok(
			pixels.some((v, i) => i % 4 === 3 && v === 255),
			name,
		);
		assert.ok(
			pixels.some((v, i) => i % 4 !== 3 && v !== pixels[i % 4]),
			name,
		);
	}
});

test("EE BAM factories decode PVRZ frames and preserve empty FLT slots", { skip }, async () => {
	const { createResourceCache } = await import("../src/boot.js");
	const { createGameSources } = await import("../src/index.js");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME),
		{ gamePath: GAME },
		{ compression },
	);
	const unexpected = (...args) => assert.fail(args.join(" "));
	const cache = createResourceCache(scheduler, {
		compression,
		logger: { warning: unexpected, once: unexpected },
	});
	const icon = cache.peekBamFactory("1CHELM01");
	const frame = icon.getFrame(0);
	assert.equal(icon.bam.version, "V2");
	assert.ok(frame.pixels.some((value, index) => index % 4 === 3 && value > 0));

	const actor = cache.peekBamFactory("NBEGHG1E");
	assert.equal(actor.getFrameCount(), 72);
	assert.equal(actor.FLTable.length, 460);
	assert.equal(actor.FLTable[402], 0xffff);
	const cycle = actor.cycles.findIndex(
		(c) => c.FirstFrame <= 402 && c.FirstFrame + c.FramesCount > 402,
	);
	assert.notEqual(cycle, -1);
	assert.equal(actor.getFrame(402 - actor.cycles[cycle].FirstFrame, cycle), null);
});

test("EE options sliders resolve both knob sprites and their track from the install", {
	skip,
}, async () => {
	const { createResourceCache } = await import("../src/boot.js");
	const { CHU_CONTROL, createGameSources, createWindowFromChu, extToType, parseChu } = await import(
		"../src/index.js"
	);
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME),
		{ gamePath: GAME },
		{ compression },
	);
	const ref = "GUIOPT";
	const chu = parseChu(scheduler.getBytesSync(ref, extToType("chu")), ref);
	const cache = createResourceCache(scheduler, { compression });
	const i = chu.windows.findIndex((win) =>
		chu.controls
			.slice(win.firstControlIndex, win.firstControlIndex + win.controlCount)
			.some((c) => c.type === CHU_CONTROL.SLIDER),
	);
	assert.notEqual(i, -1);
	const win = createWindowFromChu(chu, i, {
		getBackgroundSprite: cache.peekMosSprite,
		getAnimationFactory: cache.peekBamFactory,
	});
	const sliders = win.contentView.subViews.filter((c) => c.ControlType === CHU_CONTROL.SLIDER);
	assert.ok(sliders.length > 0);
	for (const slider of sliders) {
		assert.ok(slider.background?.Frame.w > 0);
		assert.ok(slider.knobImages.every((image) => image?.Frame.w > 0));
		assert.ok(slider.knobStep > 0 && slider.knobStepsCount > 0);
	}
});

test("EE inventory bars scroll text laid out with the authored BAM fonts", {
	skip,
}, async () => {
	const { createResourceCache } = await import("../src/boot.js");
	const { CHU_CONTROL, createGameSources, createWindowFromChu, extToType, parseChu } = await import(
		"../src/index.js"
	);
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME),
		{ gamePath: GAME },
		{ compression },
	);
	const cache = createResourceCache(scheduler, { compression });
	const chu = parseChu(scheduler.getBytesSync("GUIINV", extToType("chu")), "GUIINV");
	const i = chu.windows.findIndex((w) => w.windowId === 2);
	const template = cache.peekScrollbarTemplate();
	const factory = cache.peekBamFactory("GUISCRCW");
	assert.deepEqual(
		template.frames,
		[0, 1, 2, 3, 5, 4].map((index) => factory.getFrame(index)),
	);
	const win = createWindowFromChu(chu, i, {
		getAnimationFactory: cache.peekBamFactory,
		getFont: cache.peekBamFont,
		scrollbarTemplate: template,
	});
	assert.notEqual(win.vscroll, template);
	assert.equal(win.vscroll.frames, template.frames);
	const bars = [...win.controls].filter(
		(control) =>
			control.ControlType === CHU_CONTROL.SCROLLBAR &&
			control.controlId != null &&
			// The window itself is a ScrollView with its default SBGLOB bar
			// (ScrollView.cpp:99,111–146); Window::SubviewAdded tracks it in
			// Window::Controls like any control (Window.cpp:79–85, View.cpp:422–426).
			control !== win.vscroll,
	);
	assert.equal(bars.length, 6);
	for (const bar of bars) {
		assert.equal(bar.frames.length, 6);
		assert.ok(bar.frames.every((frame) => frame?.Frame.w > 0));
	}
	// ScrollBar.cpp:37–40 — SliderPxRange is raw: bar 89's frame is 2 px short of
	// buttons+thumb, so the travel is -2, not clamped to 0
	for (const [barId, textId, travel] of [
		[81, 77, 14],
		[89, 64, -2],
	]) {
		const bar = bars.find((c) => c.controlId === barId);
		// The bar↔area link is the CHU record, resolved at import (CHUImporter.cpp:274–288):
		// read the area by its own control id, not through a bar back-pointer (W18-S5-08).
		const area = win.getControl(textId);
		assert.equal(area.controlId, textId);
		assert.equal(area.scrollbar, bar);
		assert.ok(area.font.LineHeight > 0);
		assert.equal(bar.stepIncrement, area.font.LineHeight);
		const { scrollview } = area;
		assert.equal(bar.superView, scrollview);
		assert.equal(bar.isVisible(), false);
		assert.equal(bar.sliderPxRange(), travel);
		area.setText("A line of inventory text.\n".repeat(20));
		// ClearText rebuilds the TextContainer (TextArea.cpp:729–750), so read the
		// live one after every set.
		assert.equal(bar.isVisible(), true);
		assert.equal(bar.max, area.textContainer.frame.h - scrollview.frame.h);
		assert.ok(bar.onMouseWheelScroll({ y: -1 }));
		assert.equal(scrollview.scrollOffset().y, -bar.stepIncrement);
		area.setText("Short text");
		// one line: a single region at one y-offset (r1208 layout law)
		assert.equal(
			[...new Set(area.textContainer.layout.flatMap((l) => l.regions.map((r) => r.region.y)))]
				.length,
			1,
		);
		assert.equal(scrollview.scrollOffset().y, 0);
		assert.equal(bar.isVisible(), false);
	}
});

test("EE record window shows localized actor stats and scrolls with the wheel and focused keys", {
	skip,
}, async () => {
	const { createResourceCache, createTlkStringCache } = await import("../src/boot.js");
	const {
		bindRecordsWindow,
		createGameSources,
		createWindowFromChu,
		EventMgr,
		EventType,
		extToType,
		GameData,
		GEM_KEY,
		GEM_MB,
		IE,
		parseChu,
		PCStatsStruct,
		Point,
		updateActorDescription,
	} = await import("../src/index.js");
	const { TLKImporter } = await import("../src/plugins/TLKImporter/TLKImporter.js");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const filesystem = new NodeFilesystem(GAME);
	const { scheduler } = await createGameSources(filesystem, { gamePath: GAME }, { compression });
	const cache = createResourceCache(scheduler, { compression });
	const tokens = new Map();
	const { getEntry } = createTlkStringCache(filesystem);
	const tlk = new TLKImporter({ getEntry, getTokenDictionary: () => tokens });
	const getString = (ref) => tlk.getString(ref);
	const chu = parseChu(scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
	const i = chu.windows.findIndex((window) => window.windowId === 2);
	const windowServices = {
		getAnimationFactory: cache.peekBamFactory,
		getBackgroundSprite: cache.peekMosSprite,
		getFont: cache.peekBamFont,
		getString,
		scrollbarTemplate: cache.peekScrollbarTemplate(),
	};
	const win = createWindowFromChu(chu, i, windowServices);
	const gameData = new GameData({ loadTable: cache.peekTable });
	const actor = {
		getStat: (stat) =>
			({ [IE.IE_LORE]: -5, [IE.IE_SAVEVSDEATH]: 12, [IE.IE_RESISTFIRE]: 12 })[stat] ?? 0,
		getBase: () => 14,
	};
	const recordServices = { getString, gameType: "bg2ee", gameData };
	updateActorDescription(win, actor, recordServices);
	const area = win.getControl(45);
	assert.ok(getString(17380));
	assert.ok(area.text.includes(`${getString(9459)}: 0`));
	assert.ok(area.text.includes(`${getString(17380)}: 12 (-2)`));
	assert.ok(area.text.includes(`${getString(32213)}: 12%`));
	assert.ok(area.scrollbar.isVisible());
	// Window::DispatchEvent takes screen-space positions (Window.cpp:515) and
	// converts once per hop; the record window sits at x=80, so build it via
	// ToScreen (view→super chain + the window's own origin), not ToWindow.
	const pos = area.convertPointToScreen(new Point(24, 24));
	assert.equal(
		win.dispatchEvent({ type: EventType.MouseScroll, pos, deltaX: 0, deltaY: -1 }),
		true,
	);
	assert.equal(area.scrollview.scrollOffset().y, -area.font.LineHeight);
	area.scrollTo(new Point());
	win.setFocused(area);
	assert.equal(win.dispatchEvent({ type: EventType.KeyDown, keycode: GEM_KEY.DOWN, mod: 0 }), true);
	assert.equal(area.scrollview.scrollOffset().y, -10);
	area.scrollTo(new Point());
	win.setFocused(area.scrollbar);
	assert.equal(win.dispatchEvent({ type: EventType.KeyDown, keycode: GEM_KEY.DOWN, mod: 0 }), true);
	assert.equal(area.scrollview.scrollOffset().y, -area.font.LineHeight);
	updateActorDescription(win, { ...actor, getStat: () => 0 }, recordServices);
	assert.equal(area.text.includes(getString(32213)), false);
	assert.equal(area.scrollview.scrollOffset().y, 0);

	const manager = win.manager;
	const imoen = importCreature(cache.peekCreature("IMOEN10"));
	const pc = {
		PCStats: new PCStatsStruct(),
		getLongName: () => "From the party",
		getStat: (stat) => (stat === IE.IE_CLASS ? 2 : 0),
		getVerbalConstant: (index) => imoen.getVerbalConstant(index),
	};
	const game = {
		getPartySize: () => 1,
		getPC: () => pc,
		gameTime: 4500,
		services: { getTokenDictionary: () => tokens },
	};
	bindRecordsWindow(win, pc, {
		getString,
		// The biography page asks the game family (GUIRECCommon.py:26–28); this bag is a partial
		// facade, so it names the install it was booted from.
		gameType: "bg2ee",
		game,
		gameData,
		time: { defaultTicksPerSec: 15 },
		// GemRB_GetGameTime (GUIScript.cpp:4775–4781) divides ticks by defaultTicksPerSec; GemRB.SetToken publishes
		// the GAMEDAYS/HOUR the information page's date label is composed from (:3909–3922).
		GetGameTime: () => Math.trunc(game.gameTime / 15),
		SetToken: (name, value) => tokens.set(name, String(value)),
		loadWindow: (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((window) => window.windowId === id),
				{
					...windowServices,
					windowManager: manager,
				},
			),
	});
	const button = win.getControl(1);
	assert.equal(button.text, getString(11946));
	const click = (control) => {
		const { w, h } = control.frame;
		const p = control
			.convertPointToWindow(new Point(Math.floor(w / 2), Math.floor(h / 2)))
			.add(control.window.frame.origin);
		for (const down of [true, false]) {
			manager.dispatchEvent({
				...EventMgr.createMouseBtnEvent(p, GEM_MB.ACTION, down),
				buttonStates: down ? GEM_MB.ACTION : 0,
			});
		}
	};
	click(button);
	const modal = manager.modalWindow();
	assert.equal(modal.windowId, 4);
	assert.equal(modal.background.Frame.w, 864);
	assert.equal(modal.getControl(0x10000000).text, "From the party");
	assert.equal(modal.getControl(0x10000018).text, "Fighter");
	assert.equal(modal.getControl(0x10000006).text, "1 hour");
	const done = modal.getControl(24);
	assert.equal(done.text, getString(11973));
	click(modal.getControl(26));
	const biography = manager.modalWindow();
	assert.equal(biography.windowId, 12);
	assert.equal(biography.background.Frame.w, 864);
	assert.equal(imoen.getVerbalConstant(74), 10233);
	assert.ok(getString(10233).length > 500);
	assert.equal(biography.getControl(0).text, getString(10233));
	assert.equal(biography.focusedView(), biography.getControl(0));
	// The old pin here was `bar.textarea === TextArea` — a field upstream never had
	// (core/GUI/ScrollBar.h declares no back-pointer). TextArea::SetScrollbar
	// (TextArea.cpp:652–660) wires the bar into the TextArea's ScrollView, so that is
	// the link to pin (and the operands stay scalars: comparing engine objects is what
	// grew a test process past 1.2 GiB, see packages/test-kit/src/assert-bounds.js).
	assert.equal(biography.getControl(0).scrollview.vscroll, biography.getControl(1));
	click(biography.getControl(2));
	assert.equal(manager.getFocusWindow(), modal);
	click(done);
	assert.equal(manager.getFocusWindow(), win);
});

test("EE boot and area loading report only the known startup diagnostics", {
	skip,
}, async () => {
	const { bootEngine, composeAreaView, extToType } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const seen = [];
	const rec =
		(lvl) =>
		(owner, fmt, ...args) =>
			seen.push(`${lvl} [${owner}] ${logFormat(fmt, ...args)}`);
	const logger = {
		warning: rec("WARN"),
		error: rec("ERROR"),
		fatal: rec("FATAL"),
		once: (_k, lvl, owner, fmt, ...args) => rec(lvl)(owner, fmt, ...args),
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger,
		getMilliseconds: () => 0,
	});
	// The headless harness has no video driver; gemprjtl.ids may additionally name
	// SPCONEFI without providing a .PRO.
	const hasCone = eng.scheduler.hasSync("SPCONEFI", extToType("pro"));
	// Which of the accepted lines appear depends on how much of the game a previous test
	// already loaded (the cache and the 2DA store are shared), so this asserts the *set*:
	// every line must be one of the audited ones (docs/engine/verification/known-issues.md), and the
	// unconditional ones must all be there. A line coming back from the dead — e.g. the
	// GUIScript-only `UpdateMasterScript: worldmap pair …` warning boot used to emit (r1473)
	// — is not in the set and fails here.
	const KNOWN = new Set([
		"WARN [Core] No Video Driver Available (headless harness).",
		// r1625: rule-12 boot line when the harness injects no audio service
		// (docs/engine/verification/known-issues.md, Platform / host).
		"WARN [Core] No Audio Driver Available (headless harness).",
		"WARN [ResourceManager] Couldn't find PRO 'SPCONEFI'.",
		// BG2:EE ships these tables with a "2DA V2.0" signature; upstream warns on
		// anything but "2DA V1.0" and still parses (2DAImporter.cpp:25–30, r1390).
		"WARN [2DAImporter] Bad signature (CLASTEXT)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (KITLIST)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (NUMWSLOT)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (CLSWPBON)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (SKILLDEX)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (NPCLEVEL)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (WEAPPROF)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (INTMOD)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (HPCLASS)! Complaining, but not ignoring...",
		// read during boot since r1483 (Interface::ReadMusicTable, Interface.cpp:1116)
		"WARN [2DAImporter] Bad signature (SONGLIST)! Complaining, but not ignoring...",
		"WARN [2DAImporter] Bad signature (STATDESC)! Complaining, but not ignoring...", // STATEICON-1 reads it with the fonts
		// EE's keymap.ini binds 'a' twice; upstream warns and keeps the first (KeyMap.cpp:69–70, r1403)
		"WARN [KeyMap] Ignoring key a",
		// r1639: AddGameOverrides passes flags = 0 for the game folders (Interface.cpp:221–278),
		// and a stock BG2:EE install has no lang/en_US/movies, sounds/, portraits/ or override/
		// at the game root — upstream logs exactly these four lines and carries on.
		"WARN [ResourceManager] Invalid path given: lang/en_US/movies (Movies i18n)",
		"WARN [ResourceManager] Invalid path given: portraits (Portraits)",
		"WARN [ResourceManager] Invalid path given: sounds (Sounds)",
		"WARN [ResourceManager] Invalid path given: override (Override)",
		// r1744 (wave-13 S6-02): FollowPath (action 37) is unbound in GemRB too — IESDP marks
		// it `unknown: true` and Actions.cpp has no entry, so a BG2:EE script that issues it
		// logs the same line upstream. Recorded in docs/engine/verification/known-issues.md.
		// The line prints through printFunction (GameScript.cpp:1323–1331), which prints the
		// IDS symbol whole — the fmt field's width equals the paren index, so it never truncates
		// (W17-S6-09; r1773 had wrongly cut the parameter list off).
		"WARN [GameScript] Couldn't assign function to action: 37 followpath()",
		// r2126 (PARTY-AI-ACTIONS-2): 390 DisableAI, 406 ContinueGame and 470 WaitForVoiceChannel
		// are in BG2:EE's action.ids and in no oracle table row, so the loader reports all three
		// exactly as upstream does; the two "action 390" lines are the instant-flag and actsleep
		// passes answering the same unbound id (one line each, then ignored).
		"WARN [GameScript] Couldn't assign function to action: 390 disableai(o:object*,i:disable*boolean)",
		"WARN [GameScript] Couldn't assign function to action: 406 continuegame(i:state*boolean)",
		"WARN [GameScript] Couldn't assign function to action: 470 waitforvoicechannel()",
		"WARN [GameScript] instant action 390 (disableai(o:object*,i:disable*boolean)) doesn't exist, ignoring",
		"WARN [GameScript] actsleep action 390 (disableai(o:object*,i:disable*boolean)) doesn't exist, ignoring",
		// r1773 (rule 12 port addition): GemRB's unhardcoded/shared/gemact.ids declares two
		// override actions with no Actions.cpp handler (93 LeaveAreaName, 399 ApplySpellPointRes);
		// upstream's SetupOverrideActions builds the message and drops it without logging
		// (GameScript.cpp:1610–1615, the same silent shape), the port reports them.
		"WARN [GameScript] Couldn't assign function to override action: 93 leaveareaname(o:target*)",
		"WARN [GameScript] Couldn't assign function to override action: 399 applyspellpointres(p:target*,s:spellname*)",
		// r1757 (wave-14 S2-06): upstream mounts config.CustomFontPath with no RM_SILENT
		// (Interface.cpp:425), so a host whose default font directory is absent logs this.
		"WARN [ResourceManager] Invalid path given: /usr/share/fonts/TTF (CustomFonts)",
	]);
	// The user-profile probe is machine-specific: macOS TCC denies ~/Documents, so VFS reports
	// the EPERM instead of answering (docs/engine/verification/known-issues.md, "The EE user-profile probe").
	// Upstream's silent DirExists means the same thing — no profile folder, nothing mounted.
	const PROFILE_PROBE = /^WARN \[VFS\] (?:ResolveCase|DirExists) failed for .*Documents.*EPERM/;
	assert.deepEqual(
		[...new Set(seen)].filter((line) => !KNOWN.has(line) && !PROFILE_PROBE.test(line)),
		[],
		"no startup diagnostic outside docs/engine/verification/known-issues.md",
	);
	assert.ok(seen.includes("WARN [Core] No Video Driver Available (headless harness)."));
	assert.ok(seen.includes("WARN [KeyMap] Ignoring key a"));
	if (!hasCone) assert.ok(seen.some((line) => line.includes("Couldn't find PRO 'SPCONEFI'")));
	seen.length = 0;
	for (const name of ["AR0604", "AR2400", "AR5203"]) {
		const view = await composeAreaView({
			scheduler: eng.scheduler,
			name,
			logger,
			compression: nodeCompression,
		});
		eng.cache.setSearchmap(name, view.searchmap);
		await eng.cache.prefetchArea(name);
		eng.game.getMap(name, true).initActors?.();
	}
	// Game::LoadMap opens the load screen and LoadProgress draws it (Game.cpp:869–901);
	// the headless harness has no window manager or video, so each load logs exactly
	// those refusals and nothing else. r1522: GemRB.LoadWindow is now a real binding
	// (GUIScript.cpp:520–529) that refuses with its own log when no manager is
	// attached, and LoadScreen then reports the missing window (rule 12, twice).
	// r2105: with no window manager and no video there is no loading screen at all, so the
	// `loadProgress` seam returns before `Interface::LoadProgress` (which would log its own
	// refusal); the two GUI refusals below stay, they are the honest ones.
	const headless = [
		"ERROR [GUIScript] LoadWindow(0, guils): no window manager attached",
		"ERROR [LoadScreen] StartLoadScreen: window 0 of pack guils not found",
	];
	// Lazy table loads during area boot add the same upstream 2DA V2.0 signature
	// warnings (2DAImporter.cpp:25–30, r1390) — pin them separately, then require
	// that nothing else appears.
	assert.deepEqual(
		seen.filter((l) => l.includes("Bad signature")).sort(),
		[
			"WARN [2DAImporter] Bad signature (BACKSTAB)! Complaining, but not ignoring...",
			"WARN [2DAImporter] Bad signature (INTMOD)! Complaining, but not ignoring...",
		],
		"area loads only add the upstream 2DA V2.0 signature warnings",
	);
	assert.deepEqual(
		seen.filter((l) => !l.includes("Bad signature")),
		[...headless, ...headless, ...headless],
		"loading these areas emits no additional warnings or errors",
	);
});

test("EE area container items resolve their actual weight and release cache references", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const logger = {
		warning() {},
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger,
		getMilliseconds: () => 0,
	});
	let container;
	for (const name of ["AR0604", "AR2400", "AR5203"]) {
		const map = eng.game.getMap(name, true);
		container = map.tileMap.getContainers().find((entry) => entry.inventory.Slots.length > 0);
		if (container) break;
	}
	assert.ok(container, "sampled EE areas have a nonempty container");
	const slot = container.inventory.Slots[0];
	const item = eng.gameData.getItem(slot.ItemResRef, true);
	assert.ok(item, `${slot.ItemResRef} is an available ITM`);
	assert.equal(slot.Weight, item.Weight);
	eng.gameData.freeItem(item, slot.ItemResRef, false);
	const refs = eng.gameData.ItemCache.refCount(slot.ItemResRef);
	slot.Weight = -1;
	container.inventory.calculateWeight();
	assert.equal(slot.Weight, item.Weight);
	assert.equal(eng.gameData.ItemCache.refCount(slot.ItemResRef), refs);
});

test("EE doors toggle the shared WED wall polygons", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { WF } = await import("../src/core/Polygon.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const logger = {
		warning() {},
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger,
		getMilliseconds: () => 0,
	});
	let door, map;
	for (const name of ["AR0604", "AR2400", "AR5203"]) {
		map = eng.game.getMap(name, true);
		door = map.tileMap
			.getDoors()
			.find((entry) => entry.doorTrigger.openWalls.length && entry.doorTrigger.closedWalls.length);
		if (door) break;
	}
	assert.ok(door, "sampled EE areas have a door with both WED wall groups");
	const { openWalls, closedWalls } = door.doorTrigger;
	const buckets = map.wallGroups.flat();
	assert.ok([...openWalls, ...closedWalls].some((wall) => buckets.includes(wall)));
	const original = door.isOpen();
	for (const open of [true, false]) {
		door.setDoorOpen(open, false, 0);
		assert.ok(openWalls.every((wall) => Boolean(wall.wallFlag & WF.DISABLED) === !open));
		assert.ok(closedWalls.every((wall) => Boolean(wall.wallFlag & WF.DISABLED) === open));
	}
	door.setDoorOpen(original, false, 0);
	const polygons = map.wallPolygons;
	assert.equal(map.services.changeMapTileset(map, true), true);
	assert.equal(map.wallPolygons, polygons, "terrain replacement retains the WED wall table");
	assert.equal(door.doorTrigger.openWalls, openWalls);
	assert.equal(door.doorTrigger.closedWalls, closedWalls);
	assert.equal(door.isOpen(), original, "terrain replacement preserves the door state");
});

test("EE ARE entity sections survive serializeAre → parseAreEntities (semantic round-trip)", {
	skip,
}, async () => {
	const { parseChitinKey } = await import("../src/index.js");
	const { parseAre, parseAreEntities, serializeAre } = await import(
		"../src/plugins/AREImporter/AREFormat.js"
	);
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const fs = new NodeFilesystem(GAME);
	const bif = await openBifArchive(await fs.open("data/25Areas.bif"));
	const J = (x) => JSON.stringify(x, (_k, v) => (v instanceof Uint8Array ? Array.from(v) : v));
	const keys = [
		"wedResRef",
		"areaFlags",
		"areaType",
		"rainProbability",
		"snowProbability",
		"fogProbability",
		"lightningProbability",
		"scriptName",
		"dream1",
		"dream2",
	];
	let checked = 0;
	for (const e of bif.fileEntries) {
		const bytes = bif.reader.data.subarray(e.dataOffset, e.dataOffset + e.fileSize);
		if (new TextDecoder().decode(bytes.subarray(0, 8)) !== "AREAV1.0") continue;
		const are = parseAre({ name: String(e.locator), bytes });
		const ent = parseAreEntities(bytes, are);
		if (ent.actors.some((a) => !a.embeddedCre && !a.creResRef)) continue;
		let out;
		try {
			out = serializeAre({ ...Object.fromEntries(keys.map((k) => [k, are[k]])), entities: ent });
		} catch {
			continue; // area whose actors reference external CREs (serializer needs embedded bytes)
		}
		const ent2 = parseAreEntities(out, parseAre({ name: "rt", bytes: out }));
		for (const k of Object.keys(ent)) assert.equal(J(ent2[k]), J(ent[k]), `${e.locator} ${k}`);
		checked++;
	}
	assert.ok(checked > 50, `checked ${checked} areas`);
});

test("EE OH8100 loads all five lounge guards, one of them a record of size 0 (ARE-CRESIZE-1)", {
	skip,
}, async () => {
	const { bootEngine, composeAreaView } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const errors = [];
	const logger = {
		warning() {},
		error: (owner, fmt, ...a) => errors.push(`${owner} ${fmt} ${a[0]}`),
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger,
		getMilliseconds: () => 0,
	});
	const view = await composeAreaView({
		scheduler: eng.scheduler,
		name: "OH8100",
		logger,
		compression: nodeCompression,
	});
	eng.cache.setSearchmap("OH8100", view.searchmap);
	assert.ok(await eng.cache.prefetchArea("OH8100"));
	const map = eng.game.getMap("OH8100", true);
	assert.ok(map, "area loads");
	const guards = map.actors.filter((a) => a.getScriptName() === "OHBLNGGD");
	assert.equal(guards.length, 5, map.actors.map((a) => a.getScriptName()).join(" "));
	assert.ok(!errors.some((e) => e.includes("Couldn't read actor")));
});

test("EE boot prefetches every IDS table named by action/trigger signatures (GTIMES, DIR…)", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const quiet = {
		warning() {},
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	for (const name of ["GTIMES", "DIR"]) assert.ok(eng.cache.peekIds(name), `${name}.IDS loaded`);
});

test("script runtime message seams are wired by boot (DisplayMsgCentered, DisplayStringCore, tokens…)", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const quiet = {
		warning() {},
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const rt = eng.scriptRuntime ?? eng.game.services.scriptRuntime;
	// The actions call displaymsg directly (displaymsg->DisplayConstantString…, r1475); the
	// runtime only has to expose the object, plus the seams that are not DisplayMessage's.
	assert.ok(rt.displaymsg, "displaymsg reachable from the script runtime");
	for (const name of [
		"displayMsgCentered",
		"displayConstantString",
		"displayConstantStringName",
		"displayConstantStringValue",
		"displayConstantStringAction",
		"hasStringReference",
	])
		assert.equal(typeof rt.displaymsg[name], "function", `displaymsg.${name}`);
	for (const name of [
		"displayStringCore",
		"setTokenAsString",
		"hasFeedback",
		"playDefaultSound",
		"displayStringCoreVC",
	])
		assert.equal(typeof rt[name], "function", name);
	// no transposed stand-ins left behind
	for (const gone of ["displayMsgCentered", "displayConstantStringName", "hasStringReference"])
		assert.equal(rt[gone], undefined, `${gone} belongs to displaymsg`);
	const lines = [];
	eng.onDisplayString = (text) => lines.push(text);
	rt.setTokenAsString("KILLCOUNT", 7);
	assert.equal(rt.tokenDictionary.get("KILLCOUNT"), "7");
});

test("playDefaultSound resolves DS_* indices through defsound.2da and plays the WAV", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { createSDL } = await import("@gemrb-js/sdl");
	const played = [];
	// SDL + SDL_mixer on the dummy audio driver; a play is a chunk on a mixer channel
	const audio = createSDL();
	const playChannel = audio.Mix_PlayChannel;
	audio.Mix_PlayChannel = (ch, chunk, loops) => {
		played.push(chunk.alen);
		return playChannel(ch, chunk, loops);
	};
	const quiet = {
		warning() {},
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		audio,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const rt = eng.game.services.scriptRuntime;
	rt.playDefaultSound(31); // '*' in defsound.2da → silent
	rt.playDefaultSound(0); // row 0 → a real WAV
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(played.length, 1);
	assert.ok(played[0] > 0);
});

test("DisplayStringCoreVC (GSUtils.cpp:434–466): strref → console text; no strref → the soundset's WAV", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { createSDL } = await import("@gemrb-js/sdl");
	const played = [];
	// SDL + SDL_mixer on the dummy audio driver; a play is a chunk on a mixer channel
	const audio = createSDL();
	const playChannel = audio.Mix_PlayChannel;
	audio.Mix_PlayChannel = (ch, chunk, loops) => {
		played.push(chunk.alen);
		return playChannel(ch, chunk, loops);
	};
	const quiet = {
		warning() {},
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		audio,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const rt = eng.game.services.scriptRuntime;
	const lines = [];
	eng.onDisplayString = (t) => lines.push(t);
	eng.dictionary.set("Subtitles", 1);
	const speaker = (strref) => ({
		Type: 0,
		Pos: { x: 0, y: 0 },
		getCurrentArea: () => ({}),
		getVerbalConstant: () => strref,
		getVerbalConstantSound: (o) => {
			o.ref = "AMB_D03A";
		},
		getStat: () => 0,
	});
	await eng.cache.prefetchString?.(10134);
	rt.displayStringCoreVC(speaker(10134), 5, 4);
	rt.displayStringCoreVC(speaker(0xffffffff), 5, 4);
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(played.length, 1, "soundset fallback plays the WAV");
	assert.ok(lines.length >= 1, "strref path emits the text");
});

test("tables absent from the install fall back to the vendored unhardcoded set, silently (vcdetail, clastext)", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const warnings = [];
	const logger = {
		warning: (_o, _f, ...a) => warnings.push(a.join()),
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger,
		getMilliseconds: () => 0,
	});
	assert.ok(eng.gameData.getVBData("SPECIAL_COUNT") > 0);
	assert.equal(warnings.filter((w) => /VCDETAIL/i.test(w)).length, 0);
});

test("script runtime setPause (TextScreen/PauseGame) drives the engine pause with PF_QUIET/PF_FORCED bits", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const quiet = {
		warning() {},
		error() {},
		fatal() {},
		once() {},
		debug() {},
		message() {},
		combat() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const rt = eng.game.services.scriptRuntime;
	assert.equal(eng.isPaused(), false);
	rt.setPause(1, 1); // PauseState::On, PF_QUIET
	assert.equal(eng.isPaused(), true);
	rt.setPause(0, 1); // PauseState::Off
	assert.equal(eng.isPaused(), false);
});

test("AR0602 prefetches the 2DA named by TakeItemListPartyNum (IMPORT01–03) so the sync LoadTable hits", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: {
			warning() {},
			error() {},
			fatal() {},
			once() {},
			debug() {},
			message() {},
			combat() {},
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	await eng.cache.prefetchArea("AR0602");
	for (const ref of ["IMPORT01", "IMPORT02", "IMPORT03"]) {
		const t = eng.gameData.loadTable(ref, true);
		assert.ok(t, `${ref}.2da cached`);
		assert.ok(t.getRowCount() > 0, `${ref}.2da has item rows`);
	}
});

test("an EE area floor composes with no compression service passed (PVRZ pages via ZLibManager)", {
	skip,
}, async () => {
	// AR0600's tileset is nine zlib-deflated PVRZ pages (DXT5). Upstream's PVRZImporter decompresses
	// them through DecompressStream → the ZLibManager plugin (PVRZImporter.cpp:18–28, Plugin.h:46–57) — the
	// compressor is an engine plugin, not a per-call service. Boot installs the platform codec
	// (game-sources.js:131), so composeAreaView must paint the authored floor with `compression`
	// left out; before r1510 every page failed with "unsupported file format" and the floor
	// composed completely blank.
	const { bootEngine, composeAreaView } = await import("../src/index.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const seen = [];
	const logger = {
		warning: (owner, fmt, ...args) => seen.push(`WARN [${owner}] ${logFormat(fmt, ...args)}`),
		error() {},
		once: (_k, _lvl, owner, fmt, ...args) =>
			seen.push(`ONCE [${owner}] ${logFormat(fmt, ...args)}`),
		debug() {},
		message() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger,
	});
	const view = await composeAreaView({ scheduler: eng.scheduler, name: "AR0600", logger });
	assert.equal(
		seen.filter((line) => line.includes("PVRZ page")).length,
		0,
		`no PVRZ page may fail to decode: ${seen.filter((l) => l.includes("PVRZ")).join(" | ")}`,
	);
	const px = view.surface.data;
	let nonBlack = 0;
	for (let i = 0; i < px.length; i += 4) if (px[i] || px[i + 1] || px[i + 2]) nonBlack++;
	assert.ok(
		nonBlack > px.length / 8,
		`the authored floor is painted (${nonBlack} non-black pixels)`,
	);
});

test("WORLD.CHU decodes: the one 36-byte name-prefixed window pack in the install", {
	skip,
}, async () => {
	// Every other CHU in the install (34 packs) is the 28-byte layout IESDP documents; WORLD is
	// written with 8-byte window names in front of each record (panels 20 → controls 272 over
	// 7 panels = 36). Reading it as 28 bytes garbles all seven windows and sends the control
	// table seek past EOF (18 error lines), which is exactly what happened before round 1511.
	const { bootEngine } = await import("../src/index.js");
	const { parseChu } = await import("../src/plugins/CHUImporter/CHUImporter.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: { warning() {}, error() {}, debug() {}, message() {}, once() {}, getLevel: () => 0 },
	});
	const bytes = eng.scheduler.getBytesSync("WORLD", 0x03ea);
	assert.ok(bytes?.length, "WORLD.CHU present");
	const chu = parseChu(bytes, "WORLD");
	assert.deepEqual(
		chu.windows.map((w) => w.windowName),
		["Left", "Right", "Top", "Mage", "Priest", "Fighter", "Default"],
		"the authored window names come back in order",
	);
	assert.deepEqual(
		chu.windows.map((w) => w.windowId),
		[0, 1, 2, 3, 4, 5, 6],
	);
	assert.equal(chu.windows[0].backgroundMos, "GUILEFT");
	assert.equal(chu.windows[1].backgroundMos, "GUIRIGHT");
	assert.equal(chu.windows[0].width, 64);
	assert.equal(chu.windows[0].height, 480);
	assert.equal(
		chu.controls.length,
		54,
		"the control table (7 + 6 + 0 + 12 + 12 + 12 + 5) resolves inside the file",
	);
});

test("compressed MOS backgrounds open with no CompressionService passed (MOSImporter.cpp:15–23)", {
	skip,
}, async () => {
	// All 617 MOS files in the retail install are MOSCV1 containers, and upstream inflates them
	// through DecompressStream → ZLibManager (an always-loaded plugin). Before round 1512 our
	// parseMosSync threw "needs a CompressionService" for every caller that did not thread one,
	// so no authored GUI background could be read that way.
	const { bootEngine } = await import("../src/index.js");
	const { parseMos } = await import("../src/plugins/MOSImporter/MOSImporter.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: { warning() {}, error() {}, debug() {}, message() {}, once() {}, getLevel: () => 0 },
	});
	// 455 of the 617 are self-contained MOS V1; the other 162 are MOS V2, whose blocks live in
	// `mos%04d` PVRZ pages resolved through the source boot installs (setPvrzPageSource) — GemRB
	// reaches the same pages through its global gamedata, so neither form needs a per-call source.
	for (const name of ["BAR-FINL", "GMPMAPWB", "GMPNIPXE", "CH01AJON"]) {
		const bytes = eng.scheduler.getBytesSync(name, 0x03ec);
		assert.ok(bytes?.length, `${name}.MOS present`);
		const mos = await parseMos({ name, bytes }); // no compression option
		const { width, height, rgba } = mos.decode();
		assert.ok(width > 0 && height > 0, `${name} decodes to ${width}×${height}`);
		let opaque = 0;
		for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) opaque++;
		assert.ok(opaque > 0, `${name} has painted pixels (${opaque})`);
	}
});

test("a shipped BAM with FLT holes decodes its real frames and reports the holes as empty", {
	skip,
}, async () => {
	// The WPLA*/WPLB* water BAMs carry an FLT whose unused slots are 0xffff
	// (AnimationFactory::InvalidIndex, AnimationFactory.h:19). GemRB indexes frames[0xffff]
	// (AnimationFactory.cpp:36,54) — past the end; the port reports an empty slot so a cycle
	// with holes can still be built and drawn (round 1513).
	const { bootEngine } = await import("../src/index.js");
	const { parseBam } = await import("../src/plugins/BAMImporter/BAMImporter.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: { warning() {}, error() {}, debug() {}, message() {}, once() {}, getLevel: () => 0 },
	});
	const bytes = eng.scheduler.getBytesSync("WPLBWSAE", 0x03e8);
	assert.ok(bytes?.length, "WPLBWSAE present");
	const bam = await parseBam({ name: "WPLBWSAE", bytes }); // no compression option
	assert.equal(bam.version, "V1");
	assert.equal(bam.frames.length, 12);
	assert.equal(bam.logicalFrameCount, 51);
	const holes = Array.from(bam.flt).filter((v) => v === 0xffff).length;
	assert.ok(holes > 0, `the authored FLT has ${holes} invalid slots`);
	assert.equal(bam.decodeFrame(0), null, "slot 0 is a hole");
	const first = Array.from(bam.flt).findIndex((v) => v !== 0xffff);
	assert.ok(first > 0, "the leading slots are holes");
	const real = bam.decodeFrame(first);
	assert.ok(real && real.w > 0 && real.h > 0, `slot ${first} decodes (${real?.w}×${real?.h})`);
	assert.equal(real.rgba.length, real.w * real.h * 4);
	const factory = bam.getAnimationFactory({ getMilliseconds: () => 0 });
	assert.equal(factory.getCycleCount(), 8);
	assert.ok(factory.getCycle(5), "a cycle with real frames still builds");
});
