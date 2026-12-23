// SPDX-License-Identifier: GPL-2.0-or-later
// r2117 — round-27 pins: one behaviour per finding, each one failing on the pre-fix tree.
//
// SCREENTEXT-27-1/2  OverHeadText reads the live `core->Time` (ticksPerSec / defaultTicksPerSec /
//                    ticks2Ms) instead of a hard-coded 15, and its Ticks2Ms fallback wraps like
//                    `Interface.h:116`'s `unsigned int`.
// CACHE-27-F2/F5     `dispose()` releases the previous boot's `GameData::factory` (Factory.h:29);
//                    `memoSizes()` makes the memo bounds observable.
// OPT-27-1/2/4       a slider's `Control_SetVarAssoc` quantises and writes back
//                    (GUIScript.cpp:1876–1880, Slider.cpp:84–90); `gameplayOptionDefaults` agrees
//                    with the vendored `unhardcoded/shared/defaults.ini`; one hotkey stub.
// CRE-27-1           the GAM writer answers `core->HasFeature` from the game, so an embedded CRE
//                    comes out with the install's feature set (CREImporter.cpp:843).
// WT-27-1            the info-point `Dialog`/`EnterWav` gate is `ResRef::IsASCII()`: no byte ≥ 0x80
//                    (AREImporter.cpp:688–694, CString.h:301–304).
// GO-27-1            `Interface::QuitGame`'s `game.reset()` (Interface.cpp:2491) runs: the quitting
//                    session's roster and `protagonistMode` do not survive into the menu.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bootEngine, createResourceCache } from "../src/boot.js";
import { ScriptableType } from "../src/core/Core.js";
import { ProtagonistMode } from "../src/core/Game.js";
import { Button } from "../src/core/GUI/Button.js";
import { setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Slider } from "../src/core/GUI/Slider.js";
import { Window } from "../src/core/GUI/Window.js";
import { GFFlags } from "../src/core/globals.js";
import { QuitFlags, setQuitFlag } from "../src/core/Interface.js";
import { Point, Region } from "../src/core/Region.js";
import { MemoryFilesystem } from "../src/core/Resources/memory-fs.js";
import { InfoPoint } from "../src/core/Scriptable/InfoPoint.js";
import { OverHeadText } from "../src/core/Scriptable/OverHeadText.js";
import { CREVersion, GAMVersion } from "../src/core/versions.js";
import { UNHARDCODED_SHARED } from "../src/data/unhardcoded/shared.js";
import {
	gameplayOptionDefaults,
	openGameplayOptions,
	openHotkeyOptionsWindow,
} from "../src/GUIScripts/GUIOPT.js";
import { optSlider } from "../src/GUIScripts/GUIOPTControls.js";
import { exportGame } from "../src/plugins/GAMImporter/GAMImporter.js";

/** The smallest boots a script runtime (the fixture `boot.test.js` uses for the same purpose). */
const idsFixture = () =>
	new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/script.2da", "2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 0")
		.addFile("override/action.ids", "IDS\n12 SetGlobalTint()")
		.addFile("override/trigger.ids", "IDS\n1 True()")
		.addFile("override/object.ids", "IDS\n1 Myself")
		.addFile("override/instant.ids", "IDS\n");

const quietLogger = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

// ---- SCREENTEXT-27-1: the overhead text reads the live clock -------------------------------

