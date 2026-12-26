// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	BitOp,
	ButtonState,
	bindOptionsWindow,
	bootEngine,
	ControlAction,
	createWindowFromChu,
	EventMgr,
	EventType,
	extToType,
	GEM_KEY,
	GEM_MB,
	gameplayOptionDefaults,
	getAmbientManager,
	getAudioDrv,
	getAudioSettings,
	getMusicLoop,
	HCStrings,
	IE,
	openGameplayOptions,
	Point,
	parseChu,
	Region,
	SFXChannel,
	WindowManager,
} from "@gemrb-js/engine";
import { AmbientMgr } from "../src/core/Audio/AmbientMgr.js";
import { MusicLoop } from "../src/core/Audio/MusicLoop.js";
import { Button, ButtonImage } from "../src/core/GUI/Button.js";
import {
	getGuiDictionary,
	getScriptingView,
	setGuiDictionary,
} from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { Slider, SliderImage } from "../src/core/GUI/Slider.js";
import {
	AUTOPAUSE,
	setAmbientManager,
	setAudioDriver,
	setMusicLoop,
} from "../src/core/Interface.js";
import { BlitFlags, Sprite2D } from "../src/core/Sprite2D.js";
import { openAudioOptions } from "../src/GUIScripts/GUIOPT.js";

// Mouse release toggles the bound variable in Button::OnMouseUp (Button.cpp:481–506).
function pressOption(button) {
	if (button.isDictBound()) button.doToggle();
	return button.performAction(ControlAction.Click);
}

// A Slider has no keyboard path upstream (Slider.h/.cpp define no OnKeyPress; r1702 G2
// deleted the invented one), so a value change is driven the way the engine does it: a
// mouse-down on another step jumps the knob there (Slider::SetPosition(Point),
// Slider.cpp:56–81, called from OnMouseDown :112–127).
function stepSlider(slider, delta = 1) {
	const target = slider.getPosition() + delta;
	const knob = slider.knobImages[0]?.Frame;
	const middle = knob ? knob.w / 2 - knob.x : 0;
	const point = new Point(slider.knobPos.x + target * slider.knobStep + middle, slider.knobPos.y);
	// OnMouseDrag (:144–156) moves the knob and raises ValueChange; it has no button-state
	// check either, which is why the event object is not asserted on.
	return slider.onMouseDrag(point, { buttonStates: GEM_MB.ACTION });
}

test("Slider grabs its knob, tracks a drag outside its bounds, and handles arrows", () => {
	const manager = new WindowManager();
	// Events flow through the EventMgr exactly like the host loop: it maintains
	// the MouseDown()/FingerDown() statics the WindowManager gates on
	// (EventMgr.cpp:279–282, WindowManager.cpp:399–474).
	const events = new EventMgr({ windowManager: manager });
	const win = manager.createWindow(0, new Region(20, 10, 150, 70));
	const slider = new Slider(new Region(10, 10, 60, 20), new Point(3, 3), 10, 5);
	const knob = new Sprite2D(new Region(1, 1, 5, 5));
	slider.setImage(SliderImage.Knob, knob);
	slider.setImage(SliderImage.GrabbedKnob, knob);
	win.addSubview(slider);
	const changes = [];
	slider.setAction(ControlAction.ValueChange, () => changes.push(slider.getPosition()));
	events.dispatchEvent({
		...EventMgr.createMouseBtnEvent(new Point(33, 23), GEM_MB.ACTION, true),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(slider.state, SliderImage.GrabbedKnob);
	events.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(95, 58),
		buttonStates: GEM_MB.ACTION,
	});
	events.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(95, 58), GEM_MB.ACTION, false));
	assert.equal(slider.state, SliderImage.Knob);
	assert.deepEqual(changes, [4]);
	// No Slider OnKeyPress upstream: an arrow key falls through to Control::OnKeyPress
	// (Control.cpp:326–333), which only acts on RETURN, so the knob stays put (r1702 G2).
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.LEFT, true));
	assert.deepEqual(changes, [4], "an arrow key never moves the knob");
	assert.equal(slider.onKeyPress({ keycode: GEM_KEY.LEFT }), false);
	assert.deepEqual(changes, [4]);
});

// GemRB.GetView (GUIScript.cpp:1129–1160) — the ported helpers read the page's help textarea
// back through its OPTHELP alias (GUIOPTControls.py:36,88,159), so every fake facade needs
// the binding the real one installs.
const GetView = (name, id = 0) => getScriptingView(name, id);

/**
 * A synthetic svc's option store must BE the engine dictionary: `Control_SetVarAssoc`
 * (GUIScript.cpp:1863–1880) and `Slider::UpdateState` (Slider.cpp:84–90) read
 * `core->GetDictionary()`, never the script's `GetVar` seam, so a fake svc whose
 * `getOption` reads a private object leaves the sliders bound to an empty map (the
 * oracle starts them from the live value). Returns the store the assertions read.
 */
