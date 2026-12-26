// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::Interface's constructor clock block (Interface.cpp:473–479):
// `Maximum Frame Rate` → Time.ticksPerSec (half, for haste's double ticks) then
// ApplyTooltipDelay from the `Tooltips` variable. Both were ported but nothing
// called them, so the game clock kept the 15 tps default and the tooltip delay
// stayed at WindowManager's 500 ms instead of the configured 1250 ms.

import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import {
	applyMaximumFrameRate,
	applyTooltipDelay,
	Button,
	bootEngine,
	ControlAction,
	GEM_KEY,
	GEM_MB,
	GFFlags,
	gameplayOptionDefaults,
	openGameplayOptions,
	Point,
	Region,
	Slider,
	setGameFeatures,
	setGuiDictionary,
	WindowManager,
} from "@gemrb-js/engine";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("ApplyMaximumFrameRate: Time.ticksPerSec is half 'Maximum Frame Rate' (Interface.cpp:473–477)", () => {
	const time = { ticksPerSec: 15, defaultTicksPerSec: 15 };
	// vars.Get("Maximum Frame Rate", 30) — the default keeps the 15 tps clock.
	assert.equal(applyMaximumFrameRate(time, new Map()), true);
	assert.equal(time.ticksPerSec, 15);
	assert.equal(time.defaultTicksPerSec, 15, "the table-derived default tick rate is untouched");

	const dict = new Map([["Maximum Frame Rate", 60]]);
	applyMaximumFrameRate(time, dict);
	assert.equal(time.ticksPerSec, 30, "60 fps really means 30 internal ticks");

	dict.set("Maximum Frame Rate", 61);
	applyMaximumFrameRate(time, dict);
	assert.equal(time.ticksPerSec, 30, "ieDword division truncates");

	dict.set("Maximum Frame Rate", "20");
	applyMaximumFrameRate(time, dict);
	assert.equal(time.ticksPerSec, 10, "INI variables arrive as strings");

	// atoi("") is 0, so upstream's ieDword / 2 stalls GlobalTimer::UpdateViewport.
	// The port keeps the value but must not fail silently (rule 12).
	dict.set("Maximum Frame Rate", "");
	const stalled = captureLogs(() => applyMaximumFrameRate(time, dict));
	assert.equal(time.ticksPerSec, 0);
	assert.ok(
		stalled.lines.some((line) => line.includes("ApplyMaximumFrameRate")),
		"a zero tick rate is logged",
	);

	const missing = captureLogs(() => applyMaximumFrameRate(null, null));
	assert.equal(missing.result, false);
	assert.ok(missing.lines.some((line) => line.includes("ApplyMaximumFrameRate")));
});

test("ApplyTooltipDelay takes the canonical feature set and dictionary by default (Interface.cpp:4259–4276)", () => {
	// core->ApplyTooltipDelay() reads core->HasFeature and core->vars; the port's
	// canonical stores are Interface::GameFeatures and the GUI dictionary.
	const dictionary = new Map([["Tooltips", 50]]);
	setGuiDictionary(dictionary);
	setGameFeatures([]);
	try {
		applyTooltipDelay();
		assert.equal(WindowManager.ToolTipDelay, 1250, "defaults.ini Tooltips = 50 → 1250 ms");

		dictionary.set("Tooltips", 99);
		applyTooltipDelay();
		assert.equal(WindowManager.ToolTipDelay, 99 * 25);

		dictionary.set("Tooltips", 100);
		applyTooltipDelay();
		assert.equal(WindowManager.ToolTipDelay, 0x7fffffff, "100 means never on BG2");

		setGameFeatures([GFFlags.PST_STATE_FLAGS]);
		dictionary.set("Tooltips", 50);
		applyTooltipDelay();
		assert.equal(WindowManager.ToolTipDelay, 50 * 21, "PST uses the ×21 ladder");
	} finally {
		setGameFeatures([]);
		setGuiDictionary(new Map());
		WindowManager.ToolTipDelay = 500;
	}
});