test("SCREENTEXT-27-1: OverHeadText takes its ticks from the live core->Time, not 15", () => {
	// OverHeadText.cpp:51, :137 — `1800·TicksPerSec/DefaultTicksPerSec` and the PST anti-overlap
	// gap are the real clock's numbers; `Interface.h:116` sizes Ticks2Ms the same way.
	const clock = {
		ticksPerSec: 60,
		defaultTicksPerSec: 15,
		ticks2Ms: (n) => Math.trunc((n * 1000) / 15),
	};
	const text = new OverHeadText({ Type: ScriptableType.ST_ACTOR }, { game: { time: clock } });
	const svc = text.svc();
	assert.equal(svc.time.ticksPerSec, 60, "a 60 fps session is 60 ticks/second");
	assert.equal(svc.time.defaultTicksPerSec, 15);
	assert.equal(svc.time.ticks2Ms(1500), 100000, "the clock's own conversion is used");

	// The PST queue gap scales with the clock (OverHeadText.cpp:51): the previous message
	// holds no newline, so the minimum gap is `(150 + 30·0) · 60 / 15` = 600, not 180.
	const queue = new OverHeadText(
		{ Type: ScriptableType.ST_ACTOR },
		{
			game: { time: clock, gameTime: 0 },
			hasFeature: (flag) => flag === GFFlags.ONSCREEN_TEXT,
		},
	);
	queue.setText("first");
	queue.setText("second");
	queue.setText("third");
	const [a, b, c] = queue.messages;
	const gap = c.timeStartDisplaying - b.timeStartDisplaying;
	assert.equal(gap, 600, "150 ticks at 60/15, not the 15-based 150");
	assert.ok(a.timeStartDisplaying <= b.timeStartDisplaying);
});

test("SCREENTEXT-27-2: the Ticks2Ms fallback wraps like an unsigned int", () => {
	// Interface.h:116 — `unsigned int Ticks2Ms(ieDword ticks) { return ticks·1000/DefaultTicksPerSec; }`
	// The product wraps at 2^32 before the division, so 0x40000000·1000 is NOT 4e11/15.
	const text = new OverHeadText({ Type: ScriptableType.ST_ACTOR });
	const fallback = text.svc().time.ticks2Ms;
	const wrapped = Math.trunc((Math.imul(0x40000000, 1000) >>> 0) / 15);
	assert.equal(fallback(0x40000000), wrapped);
	assert.notEqual(fallback(0x40000000), Math.trunc((0x40000000 * 1000) / 15), "no float product");
	assert.equal(fallback(1500), 100000, "an in-range tick count is unchanged");
});

// ---- CACHE-27-F2/F5: teardown releases the Factory registry --------------------------------

test("CACHE-27-F2: dispose() empties the GameData Factory it was attached", () => {
	// Factory.h:29 `std::vector<object_t> fobjects` — upstream never releases it because the
	// process ends; the port re-boots in one page, so dispose() must (CACHE-27-F2).
	const cache = createResourceCache({
		scheduler: { getBytesSync: () => null, hasSync: () => false },
		logger: quietLogger,
	});
	const fobjects = [{ resRef: "IMOEN1" }, { resRef: "GUIW10" }];
	const gameData = { factory: { fobjects } };
	cache.attachGameData(gameData);
	assert.equal(cache.dispose(), undefined);
	assert.equal(fobjects.length, 0, "the registry is released");
});

test("CACHE-27-F5: memoSizes() reports every bounded memo and its cap", () => {
	const cache = createResourceCache({
		scheduler: { getBytesSync: () => null, hasSync: () => false },
		logger: quietLogger,
	});
	const sizes = cache.memoSizes();
	for (const key of [
		"tables",
		"parsed",
		"areas",
		"searchmaps",
		"ids",
		"pros",
		"bcs",
		"dlgs",
		"vvcs",
		"bamFactories",
		"weds",
		"tilesets",
	]) {
		assert.equal(typeof sizes[key], "number", `${key} is reported`);
		assert.equal(sizes[key], 0, `${key} starts empty`);
	}
	assert.equal(sizes.limit, 512, "the per-map cap is reported");
});

// ---- OPT-27-1: the slider quantises and writes back ----------------------------------------