function optionDictionary(options = { ...gameplayOptionDefaults }) {
	const dict = new Map(Object.entries(options));
	setGuiDictionary(dict);
	return options;
}

test("Gameplay Options binds authored labels, help, sliders, checkboxes, and Hotkeys", () => {
	const manager = new WindowManager();
	const window = manager.createWindow(8, new Region(0, 0, 640, 480));
	window.assignScriptingRef(0, "TEST");
	for (const id of [1, 2, 3, 12, 14, 19, 42, 47, 50]) {
		const slider = id <= 3 || id === 12;
		const control = slider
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
	const options = optionDictionary();
	let saved = 0;
	const factory = { getFrame: (frame) => new Sprite2D(new Region(0, 0, 16, 16)) };
	openGameplayOptions({
		// GameCheck over svc.gameType: the BG2/EE arm binds Heal Party + the Hotkey page
		// (GUIOPT.py:319–327, r1660 W10-GUISB-10).
		gameType: "bg2",
		loadWindow: () => window,
		getString: (ref) => `[${ref}]`,
		GetView,
		gs: { gameData: { getFactoryResource: () => factory } },
		getOption: (name) => getGuiDictionary().get(name),
		setOption: (name, value) => {
			// keep the test's own view in step with the engine dictionary
			options[name] = value;
			getGuiDictionary().set(name, value);
		},
		saveConfig: () => saved++,
	});
	const tooltips = window.getControl(1);
	assert.equal(tooltips.getPosition(), 5);
	assert.equal(tooltips.tooltip, "");
	assert.equal(window.getControl(21).tooltip, "");
	pressOption(window.getControl(21));
	assert.equal(window.getControl(40).queryText(), "[18017]");
	stepSlider(tooltips);
	assert.equal(options.Tooltips, 60);
	assert.equal(window.getControl(40).queryText(), "[18017]");
	for (const [id, label, variable, , help, initial] of [
		[19, 27, "Gore", 17182, 18023, ButtonState.UNPRESSED],
		[42, 44, "Infravision", 11795, 11797, ButtonState.UNPRESSED],
		[47, 46, "Weather", 20618, 20619, ButtonState.SELECTED],
	]) {
		const checkbox = window.getControl(id);
		assert.equal(checkbox.state, initial);
		assert.equal(checkbox.tooltip, "");
		assert.equal(window.getControl(label).tooltip, "");
		pressOption(window.getControl(label));
		assert.equal(window.getControl(40).queryText(), `[${help}]`);
		pressOption(checkbox);
		assert.equal(options[variable], initial === ButtonState.SELECTED ? 0 : 1);
		assert.equal(
			checkbox.state,
			initial === ButtonState.SELECTED ? ButtonState.UNPRESSED : ButtonState.SELECTED,
		);
	}
	assert.equal(window.getControl(51).text, "[816]");
	assert.equal(window.getControl(51).state, ButtonState.UNPRESSED);
	assert.equal(window.getControl(51).supportsAction(ControlAction.Click), true);
	assert.equal(pressOption(window.getControl(51)), true);
	assert.equal(saved, 0);
	pressOption(window.getControl(7));
	assert.equal(saved, 1);
});

test("Audio Options opens Character Sounds with authored checkboxes, radios, help, and close actions", () => {
	const manager = new WindowManager();
	const audio = manager.createWindow(7, new Region(0, 0, 640, 480));
	const sounds = manager.createWindow(12, new Region(0, 0, 640, 480));
	for (const id of [1, 2, 3, 4, 22]) {
		const slider = new Slider(new Region(10, id * 22, 60, 20), new Point(3, 3), 10, 10);
		slider.controlId = id;
		audio.addSubview(slider);
	}
	for (const id of [13, 16, 17, 18, 19, 20, 24, 25]) {
		const button = new Button(new Region(10, id * 22, 80, 20));
		button.controlId = id;
		audio.addSubview(button);
	}
	const audioHelp = new Label(new Region(10, 430, 200, 30));
	audioHelp.controlId = 14;
	audio.addSubview(audioHelp);
	for (const id of [5, 6, 7, 8, 9, 10, 18, 19, 20, 21, 24, 25, 57, 58, 59, 60]) {
		const button = new Button(new Region(10, id * 7, 80, 20));
		button.controlId = id;
		sounds.addSubview(button);
	}
	const soundHelp = new Label(new Region(10, 430, 200, 30));
	soundHelp.controlId = 16;
	sounds.addSubview(soundHelp);
	const options = optionDictionary();
	let saved = 0;
	const factory = { getFrame: (frame) => new Sprite2D(new Region(0, 0, 16, 16)) };
	const svc = {
		loadWindow: (id) => (id === 7 ? audio : sounds),
		getString: (ref) => `[${ref}]`,
		GetView,
		gs: { gameData: { getFactoryResource: () => factory } },
		getOption: (name) => getGuiDictionary().get(name),
		setOption: (name, value) => {
			// keep the test's own view in step with the engine dictionary
			options[name] = value;
			getGuiDictionary().set(name, value);
		},
		saveConfig: () => saved++,
	};
	openAudioOptions(svc);
	assert.equal(manager.modalWindow(), audio);
	const characterSounds = audio.getControl(13);
	assert.equal(characterSounds.text, "[17778]");
	assert.equal(characterSounds.state, ButtonState.UNPRESSED);
	assert.equal(pressOption(characterSounds), true);
	assert.equal(manager.modalWindow(), sounds);
	assert.equal(soundHelp.queryText(), "[18041]");
	for (const [id, label, variable, , help, initial] of [
		[5, 20, "Subtitles", 17138, 18015, ButtonState.UNPRESSED],
		[6, 18, "Attack Sounds", 17139, 18013, ButtonState.SELECTED],
		[7, 19, "Footsteps", 17140, 18014, ButtonState.SELECTED],
	]) {
		const checkbox = sounds.getControl(id);
		assert.equal(checkbox.state, initial);
		assert.equal(checkbox.tooltip, "");
		assert.equal(sounds.getControl(label).tooltip, "");
		pressOption(sounds.getControl(label));
		assert.equal(soundHelp.queryText(), `[${help}]`);
		pressOption(checkbox);
		assert.equal(options[variable], initial === ButtonState.SELECTED ? 0 : 1);
		assert.equal(
			checkbox.state,
			initial === ButtonState.SELECTED ? ButtonState.UNPRESSED : ButtonState.SELECTED,
		);
	}
	for (const [ids, selected] of [
		[[8, 9, 10], 9],
		[[58, 59, 60], 59],
	]) {
		assert.equal(sounds.getControl(selected).state, ButtonState.SELECTED);
		for (const id of ids) {
			if (id !== selected) assert.equal(sounds.getControl(id).state, ButtonState.UNPRESSED);
		}
	}
	pressOption(sounds.getControl(8));
	assert.equal(options["Command Sounds Frequency"], 3);
	assert.equal(sounds.getControl(8).state, ButtonState.SELECTED);
	assert.equal(sounds.getControl(9).state, ButtonState.UNPRESSED);
	assert.equal(sounds.getControl(10).state, ButtonState.UNPRESSED);
	assert.equal(soundHelp.queryText(), "[18016]");
	pressOption(sounds.getControl(21));
	assert.equal(soundHelp.queryText(), "", "radio buddy's absent focused text clears help");
	pressOption(sounds.getControl(60));
	assert.equal(options["Selection Sounds Frequency"], 1);
	assert.equal(sounds.getControl(60).state, ButtonState.SELECTED);
	assert.equal(sounds.getControl(58).state, ButtonState.UNPRESSED);
	assert.equal(sounds.getControl(59).state, ButtonState.UNPRESSED);
	assert.equal(soundHelp.queryText(), "[11352]");
	pressOption(sounds.getControl(24));
	assert.equal(manager.modalWindow(), audio);
	assert.equal(saved, 0, "Character Sounds Done only closes the child window");
	pressOption(audio.getControl(25));
	assert.equal(manager.modalWindow(), null);
	assert.equal(saved, 1, "Audio Cancel closes and saves the configuration");
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} GUIOPT changes live gameplay and autopause settings`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const logger = {
			warning() {},
			debug: (l, m) => console.warn("DBG D", l, m),
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path, CapFPS: 30 },
			logger,
		});
		await eng.loadCampaignTemplate();
		const configuredSpeed = eng.dictionary.get("Mouse Scroll Speed");
		assert.equal(eng.getMouseScrollSpeed(), Math.max(Math.trunc(configuredSpeed), 1) * 2);
		// Pin the input value; the install's defaults need not be 10. `Interface::Main` derives the
		// step once (`Interface.cpp:996–1013`) and the canonical store is the law afterwards, so the
		// pin moves the store the way the GUIOPT slider does — `GemRB.SetMouseScrollSpeed`
		// (`GUIOPT.py:335–338`, `Interface.cpp:3541–3544`) — rather than rewriting the dictionary
		// behind it (round-53 OPT53-6 retired the boot-private shadow that used to do that).
		eng.setGameplayOption("Mouse Scroll Speed", 10, { startup: true });
		eng.guiScriptSvc().SetMouseScrollSpeed(10);
		const pack = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		// GUIOPT ids only — GUISAVE:0 (opened by the Save Game button since r1659,
		// W10-GUISB-4) is a different pack and is refused here.
		const loadWindow = (id) =>
			id === 0
				? null
				: createWindowFromChu(
						pack,
						pack.windows.findIndex((entry) => entry.windowId === id),
						{
							windowManager: manager,
							getString: eng.getString,
							getFont: eng.cache.peekBamFont,
							getBackgroundSprite: eng.cache.peekMosSprite,
							getAnimationFactory: eng.cache.peekBamFactory,
						},
					);
		const root = loadWindow(2);
		const opened = [];
		let persisted = 0;
		const ref = (name) =>
			name === "Difficulty Level"
				? eng.game.difficulty
				: (eng.dictionary.get(name) ?? gameplayOptionDefaults[name]);
		const scripts = [];
		bindOptionsWindow(root, {
			gameType: eng.gameType,
			loadWindow,
			getString: eng.getString,
			// The opened pages read their OPTHELP/OPTWIN aliases back through GemRB.GetView.
			GetView: (name, id = 0) => eng.guiScriptSvc().getView(name, id),
			gs: eng.guiScript,
			getOption: ref,
			setOption: (name, value) => eng.setGameplayOption(name, value),
			// GemRB.SetMouseScrollSpeed / GemRB.GetVar, the two bindings
			// DisplayHelpMouseScrollingSpeed reaches (GUIOPT.py:335–338).
			SetMouseScrollSpeed: (speed) => eng.guiScriptSvc().SetMouseScrollSpeed(speed),
			getVar: (name) => eng.dictionary.get(name) ?? 0,
			isDifficultyLocked: () => eng.game.hofMode,
			saveConfig: () => persisted++,
			// GUIOPT.py:454–456 / :450–453 — the buttons drive the engine mechanics now
			// (r1659 W10-GUISB-4): Load hands over to GUILOAD, Save opens GUISAVE.
			setNextScript: (name) => scripts.push(name),
			quitGame: () => {},
			quit: () => {},
		});
		pressOption(root.getControl(5));
		assert.deepEqual(scripts, ["GUILOAD"], "Load Game sets the next script");
		pressOption(root.getControl(6)); // Save Game: GUISAVE refused here
		assert.equal(eng.getMouseScrollSpeed(), 20);
		pressOption(root.getControl(9));
		const gameplay = manager.modalWindow();
		assert.equal(gameplay.windowId, 8);
		const tooltips = gameplay.getControl(1);
		assert.equal(tooltips.getPosition(), 5);
		assert.equal(tooltips.tooltip, "");
		pressOption(gameplay.getControl(21));
		assert.equal(gameplay.getControl(40).queryText(), eng.getString(18017));
		stepSlider(tooltips);
		assert.equal(ref("Tooltips"), 60);
		for (const [id, label, variable, , help, initial] of [
			[19, 27, "Gore", 17182, 18023, ButtonState.UNPRESSED],
			[42, 44, "Infravision", 11795, 11797, ButtonState.UNPRESSED],
			[47, 46, "Weather", 20618, 20619, ButtonState.SELECTED],
		]) {
			const checkbox = gameplay.getControl(id);
			assert.equal(checkbox.state, initial);
			assert.equal(checkbox.tooltip, "");
			assert.equal(gameplay.getControl(label).tooltip, "");
			pressOption(gameplay.getControl(label));
			assert.equal(gameplay.getControl(40).queryText(), eng.getString(help));
			pressOption(checkbox);
			assert.equal(ref(variable), initial === ButtonState.SELECTED ? 0 : 1);
		}
		assert.equal(gameplay.getControl(51).text, eng.getString(816));
		assert.equal(gameplay.getControl(51).state, ButtonState.UNPRESSED);
		stepSlider(gameplay.getControl(2));
		assert.equal(ref("Mouse Scroll Speed"), 15);
		assert.equal(eng.getMouseScrollSpeed(), 30);
		assert.equal(gameplay.getControl(40).queryText(), eng.getString(18018));
		stepSlider(gameplay.getControl(3), -1);
		// KEYSCROLL-1: upstream's default of 64 is past this slider's end, so opening the page
		// stored 0 and the arrow keys went dead. From 20, one step left is 15.
		assert.equal(ref("Keyboard Scroll Speed"), 15);
		stepSlider(gameplay.getControl(12));
		// The slider starts from the store the engine reads: `Difficulty Level` is 2, Core
		// Rules, at boot (DIFFSTART-2), so one step lands on 3 (`Actor.cpp:1600–1601`; the field
		// used to start at 0 and disagree with the dictionary — R15-2, r2105).
		assert.equal(eng.game.difficulty, 3);
		pressOption(gameplay.getControl(50));
		assert.equal(ref("Heal Party on Rest"), 1);
		pressOption(gameplay.getControl(6));
		const autopause = manager.modalWindow();
		assert.equal(autopause.windowId, 10);
		if (edition === "EE") {
			const y = (id) => autopause.getControl(0x10000000 + id).frame.y;
			assert.deepEqual([y(5), y(7), y(9), y(22)], [y(6), y(8), y(11), y(27)], "OPTROWS-1");
		}
		pressOption(autopause.getControl(1));
		pressOption(autopause.getControl(2));
		pressOption(autopause.getControl(34));
		assert.equal(
			ref("Auto Pause State"),
			(1 << AUTOPAUSE.HIT) | (1 << AUTOPAUSE.WOUNDED) | (1 << AUTOPAUSE.TRAP),
		);
		assert.equal(autopause.getControl(1).state, ButtonState.SELECTED);
		autopause.close();
		assert.equal(manager.modalWindow(), gameplay);
		pressOption(gameplay.getControl(20));
		assert.equal(persisted, 1, "Cancel closes the modal and keeps live settings");
		assert.equal(ref("Mouse Scroll Speed"), 15);

		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TEST" });
		eng.game.joinParty(pc);
		const said = [];
		pc.svc().displaymsg.displayConstantStringName = (idx) => said.push(idx);
		const named = [];
		pc.svc().displaymsg.displayStringName = (text) => named.push(text);
		pc.damage(1, 0, null, 0, 0, 0);
		// both lines go through the engine displaymsg. Classic BG2 has no DamageDetail1 and this
		// hit has no damager, so the damage line is the bg1/iwd branch, DisplayStringName of
		// "<Damage1> (1)" (Actor.cpp:4642–4648); the autopause notice is
		// DisplayConstantStringName (Interface.cpp:4088). r1708: the test pinned the IWD2
		// detailed branch (:4633), which classic BG2 never takes.
		// EE takes the detailed branch (:4608–4633) and shifts to Damage1, whose text there has no
		// amount: the port adds it the same way (DAMAGE-AMOUNT-1).
		assert.equal(named.length, 1, "one damage line");
		assert.match(named[0], / \(1\)$/);
		assert.deepEqual(said, [HCStrings.ApUnusable + AUTOPAUSE.HIT]);
		assert.equal(eng.isPaused(), true);
		eng.setPause(false, { forced: true, quiet: true });
		// WOUNDPAUSE-1: the hit that takes a member below 30% pauses, and the ones after it do not
		pc.setBase(IE.IE_HITPOINTS, Math.ceil(pc.getStat(IE.IE_MAXHITPOINTS) * 0.3));
		pc.damage(1, 0, null, 0, 0, 0);
		assert.equal(said.at(-1), HCStrings.ApUnusable + AUTOPAUSE.WOUNDED);
		eng.setPause(false, { forced: true, quiet: true });
		pc.damage(1, 0, null, 0, 0, 0);
		assert.equal(said.at(-1), HCStrings.ApUnusable + AUTOPAUSE.HIT);
		eng.setPause(false, { forced: true, quiet: true });
		await eng.cache.prefetchArea("AR0601");
		const map = eng.game.getMap("AR0601", true);
		const trap = map.addContainer("test", 0, null);
		trap.setTrapDetected(1);
		assert.equal(said.at(-1), HCStrings.ApUnusable + AUTOPAUSE.TRAP);
	});
}

test("Options Quit opens the Save/Quit/Cancel confirmation and dispatches", () => {
	const manager = new WindowManager();
	const options = manager.createWindow(2, new Region(0, 0, 300, 300));
	let quit;
	for (const cid of [5, 6, 7, 8, 9, 10, 11]) {
		const b = new Button(new Region(10, cid * 22, 80, 20));
		b.controlId = cid;
		options.addSubview(b);
		if (cid === 10) quit = b;
	}
	const loadWindow = (id) => {
		assert.equal(id, 5);
		const w = manager.createWindow(5, new Region(0, 0, 300, 200));
		for (const cid of [0, 1, 2]) {
			const b = new Button(new Region(10, cid * 25, 80, 20));
			b.controlId = cid;
			w.addSubview(b);
		}
		const label = new Label(new Region(10, 90, 200, 40));
		label.controlId = 3;
		w.addSubview(label);
		return w;
	};
	let quitGameCalled = 0;
	let quitCalled = 0;
	const scripts = [];
	bindOptionsWindow(options, {
		loadWindow,
		getString: (ref) => `[${ref}]`,
		// GUIOPT.py:466–476 — QuitGamePress quits the session and returns to Start;
		// GemRB.Quit is the AskAndExit arm only (r1659 W10-GUISB-4).
		quitGame: () => quitGameCalled++,
		quit: () => quitCalled++,
		setNextScript: (name) => scripts.push(name),
		getView: () => null,
	});
	assert.equal(quit.text, "[13731]");
	pressOption(quit);
	const msg = manager.modalWindow();
	assert.equal(msg.windowId, 5, "Quit confirmation opens modally");
	assert.equal(msg.getControl(3).text, "[16456]");
	assert.equal(msg.getControl(1).text, "[15417]", "Quit Game button");
	pressOption(msg.getControl(1));
	assert.equal(quitGameCalled, 1, "Quit Game ends the session (GUIOPT.py:475)");
	assert.deepEqual(scripts, ["Start"], "and hands over to the Start script");
	assert.equal(quitCalled, 0, "GemRB.Quit is the AskAndExit arm only");
	assert.equal(manager.modalWindow(), null, "confirmation closes");
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} Feedback window toggles Effect Text Level bits`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { openFeedbackOptions } = await import("../src/GUIScripts/GUIOPT.js");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const chu = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		const before = eng.dictionary.get("Effect Text Level") ?? 126;
		openFeedbackOptions({
			loadWindow,
			gs: eng.guiScript,
			GetView: (name, id = 0) => eng.guiScriptSvc().getView(name, id),
			getString: eng.getString,
			getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
			setOption: (name, value) => eng.setGameplayOption(name, value),
		});
		const fb = manager.modalWindow();
		assert.equal(fb.windowId, 9, "Feedback window opens modally");
		// OPT53-9: Done is only the RETURN default (GUIOPTControls.py:113), never focused; focus
		// stays where Window::SubviewAdded's TrySetFocus put it (Window.cpp:88–90)
		assert.equal(fb.focused?.controlId, 8, "focus is the window's own, not Done (26)");
		// control 10 is the to-hit bit (1); toggling flips that bit
		const toHit = fb.getControl(10);
		const wasSelected = toHit.state === ButtonState.SELECTED;
		pressOption(toHit);
		const after = eng.dictionary.get("Effect Text Level");
		assert.equal(Boolean(after & 1), !wasSelected, "to-hit feedback bit toggled");
		assert.equal(after & ~1, before & ~1, "other bits unchanged");
	});
}

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} Audio and Character Sounds controls persist and refresh actor config`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { openAudioOptions } = await import("../src/GUIScripts/GUIOPT.js");
		const { CFGCache } = await import("../src/core/Scriptable/Actor.js");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const chu = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		let saved = 0;
		for (const [name, value] of [
			["Effect Text Level", 126],
			["Subtitles", 0],
			["Attack Sounds", 1],
			["Footsteps", 1],
			["Command Sounds Frequency", 2],
			["Selection Sounds Frequency", 2],
		]) {
			eng.setGameplayOption(name, value);
		}
		openAudioOptions({
			loadWindow,
			gameType: eng.gameType,
			gs: eng.guiScript,
			GetView: (name, id = 0) => eng.guiScriptSvc().getView(name, id),
			getString: eng.getString,
			getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
			setOption: (name, value) => eng.setGameplayOption(name, value),
			saveConfig: () => saved++,
		});
		const audio = manager.modalWindow();
		assert.equal(audio.windowId, 7, "Audio window opens modally");
		const music = audio.getControl(4);
		assert.ok(music, "Volume Music slider present");
		music.setPosition(3);
		music.performAction(ControlAction.ValueChange);
		assert.equal(eng.dictionary.get("Volume Music"), 30, "slider position x10 persists");
		const characterSounds = audio.getControl(13);
		assert.equal(characterSounds.text, eng.getString(17778));
		assert.equal(characterSounds.state, ButtonState.UNPRESSED);
		pressOption(characterSounds);
		const sounds = manager.modalWindow();
		assert.equal(sounds.windowId, 12, "Character Sounds opens above Audio Options");
		assert.equal(sounds.getControl(16).queryText(), eng.getString(18041));
		for (const [id, label, variable, , help, initial] of [
			[5, 20, "Subtitles", 17138, 18015, ButtonState.UNPRESSED],
			[6, 18, "Attack Sounds", 17139, 18013, ButtonState.SELECTED],
			[7, 19, "Footsteps", 17140, 18014, ButtonState.SELECTED],
		]) {
			const checkbox = sounds.getControl(id);
			assert.equal(checkbox.state, initial);
			assert.equal(checkbox.tooltip, "");
			assert.equal(sounds.getControl(label).tooltip, "");
			pressOption(sounds.getControl(label));
			assert.equal(sounds.getControl(16).queryText(), eng.getString(help));
			pressOption(checkbox);
			assert.equal(eng.dictionary.get(variable), initial === ButtonState.SELECTED ? 0 : 1);
		}
		assert.equal(CFGCache.warCries, 0, "Attack Sounds refreshes Actor config immediately");
		assert.equal(CFGCache.footstepSnds, 0, "Footsteps refreshes Actor config immediately");
		assert.equal(sounds.getControl(9).state, ButtonState.SELECTED);
		assert.equal(sounds.getControl(59).state, ButtonState.SELECTED);
		// RADIO-1: the chosen button does not look like the others
		const pictures = (id) => sounds.getControl(id).buttonImages;
		for (const id of [9, 59])
			assert.notEqual(
				pictures(id)[ButtonImage.Selected],
				pictures(id)[ButtonImage.Unpressed],
				`radio ${id} has its own lit picture`,
			);
		pressOption(sounds.getControl(8));
		assert.equal(eng.dictionary.get("Command Sounds Frequency"), 3);
		assert.equal(CFGCache.commandSndFreq, 3);
		assert.equal(sounds.getControl(8).state, ButtonState.SELECTED);
		assert.equal(sounds.getControl(9).state, ButtonState.UNPRESSED);
		assert.equal(sounds.getControl(10).state, ButtonState.UNPRESSED);
		assert.equal(sounds.getControl(16).queryText(), eng.getString(18016));
		pressOption(sounds.getControl(21));
		assert.equal(sounds.getControl(16).queryText(), "");
		pressOption(sounds.getControl(60));
		assert.equal(eng.dictionary.get("Selection Sounds Frequency"), 1);
		assert.equal(CFGCache.selectionSndFreq, 1);
		assert.equal(sounds.getControl(60).state, ButtonState.SELECTED);
		assert.equal(sounds.getControl(58).state, ButtonState.UNPRESSED);
		assert.equal(sounds.getControl(59).state, ButtonState.UNPRESSED);
		assert.equal(sounds.getControl(16).queryText(), eng.getString(11352));
		pressOption(sounds.getControl(24));
		assert.equal(manager.modalWindow(), audio);
		assert.equal(saved, 0, "Character Sounds Done does not save the parent configuration");
		pressOption(audio.getControl(25));
		assert.equal(manager.modalWindow(), null);
		assert.equal(saved, 1, "Audio Cancel saves the configuration");
	});
}

for (const [edition, install, env, isEE] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA", false],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE", true],
]) {
	test(`BG2 ${edition} Video window Full Screen and BPP controls`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { openVideoOptions } = await import("../src/GUIScripts/GUIOPT.js");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const chu = parseChu(eng.scheduler.getBytesSync("GUIOPT", extToType("chu")), "GUIOPT");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		openVideoOptions({
			loadWindow,
			gs: eng.guiScript,
			gameType: isEE ? "bg2ee" : "bg2",
			GetView: (name, id = 0) => eng.guiScriptSvc().getView(name, id),
			isEE,
			getString: eng.getString,
			getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
			setOption: (name, value) => eng.setGameplayOption(name, value),
		});
		const video = manager.modalWindow();
		assert.equal(video.windowId, 6, "Video window opens modally");
		const fullscreen = video.getControl(9);
		pressOption(fullscreen);
		assert.equal(eng.dictionary.get("Full Screen"), 1, "Full Screen toggles on");
		if (isEE) {
			// DEADOPT-1: brightness, font size, hardware cursor and interface scale, gray and out of use
			for (const [id, buddy, about] of [
				[3, 35, 17203],
				[22, 36, 17204],
				[13, 16, 93703],
				[14, 17, null],
			]) {
				const control = video.getControl(id);
				assert.ok(control.isDisabled() && control.disabledBlit() === BlitFlags.GREY, String(id));
				video.getControl(buddy).performAction(ControlAction.Click);
				const help = video.getControl(33).queryText();
				assert.match(help, /Not used here: /u);
				if (about) assert.ok(help.startsWith(eng.getString(about)), "the game's own description");
			}
			const brightness = video.getControl(3);
			assert.ok(Math.abs(brightness.getPosition() - brightness.knobStepsCount / 2) < 1, "at 50%");
			assert.equal(eng.dictionary.get("Brightness Correction") ?? 0, 0, "nothing is stored");
		}
		if (!isEE) {
			pressOption(video.getControl(6)); // 24 bpp
			assert.equal(eng.dictionary.get("BitsPerPixel"), 24, "BPP radio sets value");
			assert.equal(video.getControl(6).state, ButtonState.SELECTED);
			assert.equal(video.getControl(5).state, ButtonState.UNPRESSED, "siblings deselected");
		}
	});
}

test("BG2:EE stock GUIOPT opens behind the top-window law and pauses the game", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async (t) => {
	const {
		CHUImporter,
		getScriptingView,
		SV_HEIGHT,
		SV_WIDTH,
		selectionChanged,
		toggleOptionsWindow,
		viewAddAlias,
		WindowFlags,
		WindowPosition,
	} = await import("../src/index.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const quiet = {
		warning: (l, m) => console.warn("DBG W", l, m),
		debug() {},
		message() {},
		error: (l, m) => console.warn("DBG E", l, m),
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
			getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		}),
	);

	const optBytes = eng.scheduler.getBytesSync("GUIW10", extToType("chu"));
	assert.ok(optBytes, "stock BG2:EE GUIW10 is mounted");
	const hudChu = parseChu(optBytes, "GUIW10");
	const createHudWindow = (id) =>
		createWindowFromChu(
			hudChu,
			hudChu.windows.findIndex((w) => w.windowId === id),
			{
				windowManager: manager,
				getString: (ref) => eng.getString(ref),
				getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
				getButtonFont: () => null,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
				hasFeature: eng.gameData.services.hasFeature,
			},
		);
	const menu = createHudWindow(0);
	const actions = createHudWindow(3);
	const messages = createHudWindow(12);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	actions.setFlags(WindowFlags.Borderless, BitOp.OR);
	messages.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);
	viewAddAlias(actions, "ACTWIN", 0, true);
	viewAddAlias(messages, "MSGWIN", 0, true);
	const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	assert.equal(eng.game.selectPCSingle(fighter.InParty), true);

	let saveConfigCalls = 0;
	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
		return eng.isPaused() ? 1 : 0;
	};
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => views[name] ?? null,
		// The opened pages read their OPTHELP alias through GemRB.GetView — the real
		// registry, not this HUD-only map (GUIOPTControls.py:36,88,159).
		GetView,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUIOPT", pos),
		gamePause,
		getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
		setOption: (name, value) => eng.setGameplayOption(name, value),
		updateVolume: eng.guiScriptSvc().updateVolume,
		saveConfig: () => saveConfigCalls++,
		onQuit: () => {},
		onLoad: () => {},
		onSave: () => {},
	};
	eng.guiHooks.selectionChanged = () => selectionChanged(svc);

	const optionsButton = menu.getControl(7); // optionTables Options control
	// Earlier tests in this file left GUIOPT windows open; ToggleWindow finds the
	// pack alias and would close that stale window instead of loading ours
	// (GUICommonWindows.py:279–291). Closing it clears its aliases (Window.cpp:38–39).
	getScriptingView("GUIOPT", 2)?.close();

	toggleOptionsWindow(svc, optionsButton);
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored options page");
	assert.equal(eng.isPaused(), true, "GUIOPT.py:104 pauses");
	assert.equal(manager.gameWin.isDisabled(), true);
	assert.equal(actions.isVisible(), false);
	assert.equal(messages.isVisible(), false);
	assert.equal(optionsButton.state, ButtonState.SELECTED);
	assert.equal(eng.guiScript.getVar("OPTBTN"), 7);

	// InitOptionsWindow binds the pane buttons; Gameplay opens modally (GUIOPT.py:286)
	pressOption(page.getControl(9));
	const gameplay = manager.modalWindow();
	assert.equal(gameplay.windowId, 8, "Gameplay pane opens modally");
	assert.notEqual(gameplay.getControl(40), null, "help control 40 bound");
	pressOption(gameplay.getControl(7)); // Done
	assert.ok(manager.modalWindow() === null, "Done closes the pane");
	assert.ok(saveConfigCalls > 0, "pane close saves the configuration (GUIOPT.py:291)");

	const previousAmbientMgr = getAmbientManager();
	const previousMusicLoop = getMusicLoop();
	const previousAudio = getAudioDrv();
	const volumeChanges = [];
	setAudioDriver({
		createStreamable: () => ({ setVolume: (volume) => volumeChanges.push(["music", volume]) }),
	});
	const music = new MusicLoop();
	setAudioDriver(previousAudio);
	setMusicLoop(music);
	const ambientMgr = new AmbientMgr();
	ambientMgr.ambientSources = [{ setVolume: (volume) => volumeChanges.push(["ambient", volume]) }];
	setAmbientManager(ambientMgr);
	t.after(() => {
		setMusicLoop(previousMusicLoop);
		setAmbientManager(previousAmbientMgr);
	});

	const click = (control, local = control.frame.size.center()) => {
		const point = control.convertPointToScreen(local);
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
	};
	click(page.getControl(8));
	const audio = manager.modalWindow();
	assert.equal(audio.windowId, 7);
	const slide = (id, step) => {
		const slider = audio.getControl(id);
		const middle = slider.knobImages[0].Frame.w >> 1;
		const x = slider.knobPos.x + slider.knobStep * step + middle;
		click(slider, new Point(x, slider.knobPos.y));
		assert.equal(slider.getPosition(), step);
	};
	slide(1, 3);
	assert.equal(eng.dictionary.get("Volume Ambients"), 30);
	assert.equal(audio.getControl(14).queryText(), eng.getString(18008));
	slide(4, 6);
	assert.equal(eng.dictionary.get("Volume Music"), 60);
	assert.equal(audio.getControl(14).queryText(), eng.getString(18011));
	slide(2, 4);
	assert.equal(eng.dictionary.get("Volume SFX"), 40);
	slide(3, 5);
	slide(22, 7);
	const settings = getAudioSettings();
	assert.equal(settings.configPresetByChannel(SFXChannel.GUI, new Point()).masterVolume, 40);
	assert.equal(settings.configPresetEnvVoice(SFXChannel.GUI).masterVolume, 50);
	assert.equal(settings.configPresetMovie().masterVolume, 70);
	assert.deepEqual(volumeChanges, [
		["ambient", 30],
		["music", 60],
	]);
	click(audio.getControl(24));

	toggleOptionsWindow(svc, optionsButton);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.equal(eng.isPaused(), false);
	assert.equal(manager.gameWin.isDisabled(), false);
	assert.equal(actions.isVisible(), true);
	assert.equal(messages.isVisible(), true);
	assert.equal(optionsButton.state, ButtonState.UNPRESSED);
});

test("SetGfxCorrection hands the dictionary values to GemRB.SetGamma (GUIOPT.py:191–200)", async () => {
	const { setGfxCorrection } = await import("../src/GUIScripts/GUIOPT.js");
	const calls = [];
	const svcFor = (gameType) => ({
		gameType,
		getOption: (name) => ({ "Brightness Correction": 24, "Gamma Correction": 5 })[name],
		SetGamma: (brightness, gamma) => calls.push([gameType, brightness, gamma]),
	});
	setGfxCorrection(svcFor("bg2"));
	setGfxCorrection(svcFor("how")); // HoW/IWD2 sliders have 10/11 ticks: gamma halves
	setGfxCorrection(svcFor("iwd2"));
	assert.deepEqual(calls, [
		["bg2", 24, 5],
		["how", 24, 2],
		["iwd2", 24, 2],
	]);
});