test("Gameplay Options: the Tooltips slider reapplies the delay as it moves (GUIOPT.py:330–333)", () => {
	const manager = new WindowManager();
	const window = manager.createWindow(8, new Region(0, 0, 640, 480));
	for (const id of [1, 2, 3, 12, 14, 19, 42, 47, 50]) {
		const isSlider = id <= 3 || id === 12;
		const control = isSlider
			? new Slider(new Region(10, id * 25, 60, 20), new Point(3, 3), 10, 10)
			: new Button(new Region(10, id * 25, 20, 20));
		control.controlId = id;
		window.addSubview(control);
	}
	for (const id of [21, 22, 23, 24, 25, 27, 44, 46, 48, 40, 5, 6, 7, 20, 51]) {
		const control =
			id === 40
				? new Label(new Region(10, 430, 200, 30))
				: new Button(new Region(10, id * 25, 80, 20));
		control.controlId = id;
		window.addSubview(control);
	}
	// The option store doubles as core->GetDictionary(), which
	// GemRB.UpdateTooltipDelay → ApplyTooltipDelay reads.
	const options = new Map(Object.entries(gameplayOptionDefaults));
	setGuiDictionary(options);
	WindowManager.ToolTipDelay = 500;
	const factory = { getFrame: () => new Sprite2D(new Region(0, 0, 16, 16)) };
	try {
		openGameplayOptions({
			loadWindow: () => window,
			getString: (ref) => `[${ref}]`,
			// OptHelpText registers the page's textarea as OPTHELP (GUIOPTControls.py:139) and
			// the helpers read it back through GemRB.GetView — scoped to this test's manager,
			// because the alias registry is a process global.
			GetView: (name, id = 0) => getScriptingView(name, id, manager),
			gs: { gameData: { getFactoryResource: () => factory } },
			getOption: (name) => options.get(name) ?? gameplayOptionDefaults[name],
			setOption: (name, value) => options.set(name, value),
			saveConfig: () => {},
		});
		const tooltips = window.getControl(1);
		const help = window.getControl(40);
		assert.equal(tooltips.getPosition(), 5, "Tooltips 50 with slider factor 10");
		help.setText("");
		// A Slider has no keyboard path upstream (r1702 G2), so the move is a drag on the
		// knob (Slider::OnMouseDrag → SetPosition(Point), Slider.cpp:56–81,144–156).
		const stepTo = (slider, step) =>
			slider.onMouseDrag(new Point(slider.knobPos.x + step * slider.knobStep, slider.knobPos.y), {
				buttonStates: GEM_MB.ACTION,
			});
		stepTo(tooltips, 6);
		assert.equal(options.get("Tooltips"), 60);
		assert.equal(
			help.queryText(),
			"[18017]",
			"DisplayHelpTooltipDelay still refreshes the help pane",
		);
		assert.equal(WindowManager.ToolTipDelay, 1500, "60 × 25 takes effect immediately");

		stepTo(tooltips, 5);
		assert.equal(options.get("Tooltips"), 50);
		assert.equal(WindowManager.ToolTipDelay, 1250);

		// The other sliders keep the plain help-text handler (no side effect).
		const scroll = window.getControl(2);
		WindowManager.ToolTipDelay = 500;
		stepTo(scroll, scroll.getPosition() + 1);
		assert.equal(WindowManager.ToolTipDelay, 500, "only the Tooltips slider applies the delay");
	} finally {
		setGuiDictionary(new Map());
		WindowManager.ToolTipDelay = 500;
	}
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} boot derives the tick rate and tooltip delay from the dictionary`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const gamePath = gameFolder(`${install}/`);
		const logger = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path.normalize(gamePath)),
			compression: nodeCompression,
			config: { gamePath: path.normalize(gamePath) },
			logger,
		});
		await eng.loadCampaignTemplate();

		const maxFrameRate = Number(eng.dictionary.get("Maximum Frame Rate") ?? 30);
		assert.equal(
			eng.game.time.ticksPerSec,
			Math.trunc(maxFrameRate / 2),
			"Interface.cpp:476 — half the maximum frame rate",
		);
		assert.equal(maxFrameRate, 30, "defaults.ini seeds 30");

		const tooltips = Number(eng.dictionary.get("Tooltips") ?? 0);
		assert.equal(tooltips, 50, "defaults.ini seeds 50");
		assert.equal(
			WindowManager.ToolTipDelay,
			tooltips >= 100 ? 0x7fffffff : tooltips * 25,
			"Interface.cpp:4259–4276 — ApplyTooltipDelay ran during boot",
		);
		assert.equal(WindowManager.ToolTipDelay, 1250);
	});
}