test("OPT-27-1: optSlider adopts Control_SetVarAssoc's quantise-and-write-back", () => {
	// GUIOPTControls.py:40–45 → Control_SetVarAssoc (GUIScript.cpp:1863–1880). The page used to
	// clamp the value into the authored range before the bind and restore the raw one afterwards,
	// so `Mouse Scroll Speed` 64 stayed 64 with the knob pinned at the top. The oracle quantises:
	// knob = value/factor, option = factor·knob.
	const window = new Window(new Region(0, 0, 200, 100));
	const control = new Slider(new Region(0, 0, 60, 20), new Point(3, 3), 10, 11); // 11 steps
	control.controlId = 2;
	window.addSubview(control);
	const label = new Button(new Region(0, 30, 80, 20));
	label.controlId = 22;
	window.addSubview(label);
	const dict = new Map([["Mouse Scroll Speed", 64]]);
	setGuiDictionary(dict);
	const svc = {
		gs: null,
		getString: (ref) => `[${ref}]`,
		getOption: (name) => dict.get(name),
		setOption: (name, value) => dict.set(name, value),
	};
	optSlider(window, svc, {
		id: 2,
		label: 22,
		name: 17144,
		help: 18018,
		variable: "Mouse Scroll Speed",
		factor: 5,
	});
	assert.ok(control.getPosition() < 11, "the knob never reaches the top step");
	assert.equal(dict.get("Mouse Scroll Speed"), 5 * control.getPosition(), "factor · position");
	assert.notEqual(dict.get("Mouse Scroll Speed"), 64, "the raw config value is not restored");
});

// ---- OPT-27-2: the default table agrees with the shipped defaults.ini ----------------------

test("OPT-27-2: gameplayOptionDefaults matches unhardcoded/shared/defaults.ini", () => {
	const ini = UNHARDCODED_SHARED["defaults.ini"];
	assert.ok(ini, "the vendored defaults.ini is present");
	let compared = 0;
	for (const [key, value] of Object.entries(gameplayOptionDefaults)) {
		const row = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=\\s*(-?\\d+)`, "m");
		const hit = ini.match(row);
		if (!hit) continue; // SoftBltFast and friends are not in defaults.ini either
		compared += 1;
		assert.equal(value, Number(hit[1]), `${key} agrees with defaults.ini`);
	}
	assert.equal(compared, 32, "32 of the object's keys are defaults.ini rows");
	assert.equal(gameplayOptionDefaults["Mouse Scroll Speed"], 15, "defaults.ini:367");
	assert.equal(
		gameplayOptionDefaults["Difficulty Level"],
		2,
		"Core Rules, counted from 0 (DIFFSTART-2)",
	);
	assert.equal(gameplayOptionDefaults["Auto Pause Center"], 1, "defaults.ini:343");
});

test("OPT-27-4: the hotkey window is one stub, not two", async () => {
	// GUIOPT.py:528–531 is upstream's own `print("TODO: …")` stub. The port grew two functions for
	// it (a private WARNING one and the exported MESSAGE one) — two laws for one no-op.
	const GUIOPT = await import("../src/GUIScripts/GUIOPT.js");
	assert.deepEqual(
		Object.keys(GUIOPT).filter((name) => /hotkey/i.test(name)),
		["openHotkeyOptionsWindow"],
		"one stub, one export",
	);
	const source = readFileSync(new URL("../src/GUIScripts/GUIOPT.js", import.meta.url), "utf8");
	const calls = source.match(/penHotkeyOptionsWindow is not implemented/g) ?? [];
	assert.equal(calls.length, 1, "one log line in the module, not two");
});

// ---- CRE-27-1: the GAM writer answers HasFeature from the game -----------------------------

test("CRE-27-1: exportGame resolves the CRE writer's feature bag from the game", () => {
	const asked = [];
	const actor = {
		Pos: { x: 100, y: 100 },
		InParty: 1,
		Selected: 0,
		Modal: { State: 0 },
		TalkCount: 0,
		PCStats: null,
		ignoredFields: {},
		creVersion: CREVersion.V1_0,
		locals: new Map(),
		fxqueue: null,
		// IE_* stats; index 215 is IE_ANIMATION_ID in the port's table order.
		BaseStats: new Proxy(new Uint32Array(512), { get: (t, k) => t[k] ?? 0 }),
		SmallPortrait: "",
		LargePortrait: "",
		getHpAdjustment: () => 0,
		getXPLevel: () => 1,
		getNumAttacks: () => 1,
		getStat: () => 0,
		getAbilityBonus: () => 0,
		getOrientation: () => 0,
		getLongName: () => "",
		getShortName: () => "",
		getScript: () => "",
	};
	const game = {
		version: GAMVersion.BG2,
		zoomLevel: 0,
		locals: new Map(),
		svc: () => ({
			hasFeature: (flag) => {
				asked.push(flag);
				return flag === GFFlags.HAS_EE_EFFECTS;
			},
		}),
		getPartySize: () => 1,
		getPC: () => actor,
		getNPCCount: () => 0,
		getJournalCount: () => 0,
	};
	// The stub has no ability table, so the writer stops part-way — but it reads
	// `core->HasFeature(HAS_EE_EFFECTS)` (CREImporter.cpp:843) long before that, which is exactly
	// the seam that used to fall back to `() => false` and write an EE-off creature (31/810 BG2:EE).
	assert.throws(() => exportGame(game, {}), "the stub actor cannot be written in full");
	assert.ok(
		asked.includes(GFFlags.HAS_EE_EFFECTS),
		"the writer asked the game's feature table, not a dead `() => false`",
	);
});

// ---- WT-27-1: the ResRef::IsASCII gate -----------------------------------------------------

test("WT-27-1: an info point keeps a control-byte dialog and drops a high-byte one", () => {
	// InfoPoint::SetEnter keeps the name only when the WAV exists (InfoPoint.cpp:47–52).
	const services = {
		hasFeature: () => false,
		getString: () => "",
		gameData: { exists: () => true },
	};
	// Scriptable::SetMap (Scriptable.cpp:…) refuses a map that is not its own current area.
	const map = { services, getCurrentArea: () => map };
	const record = (dialog, enterWav) => ({
		name: "SPAWNPT",
		type: 2,
		bbox: { x: 0, y: 0, w: 10, h: 10 },
		polygon: null,
		flags: 0,
		usePoint: { x: 5, y: 5 },
		altPoint: { x: 5, y: 5 },
		trapped: 0,
		trapDetected: 0,
		trapDetectionDifficulty: 0,
		trapRemovalDifficulty: 0,
		cursor: 0,
		overheadText: -1,
		infoLaunchPoint: { x: 0, y: 0 },
		keyResRef: "",
		talkPos: { x: 0, y: 0 },
		dialogName: -1,
		dialog,
		enterWav,
	});

	// ResRef::IsASCII (CString.h:301–304) rejects only bytes ≥ 0x80, so a control byte is a valid
	// name upstream — 24 PST:EE regions rely on it.
	const control = InfoPoint.fromARE(record("SPAWN\x01PT", "EFF\x02_M1"), map, services);
	assert.equal(control.Dialog, "SPAWN\x01PT");
	assert.equal(control.EnterWav, "EFF\x02_M1");

	const high = InfoPoint.fromARE(record("SPAWN\x81PT", "EFF\xff_M1"), map, services);
	assert.equal(high.Dialog, "", "0x81 is not ASCII");
	assert.equal(high.EnterWav, "", "0xff is not ASCII");
});

// ---- GO-27-1: QuitGame resets the Game -----------------------------------------------------

test("GO-27-1: quitting clears the roster and restores protagonistMode", async () => {
	// Interface.cpp:2476–2496 — `game.reset()` is followed by `worldmap.reset()`, so upstream has no
	// Game object at all after a quit. The port's seam (Interface.js:1476) had no caller, so the
	// quitting session's roster and a `No` protagonistMode survived into the main menu.
	const eng = await bootEngine({ filesystem: idsFixture(), logger: quietLogger });
	const game = eng.game;
	game.pcs.push({ InParty: 1, name: "Imoen" });
	game.protagonistMode = ProtagonistMode.No;
	assert.equal(game.pcs.length, 1);
	setQuitFlag(QuitFlags.QUITGAME);
	await eng.pumpFlags();
	assert.equal(game.pcs.length, 0, "the party died with the session (Game.cpp:69–130)");
	assert.equal(game.protagonistMode, ProtagonistMode.Yes, "and the death check is armed again");
	eng.dispose?.();
});
