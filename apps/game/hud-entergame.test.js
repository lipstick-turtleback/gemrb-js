// SPDX-License-Identifier: GPL-2.0-or-later
// Interface.cpp:868–874 order: Game.EnterGame runs MessageWindow.OnLoad (bg2
// Game.py:20–24) before ChangeMap loads the protagonist's area, so Game::LoadMap's
// EndLoadScreen (LoadScreen.py:61–64) appends the loading hint into MsgSys.
// Data-gated on the mounted BG2:EE install (GRB_TEST_EE=1).

import assert from "node:assert/strict";
import test from "node:test";
import {
	ButtonState,
	bootEngine,
	Color,
	ControlAction,
	EventMgr,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	GS,
	getAudioPlayback,
	getDraggedItem,
	getSaveGameIterator,
	getScriptingView,
	IE_INV_ITEM,
	Inventory,
	Point,
	ProtagonistMode,
	Region,
	ScriptEngine,
	SLOT,
	Sprite2D,
	viewAddAlias,
} from "@gemrb-js/engine";
import {
	getNextScript,
	getQuitFlag,
	QuitFlags,
	setTimerClock,
	updateTimers,
} from "../../packages/engine/src/core/Interface.js";
import { MemoryFilesystem } from "../../packages/engine/src/core/Resources/memory-fs.js";
import { IF, SCR } from "../../packages/engine/src/core/Scriptable/Scriptable.js";
import { getSelectionChangeHandler } from "../../packages/engine/src/GUIScripts/GUICommonWindows.js";
import { IE } from "../../packages/engine/src/includes/ie_stats.js";
import { importCharacter } from "../../packages/engine/src/plugins/CREImporter/CREImporter.js";
import { getEffects } from "../../packages/engine/src/plugins/GUIScript/GUIScript.js";
import { loadHudWindows, openHudCanvas, prepareHudWindowManager } from "./gui-window.js";

const STATE_DEAD = 0x800; // ie_stats.py STATE_DEAD

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

test("first map load after the HUD panes appends the load hint to MsgSys", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	let swaps = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		// Interface::LoadProgress (Interface.cpp:3116–3133) swaps the video buffers.
		video: { init: () => 0, swapBuffers: () => swaps++ },
		logger: quiet,
	});
	let now = 0;
	setTimerClock(() => now);
	const previousLoadMap = eng.game.services.loadMapResource;
	try {
		const prepared = prepareHudWindowManager(eng, { getScreenSize: () => ({ w: 1024, h: 768 }) });
		const [windows, repeat] = await Promise.all([
			loadHudWindows(eng, "GUIW10", prepared),
			loadHudWindows(eng, "guiw10", prepared),
		]);
		assert.ok(repeat === windows, "concurrent loads reuse the fully bound HUD");
		// Node has no video driver: keep the real manager for LoadWindow but let
		// LoadProgress's DrawWindows pass record instead of rasterizing.
		let draws = 0;
		eng.guiHooks.windowManager = {
			setCursorFeedback: () => 0,
			drawWindows: () => draws++,
		};
		assert.ok(windows?.msgWin, "GUIW10 message pane loads");
		const log = getScriptingView("MsgSys", 0);
		assert.equal(log, windows.msgWin.getControl(1), "MessageWindow.OnLoad aliases MsgSys");
		// Record the TextArea::AppendText calls; the markup layout itself needs the
		// BAM fonts, which TextArea tests pin separately.
		const appended = [];
		const append = log.appendText.bind(log);
		log.appendText = (text) => {
			appended.push(text);
			return append(text);
		};

		// Game::LoadMap (Game.cpp:856–902): uncached map → StartLoadScreen/
		// SetLoadScreen, then LoadProgress(100) → EndLoadScreen.
		eng.game.services.loadMapResource = () => ({ getScriptRef: () => "AR0602" });
		assert.equal(eng.game.loadMap("AR0602", true), 0);
		const loadWin = getScriptingView("LOADWIN", 0);
		assert.ok(loadWin, "the guils loading window opened on the HUD manager");
		const hint = loadWin.getControl(2).queryText();
		assert.ok(hint, "the loading window carries a hint");
		// LoadScreen.py:62–63 — the same hint, in the authored markup.
		assert.deepEqual(appended, [`[p][color=f1f28d]${hint}[/color][/p]\n`]);
		assert.deepEqual([draws, swaps], [1, 1], "LoadProgress(100) drew and swapped once");
		assert.equal(loadWin.isVisible(), true, "the window closes on its 500ms timer");
		now = 500;
		updateTimers(now);
		assert.equal(getScriptingView("LOADWIN", 0), null, "the closed window drops its alias");
	} finally {
		eng.game.services.loadMapResource = previousLoadMap;
		now = 10_000;
		setTimerClock(null);
		for (const group of ["LOADWIN", "LOAD_PROG"]) {
			const ref = ScriptEngine.getScriptingRef(group, 0);
			ref?.getObject().removeScriptingRef(ref);
		}
	}
});

test("BG2:EE HUD uses original CHU windows through screen input", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createSDL } = await import("@gemrb-js/sdl");
	const { SDL20VideoDriver, loadGameFonts, extToType, setVideoDriver } = await import(
		"@gemrb-js/engine"
	);
	const { Verbal } = await import("../../packages/engine/src/core/Scriptable/Actor.js");
	const { encodePng } = await import(
		"../../packages/engine/src/plugins/PNGImporter/PNGImporter.js"
	);
	const path = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	let now = 0;
	const SDL = createSDL({ now: () => now, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 1024, h: 768 }, 32, false, "CHU test", false), 0);
	const exports = new MemoryFilesystem();
	// The EE profile folder is named by the install's engine.lua (Interface.cpp:226–253), and
	// AddGameOverrides(true) makes it config.GameProfile — so the profile folders live under
	// this name, not under GemRB's "gemrb" default (InterfaceConfig.h:66).
	const PROFILE = "Baldur's Gate II - Enhanced Edition";
	const customPortrait = await encodePng({
		width: 2,
		height: 1,
		rgba: Uint8Array.of(12, 34, 56, 255, 78, 90, 123, 128),
	});
	const customSmall = await encodePng({
		width: 1,
		height: 1,
		rgba: Uint8Array.of(123, 90, 78, 255),
	});
	exports.addFile("portraits/TESTPORT.png", customPortrait);
	exports.addFile(`test-profile/${PROFILE}/portraits/CUSTOMM.png`, customPortrait);
	exports.addFile(`test-profile/${PROFILE}/portraits/CUSTOMS.png`, customSmall);
	const install = new NodeFilesystem(path);
	const stockScript = install.openSync("scripts/aGen.BS");
	exports.addFile(
		`test-profile/${PROFILE}/scripts/TESTAI.bs`,
		stockScript.readSync(0, stockScript.size),
	);
	await stockScript.close();
	const filesystem = new Proxy(install, {
		get(target, key) {
			const method = Reflect.get(target, key);
			if (typeof method !== "function") return method;
			return (entry, ...args) =>
				typeof entry === "string" &&
				(entry.startsWith("test-profile") || /^portraits(?:\/|$)/i.test(entry)) &&
				key in exports
					? exports[key](entry, ...args)
					: method.call(target, entry, ...args);
		},
	});
	const eng = await bootEngine({
		filesystem,
		compression: nodeCompression,
		config: { gamePath: path, Width: 1024, Height: 768 },
		logger: quiet,
		video,
		getMilliseconds: () => now,
		userProfilePath: "test-profile",
		writeCharacterFile(name, bytes) {
			exports.addFile(name, bytes);
			return true;
		},
	});
	// No pre-game start flow in this harness: drop the script Interface::Init armed
	// (Interface.cpp:408) exactly like the host's dev entries (?debug=1 / ?save=). A pending
	// CHANGESCRIPT would make the first updateGameLoop clear the EventFlag this test queues.
	eng.clearNextScript();
	setVideoDriver(video);
	// The campaign exit is engine law (GUICommonWindows.returnToStart runs
	// GemRB.QuitGame + GemRB.SetNextScript("Start"), GUIOPT.py:475–476), so the host has no
	// seam to watch for it: the assertion reads the engine's own next-script field
	// (Interface.h:344). Each phase clears it first so a stale value cannot pass.
	const rootSvc = () => eng.guiScriptSvc();
	const clearExit = () => rootSvc().setNextScript("");
	const exitTarget = () => getNextScript();
	await loadGameFonts({
		loadTable: (name) => eng.gameData.loadTable(name),
		loadBam: eng.cache.peekBamFont,
		getTtfBytes: (name) => eng.scheduler.getBytesSync(name, extToType("ttf")),
		video,
	});
	await eng.loadCampaignTemplate();
	eng.game.locals.set("CHAPTER", 0);
	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "Fighter" });
	const mage = eng.createPartyMember({ classId: 1, level: 5, name: "Mage" });
	for (const pc of [fighter, mage]) eng.game.joinParty(pc);
	mage.setPortrait("TESTPORT", 1);
	assert.equal(eng.cache.peekImageMgr("TESTPORT")?.getSize().w, 2, "PNG imports through the cache");
	assert.equal(mage.copyPortrait(0)?.Frame.w, 2, "the actor resolves the custom portrait");
	mage.StrRefs[Verbal.Bio] = 10645;
	mage.setBase(IE.IE_MC_FLAGS, mage.getStat(IE.IE_MC_FLAGS) | IE.MC_EXPORTABLE);
	eng.game.selectActor(fighter, true, 1);
	eng.game.selectPCSingle(fighter.InParty);

	const loadRequests = [];
	let navigation = Promise.withResolvers();
	const savedNames = [];
	let saveOutcome = Promise.withResolvers();
	const previewSprite = new Sprite2D(new Region(0, 0, 4, 2));
	let captures = 0;
	eng.saveGame = (name, _slot, preview) => {
		savedNames.push(name);
		assert.equal(preview, previewSprite, "Options passes its captured preview to the writer");
		return 0;
	};
	const hud = await openHudCanvas(eng, "GUIW10", {
		hud: {
			getSingleSelection: () => eng.game.getSelectedPCSingle(),
			getTarget: () => eng.control.overMe,
		},
		getScreenSize: () => ({ w: 1024, h: 768 }),
		gameControl: eng.control,
		saves: {},
		saveOperation: (write) => {
			write();
			return saveOutcome.promise;
		},
		onLoadGame: (slot) => {
			loadRequests.push(slot);
			return navigation.promise;
		},
	});
	assert.ok(hud);
	// LOGOPEN-2: check the actual text area after MessageWindow.py:218–225 applies the size.
	assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG);
	assert.ok(hud.msgWin.getControl(1).frame.h >= 5 * 22, "room for five lines of log text");
	// Interface::StartGameControl (Interface.cpp:707) — this fixture enters no game through QF_ENTERGAME
	viewAddAlias(eng.control, "GC", 0, true);
	video.setEventMgr(hud.events);
	t.after(() => hud.manager.dispose());

	function click(window, id, button = GEM_MB.ACTION, mod = 0) {
		const control = window.getControl(id);
		assert.ok(control, `window ${window.windowId} control ${id} exists`);
		clickPoint(
			control.convertPointToScreen(
				new Point(Math.floor(control.frame.w / 2), Math.floor(control.frame.h / 2)),
			),
			button,
			mod,
		);
	}

	function clickPoint(point, button = GEM_MB.ACTION, mod = 0) {
		now += hud.events.DCDelay + 1;
		hud.events.dispatchEvent(EventMgr.createMouseMotionEvent(point, mod));
		hud.events.dispatchEvent(EventMgr.createMouseBtnEvent(point, button, true, mod));
		hud.events.dispatchEvent(EventMgr.createMouseBtnEvent(point, button, false, mod));
	}
	const key = (code) => {
		hud.events.dispatchEvent(EventMgr.createKeyEvent(code, true));
		hud.events.dispatchEvent(EventMgr.createKeyEvent(code, false));
	};

	const highlightFlags = 0x06; // Map.h:230–231 DEBUG_SHOW_CONTAINERS and DEBUG_SHOW_DOORS
	const tab = (down) => hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.TAB, down));
	tab(true);
	assert.equal(eng.control.mapDebugFlags() & highlightFlags, highlightFlags, "Tab reveals objects");
	assert.equal(eng.control.revealDetails, false, "Tab leaves the sidebar toggle off");
	click(hud.partyWin, 9);
	tab(false);
	assert.equal(eng.control.revealDetails, true, "clicking during Tab keeps the toggle on");
	tab(true);
	click(hud.partyWin, 9);
	assert.equal(eng.control.revealDetails, false, "the second click turns off the toggle");
	assert.equal(eng.control.mapDebugFlags() & highlightFlags, highlightFlags, "Tab still reveals");
	click(hud.menuWin, 4);
	const records = getScriptingView("GUIREC", 2);
	assert.equal(hud.getTopWindow(), records);
	// GUIREC.py:121–127 — the harness PC's portrait is "None": Actor::CopyPortrait returns null
	// for it ("skip our fallback", Actor.cpp:6481), GetPlayerPortrait's Sprite is None, and
	// Button_SetPicture(None, "NOPORTMD") clears the button (GUIScript.cpp:3380–3382, CHU-51).
	assert.equal(
		records.getControl(2).picture,
		null,
		"a None portrait sprite leaves the button blank",
	);
	tab(false);
	assert.equal(
		eng.control.mapDebugFlags() & highlightFlags,
		0,
		"Tab releases inside the Records page",
	);
	click(hud.partyWin, 1);
	assert.equal(eng.game.getSelectedPCSingle(), mage);
	eng.updateGameLoop(); // The frame dispatches the queued portrait selection event.
	const portrait = records.getControl(2).picture;
	const { w, h } = records.getControl(2).frame;
	assert.deepEqual([portrait?.Frame.w, portrait?.Frame.h], [w, h], "the portrait fills its frame");
	const corner = portrait.getPixel(new Point(w - 1, 0));
	const pixel = new Color(78, 90, 123, 128); // the file's own, which the enlarging sharpens a little
	for (const c of ["r", "g", "b", "a"])
		assert.ok(
			Math.abs(corner[c] - pixel[c]) < 20,
			`the stock Record portrait can load a PNG: ${c}`,
		);
	click(records, 1);
	const info = hud.manager.modalWindow();
	assert.ok(info);
	assert.equal(info, getScriptingView("GUIREC", 4));
	assert.equal(info.getControl(0x10000000).queryText(), mage.getLongName());
	assert.match(info.getControl(0x10000006).queryText(), /hour/);
	click(info, 26);
	const biography = hud.manager.modalWindow();
	assert.equal(biography, getScriptingView("GUIREC", 12));
	assert.equal(biography.getControl(0).queryText(), eng.getString(10645));
	click(biography, 2);
	assert.equal(hud.manager.modalWindow(), info);
	click(info, 24);
	assert.equal(hud.manager.modalWindow(), null);
	click(records, 50);
	const customize = hud.manager.modalWindow();
	assert.equal(customize?.windowId, 17, "Customize opens GUIREC:17");
	const openAppearance = () => {
		click(customize, 0);
		const window = hud.manager.modalWindow();
		assert.ok(window && window === getScriptingView("GUIREC", 18));
		return window;
	};
	let appearance = openAppearance();
	const initialPreview = appearance.getControl(0).picture;
	assert.ok(initialPreview, "the stock portrait preview has art");
	click(appearance, 2);
	assert.ok(
		appearance.getControl(0).picture !== initialPreview,
		"Next previews a different portrait",
	);
	click(appearance, 1);
	click(appearance, 4);
	assert.ok(hud.manager.modalWindow() === customize, "Cancel returns to Customize");
	assert.equal(mage.LargePortrait, "TESTPORT");
	appearance = openAppearance();
	click(appearance, 2);
	click(appearance, 3);
	assert.ok(hud.manager.modalWindow() === customize, "Done applies a built-in portrait");
	assert.notEqual(mage.LargePortrait, "TESTPORT");
	assert.ok(mage.copyPortrait(0)?.Frame.w > 2);
	const builtIn = mage.LargePortrait;
	appearance = openAppearance();
	click(appearance, 5);
	const openCustomPortraits = () => {
		const window = hud.manager.modalWindow();
		assert.ok(window && window === getScriptingView("GUIREC", 19));
		assert.equal(window.getControl(10).isDisabled(), true);
		return window;
	};
	const selectPortrait = (window, id, name) => {
		const options = window.getControl(id).selectOptions?.spans ?? [];
		assert.deepEqual(
			options.map((span) => span.text()),
			[name],
		);
		const option = options[0];
		clickPoint(option.convertPointToScreen(new Point(5, Math.floor(option.frame.h / 2))));
	};
	let custom = openCustomPortraits();
	selectPortrait(custom, 2, "CUSTOMM");
	assert.equal(custom.getControl(10).isDisabled(), true);
	selectPortrait(custom, 3, "CUSTOMS");
	assert.equal(custom.getControl(10).isDisabled(), false);
	key(GEM_KEY.ESCAPE);
	assert.ok(hud.manager.modalWindow() === appearance);
	assert.equal(mage.LargePortrait, builtIn);
	click(appearance, 5);
	custom = openCustomPortraits();
	selectPortrait(custom, 2, "CUSTOMM");
	selectPortrait(custom, 3, "CUSTOMS");
	const [medium, small] = [0, 1].map((id) => custom.getControl(id));
	for (const { picture, frame } of [medium, small])
		assert.deepEqual([picture?.Frame.w, picture?.Frame.h], [frame.w, frame.h], "a filled frame");
	assert.ok(
		medium.picture.getPixel(new Point(1, 1)).r < 40,
		"the profile medium image is previewed",
	);
	assert.deepEqual(
		small.picture.getPixel(new Point(1, 1)),
		new Color(123, 90, 78, 255),
		"the profile small image is previewed",
	);
	click(custom, 10);
	assert.ok(hud.manager.modalWindow() === customize, "Done returns to Customize");
	assert.equal(mage.LargePortrait, "CUSTOMM");
	assert.equal(mage.SmallPortrait, "CUSTOMS");
	eng.updateGameLoop();
	assert.deepEqual(
		hud.partyWin.getControl(1).picture?.getPixel(new Point(0, 0)),
		new Color(123, 90, 78, 255),
	);
	click(customize, 9);
	let bioEditor = hud.manager.modalWindow();
	assert.equal(bioEditor?.windowId, 23, "Biography opens GUIREC:23");
	hud.manager.drawWindows(video);
	click(bioEditor, 5);
	click(bioEditor, 2);
	assert.equal(hud.manager.modalWindow(), customize, "Cancel returns to customization");
	click(customize, 9);
	bioEditor = hud.manager.modalWindow();
	const bioText = bioEditor.getControl(4);
	assert.equal(bioText.queryText(), eng.getString(10645));
	assert.ok(bioText.scrollview.vscroll);
	click(bioEditor, 5);
	click(bioEditor, 4);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Mage's custom biography" } });
	assert.equal(bioText.queryText(), "Mage's custom biography");
	click(bioEditor, 1);
	assert.equal(eng.getString(mage.getVerbalConstant(Verbal.Bio)), "Mage's custom biography");
	assert.equal(hud.manager.modalWindow()?.windowId, 17);
	const playback = getAudioPlayback();
	// `GemRB.PlaySound (sound, CHAN_CHAR1, 0, 0, SND_SPEECH)` plays through `Play`, not the
	// speech source (GUIScript.cpp:3752–3777; the SND_SPEECH flag only stops speech when the
	// reference is None). Spying on `playSpeech` pinned the port's old DIVERGENT path
	// (AUD-F1, r2111).
	const play = playback.play.bind(playback);
	const previews = [];
	playback.play = (ref, config) => {
		previews.push(ref);
		return play(ref, config);
	};
	mage.setSoundFolder("Male1");
	const openVoicePicker = () => {
		click(customize, 1);
		const window = hud.manager.modalWindow();
		assert.ok(window && window === getScriptingView("GUIREC", 20));
		return window;
	};
	const selectVoice = (window, name) => {
		const option = window.getControl(5).selectOptions?.spans.find((span) => span.text() === name);
		assert.ok(option, `${name} is listed from the installed game`);
		clickPoint(option.convertPointToScreen(new Point(5, Math.floor(option.frame.h / 2))));
		assert.equal(window.getControl(5).queryText(), name);
	};
	let voicePicker = openVoicePicker();
	assert.equal(voicePicker.getControl(5).queryText(), "Male1");
	selectVoice(voicePicker, "Female1");
	click(voicePicker, 7);
	assert.match(previews.at(-1), /^FEMALE1[A-Z0-9]$/i);
	assert.ok(eng.scheduler.getBytesSync(previews.at(-1), extToType("wav")));
	assert.equal(mage.getSoundFolder(), "Male1", "preview preserves the current voice set");
	key(GEM_KEY.ESCAPE);
	assert.ok(hud.manager.modalWindow() === customize, "Escape returns to Customize");
	assert.equal(mage.getSoundFolder(), "Male1");
	voicePicker = openVoicePicker();
	selectVoice(voicePicker, "Female1");
	click(voicePicker, 10);
	assert.ok(hud.manager.modalWindow() === customize, "Done returns to Customize");
	assert.equal(mage.getSoundFolder(), "Female1");
	assert.equal(openVoicePicker().getControl(5).queryText(), "Female1");
	click(hud.manager.modalWindow(), 11);
	playback.play = play;
	const openScriptPicker = () => {
		click(customize, 3);
		const window = hud.manager.modalWindow();
		assert.ok(window && window === getScriptingView("GUIREC", 11));
		return window;
	};
	const selectScript = (option) => clickPoint(option.convertPointToScreen(new Point(5, 5)));
	const scriptTable = eng.gameData.loadTable("SCRPDESC");
	const advancedRow = scriptTable.getRowIndex("aGen");
	const advancedTitle = eng.getString(scriptTable.queryFieldAsStrRef(advancedRow, 0));
	assert.ok(advancedTitle, "the install defines an Advanced AI title");
	// GUIRECCommon.py:241 — the list loop sets the <script> token to the matched row
	// name before GetString resolves the description, so its "(<script>)" reads
	// "(aGen)"; set the same token here before computing the expected text.
	eng.guiScript.setToken("script", scriptTable.getRowName(advancedRow));
	const description = eng.getString(scriptTable.queryFieldAsStrRef(advancedRow, 1)).trimEnd();
	let scripts = openScriptPicker();
	const aiRows = scripts.getControl(2).selectOptions?.spans ?? [];
	assert.equal(aiRows.filter((span) => span.text().trim() === "None").length, 1);
	assert.ok(
		aiRows.some((span) => span.text().includes("TESTAI")),
		"the profile script is listed",
	);
	assert.ok(eng.scheduler.getBytesSync("TESTAI", extToType("bs")), "the profile script resolves");
	const advanced = aiRows.find((span) => span.text().startsWith(advancedTitle));
	assert.ok(advanced, "the original script list includes aGen.BS");
	selectScript(advanced);
	assert.equal(scripts.getControl(4).queryText().trim(), `${advancedTitle} ${description}`.trim());
	click(scripts, 5);
	assert.ok(hud.manager.modalWindow() === customize, "Done returns to Customize");
	assert.equal(mage.getScript(SCR.CLASS).toLowerCase(), "agen");
	assert.ok(
		mage.Scripts[SCR.CLASS].script?.responseBlocks.length,
		"the AI slot has compiled blocks",
	);
	mage.setScript("AGEN", SCR.CLASS, true);
	scripts = openScriptPicker();
	assert.ok(scripts.getControl(2).queryText().startsWith(advancedTitle));
	selectScript(scripts.getControl(2).selectOptions.spans[0]);
	key(GEM_KEY.ESCAPE);
	assert.ok(hud.manager.modalWindow() === customize, "Escape returns to Customize");
	assert.equal(mage.getScript(SCR.CLASS), "AGEN", "cancel preserves the current script");
	scripts = openScriptPicker();
	selectScript(scripts.getControl(2).selectOptions.spans[0]);
	click(scripts, 5);
	assert.equal(mage.getScript(SCR.CLASS, true), "", "confirming None clears the AI slot");
	click(customize, 7);
	const exportDir = `test-profile/${PROFILE}/characters`;
	const exportName = "MageHero";
	const exportPath = `${exportDir}/${exportName}`;
	const exportCharacter = () => {
		click(records, 36);
		const window = hud.manager.modalWindow();
		assert.ok(window && window === getScriptingView("GUIREC", 13), "Records opens GUIREC:13");
		assert.equal(window.getControl(4).isDisabled(), true);
		assert.ok(SDL.SDL_IsTextInputActive(), "opening the export window focuses its name field");
		return window;
	};
	const typeExportName = (name) =>
		video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: name } });
	let exportWindow = exportCharacter();
	typeExportName("X");
	assert.equal(exportWindow.getControl(6).queryText(), "X");
	assert.equal(exportWindow.getControl(4).isDisabled(), false);
	key(GEM_KEY.BACKSPACE);
	assert.equal(exportWindow.getControl(4).isDisabled(), true, "clearing the name disables Done");
	typeExportName("Canceled");
	key(GEM_KEY.ESCAPE);
	assert.ok(!hud.manager.modalWindow(), "Escape closes Records export");
	assert.deepEqual(exports.listSync(exportDir), []);
	exportWindow = exportCharacter();
	typeExportName(exportName);
	assert.equal(exportWindow.getControl(6).queryText(), exportName);
	click(exportWindow, 4);
	assert.ok(!hud.manager.modalWindow(), "Done closes Records export");
	assert.deepEqual(exports.listSync(exportDir).sort(), [`${exportName}.bio`, `${exportName}.chr`]);
	const chr = exports.openSync(`${exportPath}.chr`);
	const exported = importCharacter(
		{ name: `${exportName}.chr`, bytes: chr.readSync(0, chr.size) },
		mage.services,
		1,
	);
	assert.equal(exported.getLongName(), mage.getLongName());
	assert.equal(exported.getShortName(), "Mage");
	const bio = exports.openSync(`${exportPath}.bio`);
	assert.equal(new TextDecoder().decode(bio.readSync(0, bio.size)), "Mage's custom biography");
	exportWindow = exportCharacter();
	assert.deepEqual(
		exportWindow.getControl(0).selectOptions.spans.map((span) => span.text()),
		[exportName],
	);
	click(exportWindow, 5);
	assert.ok(!hud.manager.modalWindow(), "Cancel closes Records export");
	hud.closeTop();

	const pdialog = eng.gameData.loadTable("pdialog");
	const dreamColumn = eng.game.expansion === 5 ? "25DREAM_SCRIPT_FILE" : "DREAM_SCRIPT_FILE";
	const dreamOwner = Array.from({ length: pdialog.getRowCount() }, (_, i) =>
		pdialog.getRowName(i),
	).find((name) => {
		const ref = pdialog.queryField(name, dreamColumn);
		return ref && ref !== "*" && ref.toLowerCase() !== "none";
	});
	assert.ok(dreamOwner, "the install defines a party pre-rest script");
	const dreamRef = pdialog.queryField(dreamOwner, dreamColumn).toLowerCase();
	const runtime = eng.scriptRuntime;
	const response = runtime.generateAction('SetGlobal("CHURESTTEST","GLOBAL",1)');
	assert.ok(response);
	// Use a deterministic response for the real PDIALOG reference. The runtime
	// still creates, runs and releases a temporary GameScript for that companion.
	assert.ok(
		runtime.bcsCache.setAt(dreamRef, {
			responseBlocks: [
				{
					condition: { triggers: [] },
					responseSet: { responses: [{ weight: 100, actions: [response] }] },
				},
			],
		}),
	);
	const previousScriptName = mage.getScriptName();
	mage.setScriptName(dreamOwner);
	mage.activate();
	click(hud.menuWin, 4);
	click(hud.menuWin, 11);
	assert.equal(hud.getTopWindow()?.windowId, undefined, "Rest closes the open Record page");
	assert.equal(Boolean(eng.game.eventHandler), false, "the matching script owns the rest");
	mage.processActions(runtime);
	assert.equal(
		eng.game.getGlobal("CHURESTTEST", 0),
		1,
		"Rest runs the companion's pre-rest script",
	);
	assert.equal(
		runtime.bcsCache.refCount(dreamRef),
		1,
		"the temporary script releases its cache ref",
	);
	runtime.bcsCache.decRef(dreamRef, true);
	mage.setScriptName(previousScriptName);
	const refusal = eng.guiScript.restParty(15, 0, 1);
	assert.equal(refusal.Error, true, "the party has no area where it can rest yet");
	const beforeRest = eng.game.gameTime;
	const messages = getScriptingView("MsgSys", 0);
	const refusalText = eng.getString(refusal.ErrorMsg);
	click(hud.menuWin, 11);
	assert.equal(eng.game.eventTimer, 2, "ordinary rest waits for its two-frame timer");
	eng.game.updateScripts();
	eng.game.updateScripts();
	assert.equal(typeof eng.game.eventHandler, "function", "rest has not run yet");
	eng.game.updateScripts();
	assert.equal(eng.game.eventHandler, null);
	assert.equal(eng.game.gameTime, beforeRest, "refused rest does not advance time");
	assert.ok(
		messages.queryText().includes(refusalText),
		"the refusal reaches the stock message pane",
	);

	const companion = eng.createPartyMember({ classId: 2, level: 5, name: "Minsc" });
	companion.setScriptName("MINSC");
	companion.setBase(IE.IE_MC_FLAGS, 0);
	const fighterFlags = fighter.getStat(IE.IE_MC_FLAGS);
	fighter.setBase(IE.IE_MC_FLAGS, fighterFlags | IE.MC_EXPORTABLE);
	eng.game.joinParty(companion);
	click(hud.menuWin, 4);
	click(hud.getTopWindow(), 51);
	const reform = hud.manager.modalWindow();
	assert.equal(reform?.windowId, 24, "Records opens the authored party reform window");
	assert.equal(hud.getTopWindow(), null);
	assert.equal(reform.getControl(0x1000000f).queryText(), "");
	assert.equal(reform.getControl(2).isVisible(), true, "the current third member is shown");
	assert.ok(reform.getControl(2).picture, "the companion slot has game portrait art");
	assert.equal(reform.getControl(3).isVisible(), false, "the empty slot is hidden");
	// PartyReform.py:41–43 hides only the first empty slot; here every one is hidden (REFORMSLOT-1).
	for (const id of [5, 6]) assert.equal(reform.getControl(id).isVisible(), false);
	assert.equal(reform.getControl(15).isDisabled(), true, "the exported hero cannot be removed");
	click(reform, 2);
	assert.equal(reform.getControl(2).borders[0].enabled, true);
	assert.equal(reform.getControl(15).isDisabled(), false);
	click(reform, 15);
	const confirmation = getScriptingView("GUIW10", 25);
	assert.equal(confirmation?.getControl(0x0fffffff).queryText(), eng.getString(17518));
	key(GEM_KEY.ESCAPE);
	assert.ok(hud.manager.modalWindow() === reform, "cancel returns to party reform");
	assert.equal(eng.game.getPartySize(), 3);
	click(reform, 15);
	key(GEM_KEY.RETURN);
	assert.equal(eng.game.getPartySize(), 2, "Remove dismisses the selected party member");
	assert.equal(companion.InParty, 0);
	assert.equal(
		companion.getDialog(),
		eng.gameData.loadTable("pdialog").queryField("MINSC", "POST_DIALOG_FILE"),
	);
	assert.equal(hud.manager.modalWindow()?.windowId, undefined);
	const originalLimit = eng.dictionary.get("MaxPartySize");
	const originalOverflowLimit = eng.game.partySizeLimit;
	eng.dictionary.set("MaxPartySize", 2);
	eng.game.setPartySize(2);
	eng.game.joinParty(companion);
	eng.game.updateScripts();
	const overflow = hud.manager.modalWindow();
	assert.equal(overflow?.windowId, 24, "party overflow opens the same authored window");
	assert.equal(overflow.getControl(0x1000000f).queryText(), "1");
	assert.equal(overflow.getControl(8).isDisabled(), true);
	key(GEM_KEY.ESCAPE);
	assert.ok(hud.manager.modalWindow() === overflow, "Escape cannot bypass overflow");
	click(overflow, 2);
	click(overflow, 15);
	key(GEM_KEY.RETURN);
	assert.equal(eng.game.getPartySize(), 2);
	assert.equal(hud.manager.modalWindow()?.windowId, undefined);
	if (originalLimit === undefined) eng.dictionary.delete("MaxPartySize");
	else eng.dictionary.set("MaxPartySize", originalLimit);
	eng.game.setPartySize(originalOverflowLimit);
	fighter.setBase(IE.IE_MC_FLAGS, fighterFlags);

	const slots = eng.game.slotTable;
	const backpack = slots.slots.findIndex(
		(_, slot) => slots.querySlotType(slot) & SLOT.INVENTORY && !fighter.inventory.getSlotItem(slot),
	);
	assert.ok(backpack >= 0);
	const weaponBase = Inventory.getWeaponSlot();
	const weapon = Array.from({ length: 4 }, (_, i) => weaponBase + i).find(
		(slot) => !fighter.inventory.getSlotItem(slot),
	);
	assert.ok(weapon != null);
	fighter.inventory.addSlotItemRes("AROW01", backpack, 20, 0, 0);
	fighter.inventory.addSlotItemRes("DAGG11", weapon, 0, 0, 0);
	assert.equal(fighter.inventory.getSlotItem(weapon)?.ItemResRef.toUpperCase(), "DAGG11");
	fighter.inventory.getSlotItem(weapon).Flags |= IE_INV_ITEM.IDENTIFIED;
	fighter.PCStats.QuickWeaponSlots[0] = weapon;
	fighter.inventory.setEquippedSlot(weapon - weaponBase, 0);
	eng.game.selectActor(fighter, true, 1);
	eng.game.selectPCSingle(fighter.InParty);
	click(hud.menuWin, 3);
	const inventory = hud.getTopWindow();
	assert.equal(inventory?.windowId, 2, "Inventory opens from the HUD");
	assert.ok(inventory === getScriptingView("GUIINV", 2), "the authored inventory pack is active");
	assert.ok(eng.game.getSelectedPCSingle() === fighter, "Fighter is selected for inventory");
	assert.equal(fighter.inventory.getSlotItem(backpack)?.ItemResRef.toUpperCase(), "AROW01");
	assert.equal(fighter.inventory.getSlotItem(backpack)?.Usages[0], 20);
	const stackId = slots.querySlotID(backpack);
	const stackButton = inventory.getControl(stackId);
	assert.equal(
		slots.querySlot(stackButton.value),
		backpack,
		"the stack control addresses its native slot",
	);
	assert.ok(
		stackButton.supportsAction(ControlAction.ShiftClick),
		"the stack control has a split handler",
	);
	click(inventory, stackId, GEM_MB.ACTION, GEM_MOD.SHIFT);
	const split = hud.manager.modalWindow();
	assert.equal(split?.windowId, 4, "Shift-click opens GUIINV:4");
	const count = split.getControl(6);
	assert.equal(count.queryText(), "10");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "xyz" } });
	assert.equal(count.queryText(), "10", "stack quantity rejects letters");
	key(GEM_KEY.BACKSPACE);
	key(GEM_KEY.BACKSPACE);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "3" } });
	assert.equal(count.queryText(), "3");
	click(split, 3);
	assert.equal(count.queryText(), "4");
	key(GEM_KEY.RETURN);
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(getDraggedItem(eng.gameData)?.item.Usages[0], 4);
	assert.equal(fighter.inventory.getSlotItem(backpack).Usages[0], 16);
	click(inventory, slots.querySlotID(backpack));
	assert.equal(getDraggedItem(eng.gameData), null);
	assert.equal(fighter.inventory.getSlotItem(backpack).Usages[0], 20);

	click(inventory, slots.querySlotID(weapon), GEM_MB.MENU);
	const weaponInfo = hud.manager.modalWindow();
	assert.equal(weaponInfo?.windowId, 5);
	click(weaponInfo, 8);
	const abilities = hud.manager.modalWindow();
	assert.equal(abilities?.windowId, 6);
	click(abilities, 2);
	key(GEM_KEY.RETURN);
	assert.ok(hud.manager.modalWindow() === weaponInfo, "Enter returns to the item details");
	assert.equal(fighter.PCStats.getHeaderForSlot(weapon), 1);
	assert.equal(fighter.inventory.EquippedHeader, 1, "the equipped weapon uses the melee header");
	click(weaponInfo, 8);
	const reopened = hud.manager.modalWindow();
	assert.equal(reopened?.windowId, 6);
	assert.equal(reopened.getControl(2).state, ButtonState.SELECTED);
	click(reopened, 1);
	key(GEM_KEY.ESCAPE);
	assert.ok(hud.manager.modalWindow() === weaponInfo, "Escape returns to the item details");
	assert.equal(
		fighter.PCStats.getHeaderForSlot(weapon),
		1,
		"Escape discards the changed selection",
	);
	assert.equal(fighter.inventory.EquippedHeader, 1);
	click(weaponInfo, 4);
	assert.equal(hud.manager.modalWindow(), null);
	hud.closeTop();

	const storeBar = await hud.openStore("ROGER");
	assert.ok(storeBar);
	const store = hud.getTopWindow();
	// HUD-VIEW-1: a shop opened from the world is not a bag opened from the inventory, so every
	// portrait stays up (PortraitWindow.py:389–391).
	const { getView } = eng.guiHooks.windowServices;
	assert.equal(getView("WIN_STORE"), storeBar, "the host answers with the real window");
	assert.equal(getView("WIN_INV"), null, "and never claims a closed one is open");
	const portraitsShown = () =>
		[...Array(eng.game.getPartySize(false)).keys()].map((i) =>
			hud.partyWin.getControl(i).isVisible(),
		);
	hud.refresh();
	assert.ok(portraitsShown().length > 1);
	assert.deepEqual(new Set(portraitsShown()), new Set([true]), "the party can take turns shopping");
	// STORE-FIT-1: page and bar share the 768 px screen the EE packs author them for.
	assert.equal(storeBar.frame.y, store.frame.y + store.frame.h);
	assert.ok(storeBar.frame.y + storeBar.frame.h <= 768, "the Done button is on the screen");
	// STORE-BAR-1: the backpack button's extra pixel must not raise the window's scrollbar.
	assert.equal(store.vscroll.isVisible(), false, "no scrollbar beside the page");
	const stock = eng.gameData.getStore("ROGER").items[0];
	click(store, 5, GEM_MB.MENU);
	const itemInfo = hud.manager.modalWindow();
	assert.ok(itemInfo);
	assert.equal(itemInfo, getScriptingView("GUISTORE", 12));
	const item = eng.gameData.getItem(stock.ItemResRef);
	assert.equal(
		itemInfo.getControl(0x10000000).queryText(),
		eng.getString(item.getItemName(Boolean(stock.Flags & 1))),
	);
	assert.ok(itemInfo.getControl(5).queryText().length > 0);
	click(itemInfo, 4);
	assert.equal(hud.manager.modalWindow(), null);
	hud.closeTop();
	assert.equal(getScriptingView("WIN_STORE", 0), null);

	// STORE-BAG-OPEN-1: a bag opened from the inventory shows its own page, takes an item in and
	// out for no gold, and Done goes back to the inventory (GUISTORE.py:134–137).
	click(hud.menuWin, 3);
	const pack = getView("WIN_INV");
	assert.ok(pack, "the inventory is up");
	const free = eng.slotLayout().backpack.find((slot) => !fighter.inventory.getSlotItem(slot));
	fighter.inventory.addSlotItemRes("MISC17", free, 1, 0, 0);
	fighter.inventory.getSlotItem(free).Flags |= 1; // identified: the name on the row
	eng.game.selectActor(fighter, true, 1);
	eng.game.selectPCSingle(fighter.InParty);
	const gold = eng.game.partyGold;
	assert.ok(await hud.openStore("BAG02"));
	const bagPage = getView("WINSHOP");
	assert.ok(bagPage && hud.getTopWindow() === bagPage, "the bag's page replaces the inventory");
	assert.equal(
		bagPage.getControl(3).queryText(),
		eng.getString(51883).toUpperCase(),
		"it offers To Container",
	);
	const gemName = eng.getString(eng.gameData.getItem("MISC17").getItemName(true));
	const rowOf = (base) =>
		[0, 1, 2, 3, 4, 5]
			.map((i) => base + i)
			.find((id) => bagPage.getControl(id).tooltip === gemName);
	click(bagPage, rowOf(13));
	click(bagPage, 3);
	assert.equal(fighter.inventory.getSlotItem(free), null, "the gem left the backpack");
	assert.equal(rowOf(5), 5, "and lies in the bag");
	click(bagPage, 5);
	click(bagPage, 2);
	assert.equal(rowOf(5), undefined, "the bag is empty again");
	assert.equal(eng.game.partyGold, gold, "no gold changes hands");
	hud.closeTop();
	assert.equal(getView("WIN_STORE"), null, "Done closes the bag");
	assert.ok(getView("WIN_INV"), "and the inventory is back");
	hud.closeTop();

	// The Temple of Helm raises a dead companion, by portrait (HUD-VIEW-1: a dead member's
	// portrait is up only beside WINHEAL, PortraitWindow.py:392–394) and through the real
	// GemRB.ApplySpell → Interface::ApplySpell → opcode 0x20 path (APPLY-6).
	const slain = eng.game.getPC(1, false);
	// The state a death leaves (Actor::Die + CheckOnDeath, Actor.cpp:5788), without the loot drop.
	// Raise Dead's own effects test GENERAL (splprot.2da rows 103/113).
	slain.InternalFlags |= IF.REALLYDIED;
	slain.setBase(IE.IE_STATE_ID, STATE_DEAD);
	slain.setBase(IE.IE_GENERAL, IE.GEN_DEAD);
	const isDead = () => (slain.getStat(IE.IE_STATE_ID) & STATE_DEAD) !== 0;
	assert.ok(isDead());
	hud.refresh();
	assert.equal(hud.partyWin.getControl(1).isVisible(), true, "in the field the dead stay listed");
	eng.game.partyGold = 2000;
	await hud.openStore("TEMHELM");
	const heal = hud.getTopWindow();
	assert.equal(getView("WINHEAL"), heal);
	hud.refresh();
	assert.equal(hud.partyWin.getControl(1).isVisible(), true, "the dead can be picked for healing");
	click(hud.partyWin, 1);
	// EF_SELECTION → GUICommonWindows.SelectionChanged runs the open page's handler.
	getSelectionChangeHandler()();
	const cures = eng.gameData.getStore("TEMHELM").cures.map((c) => c.CureResRef.toUpperCase());
	click(heal, 8 + cures.indexOf("SPPR504"));
	click(heal, 5);
	assert.ok(eng.game.partyGold < 2000, "the temple is paid");
	assert.equal(isDead(), false, "and the companion lives");
	hud.closeTop();

	eng.game.locals.set("CHAPTER", 2);
	eng.guiScript.setJournalEntry("Chapter one user note", 0, 1);
	eng.guiScript.setJournalEntry("Chapter two user note", 0, 2);
	click(hud.menuWin, 2);
	const journal = getScriptingView("GUIJRNL", 2);
	assert.ok(journal);
	assert.equal(
		journal.getControl(0x1000000a).isVisible(),
		false,
		"sort caption does not overprint the chapter",
	);
	click(journal, 9);
	// r2210 (R20-TEST-05): the User page is TEXT — GUIJRNL.py:233–236 prints each note under
	// its date — not a TextArea option list, which is what the port used to install here.
	const notes = (page) => page.getControl(1).text;
	// Game::AddJournalEntry stamps every entry's chapter from the CHAPTER global
	// (Game.cpp:1042–1045,1057–1060) and GemRB.GetJournalSize pages by that field
	// (GUIScript.cpp:5013–5017), so the note written while chapter two was current shows on
	// chapter two even though the SetJournalEntry call named chapter one (that argument only
	// becomes the entry's Group, GUIScript.cpp:5123).
	assert.match(notes(journal), /Chapter one user note/);
	assert.match(notes(journal), /Chapter two user note/);
	key(GEM_KEY.LEFT);
	assert.equal(
		journal.getControl(1).text.trim(),
		"",
		"chapter one holds no entries: both notes carry the campaign chapter",
	);
	click(journal, 4);
	assert.match(notes(journal), /Chapter two user note/);
	click(journal, 10);
	const editor = hud.manager.modalWindow();
	assert.equal(editor, getScriptingView("GUIJRNL", 9));
	const entry = editor.getControl(0);
	assert.ok(entry.textContainer.textCursorSprite(), "the HUD supplies the configured caret");
	assert.ok(SDL.SDL_IsTextInputActive(), "opening the editable area starts text input");
	const scrollbar = entry.scrollview.vscroll;
	assert.ok(scrollbar, "the replacement text area uses the default scrollbar");
	entry.setText("Journal line\n".repeat(75));
	assert.ok(scrollbar.isVisible(), "long entries show the scrollbar");
	clickPoint(
		scrollbar.convertPointToScreen(new Point(scrollbar.frame.w / 2, scrollbar.frame.h - 2)),
	);
	assert.ok(entry.scrollview.scrollOffset().y < 0, "the down arrow scrolls the entry");
	entry.setText("");
	click(editor, 0);
	assert.ok(SDL.SDL_IsTextInputActive(), "clicking blank journal space keeps text input active");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Temporary journal entry" } });
	assert.equal(entry.queryText(), "Temporary journal entry");
	key(GEM_KEY.LEFT);
	assert.match(notes(journal), /Chapter two user note/);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "!" } });
	assert.equal(entry.queryText(), "Temporary journal entr!y", "Left moves the draft caret");
	const journalCount = eng.game.getJournalCount();
	click(editor, 1);
	assert.equal(hud.manager.modalWindow(), null, "Done closes the editor");
	assert.equal(eng.game.getJournalCount(), journalCount + 1, "Done stores one journal entry");
	const savedEntry = eng.game.getJournalEntry(journalCount);
	assert.equal(savedEntry.chapter, 2);
	assert.equal(eng.getString(savedEntry.strRef), "Temporary journal entr!y");
	assert.match(notes(journal), /Temporary journal entr!y/);
	click(journal, 10);
	const draft = hud.manager.modalWindow();
	const draftText = draft.getControl(0);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Draft to discard" } });
	assert.equal(draftText.queryText(), "Draft to discard");
	click(draft, 4);
	const discard = hud.manager.modalWindow();
	assert.equal(discard?.windowId, 8, "Delete opens the authored confirmation");
	assert.equal(discard.getControl(3).queryText(), eng.getString(57669));
	click(discard, 1);
	assert.equal(hud.manager.modalWindow(), draft, "Cancel returns to the draft");
	assert.equal(draftText.queryText(), "Draft to discard");
	assert.ok(SDL.SDL_IsTextInputActive(), "Cancel restores text input in the editor");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " after revision" } });
	assert.equal(draftText.queryText(), "Draft to discard after revision");
	click(draft, 4);
	click(hud.manager.modalWindow(), 0);
	assert.equal(hud.manager.modalWindow(), null, "confirm discards the draft and closes the editor");
	assert.equal(SDL.SDL_IsTextInputActive(), 0, "discard ends text input");
	assert.equal(eng.game.getJournalCount(), journalCount + 1);
	assert.equal(eng.getString(savedEntry.strRef), "Temporary journal entr!y");
	key(GEM_KEY.LEFT);
	click(journal, 10);
	const earlierEditor = hud.manager.modalWindow();
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Filed in chapter one" } });
	click(earlierEditor, 1);
	const earlierNote = eng.game.getJournalEntry(journalCount + 1);
	assert.equal(
		earlierNote.chapter,
		2,
		"the entry's chapter is the CHAPTER global; the viewed chapter is only its group",
	);
	assert.equal(earlierNote.group, 1, "SetJournalEntry passes the viewed chapter as the group");
	assert.equal(eng.game.locals.get("CHAPTER"), 2, "browsing keeps the campaign chapter");
	click(journal, 4); // the note was filed under the campaign chapter, so page one is empty
	assert.match(notes(journal), /Filed in chapter one/);
	hud.closeTop();
	click(hud.menuWin, 2);
	const reopenedJournal = getScriptingView("GUIJRNL", 2);
	assert.equal(reopenedJournal.getControl(9).state, ButtonState.SELECTED);
	assert.match(notes(reopenedJournal), /Temporary journal entr!y/);
	// r2210 (R20-TEST-05): the User page renders upstream's text — date title + note body
	// (`GUIJRNL.py:229–244`) — instead of the port's TextArea option list. The list was also
	// the only way to re-open a saved note for editing; upstream cannot edit a saved note at
	// all ("too annoying to implement", :218–220), and the engine-side capability stays
	// available as `addUserEntry(svc, entry)` / `updateJournalNote` (pinned in
	// `packages/engine/test/gui-journal.test.js`).
	assert.equal(
		reopenedJournal.getControl(1).selectOptions,
		null,
		"no option list is installed on the user page",
	);
	// The authored date string (strref 15980) titles each note, then the note text follows.
	assert.match(
		reopenedJournal.getControl(1).text,
		/Day \d+, Hour \d+ \(\d+ \w+, \d+\)\nChapter two user note/u,
		"the note prints under its date",
	);
	hud.closeTop();
	hud.closeTop();

	await eng.cache.prefetchArea("AR0601");
	eng.game.getMap("AR0601"); // preload so the loading screen does not intercept the map click
	const area = eng.game.getMap("AR0601", true);
	assert.ok(area?.SmallMap?.Frame.w, "the current area owns its original small map");
	area.fillExplored(true);
	fighter.Pos = new Point(400, 300);
	area.addActor(fighter, true);
	const arrows = fighter.inventory.removeItem(backpack);
	assert.ok(arrows, "the earlier inventory check left an arrow stack");
	area.addItemToLocation(fighter.Pos, arrows);
	click(hud.actWin, 63);
	fighter.processActions();
	eng.updateGameLoop();
	const loot = getScriptingView("GUIW10", 8);
	assert.ok(loot, "the stock quick-loot button opens the original container window");
	assert.equal(hud.actWin.isVisible(), false);
	assert.equal(hud.msgWin.isVisible(), false);
	const groundArrows = loot.getControl(0);
	assert.equal(groundArrows.queryText(), "20");
	assert.ok(groundArrows.picture);
	const arrowName = eng.getString(eng.gameData.getItem("AROW01").getItemName(true));
	assert.equal(groundArrows.tooltip, arrowName);
	hud.manager.drawWindows(video);
	click(loot, 0);
	assert.equal(fighter.inventory.getSlotItem(backpack)?.Usages[0], 20);
	assert.equal(groundArrows.queryText(), "");
	const backpackArrows = [10, 11, 12, 13].find((id) => loot.getControl(id)?.tooltip === arrowName);
	assert.ok(backpackArrows, "the stack appears among the occupied backpack slots");
	assert.equal(loot.getControl(backpackArrows).queryText(), "20");
	click(loot, backpackArrows);
	assert.equal(fighter.inventory.getSlotItem(backpack), null);
	assert.equal(groundArrows.queryText(), "20");
	click(loot, 0);
	assert.equal(fighter.inventory.getSlotItem(backpack)?.Usages[0], 20);
	click(loot, 51);
	eng.updateGameLoop();
	assert.ok(!getScriptingView("GUIW10", 8), "Done closes the loot window");
	assert.equal(hud.actWin.isVisible(), true);
	assert.equal(hud.msgWin.isVisible(), true);
	click(hud.actWin, 63);
	fighter.processActions();
	eng.updateGameLoop();
	assert.ok(getScriptingView("GUIW10", 8), "Quick Loot can open again");
	key(GEM_KEY.ESCAPE);
	eng.updateGameLoop();
	assert.ok(!getScriptingView("GUIW10", 8), "Escape closes the loot window");
	assert.equal(hud.actWin.isVisible(), true);

	mage.setPos(new Point(416, 300));
	area.addActor(mage, true);
	eng.game.selectActor(mage, true, 1);
	eng.game.selectPCSingle(mage.InParty);
	function castForSpellEditor(ref, name, level) {
		const source = eng.gameData.getSpell(ref);
		assert.equal(eng.getString(source.SpellName), name);
		mage.directlyCastSpell(mage, ref, level, false, false);
		for (let tick = 0; tick < 8 && !hud.manager.modalWindow(); tick++) {
			now += 100;
			eng.updateGameLoop();
		}
		const editor = hud.manager.modalWindow();
		assert.ok(editor && editor === getScriptingView("GUIMG", 6), "the spell opens GUIMG:6");
		return editor;
	}
	const sequencer = castForSpellEditor("SPWI420", "Minor Sequencer", 7);
	assert.equal(sequencer.getControl(4).isVisible(), false, "sequencers hide the condition list");
	assert.equal(sequencer.getControl(27).state, ButtonState.DISABLED);
	const availableSpell = sequencer.getControl(11);
	assert.equal(availableSpell.queryText(), "1");
	assert.ok(availableSpell.picture, "the memorized spell has an icon");
	click(sequencer, 11);
	assert.ok(sequencer.getControl(22).picture, "the spell appears in the first picked slot");
	assert.equal(
		sequencer.getControl(25).queryText(),
		eng.getString(eng.gameData.getSpell("SPWI112").SpellDesc),
	);
	assert.equal(sequencer.getControl(27).state, ButtonState.UNPRESSED);
	click(sequencer, 22);
	assert.equal(sequencer.getControl(22).picture, null);
	assert.equal(sequencer.getControl(27).state, ButtonState.DISABLED);
	key(GEM_KEY.ESCAPE);
	assert.ok(!hud.manager.modalWindow(), "Escape closes the sequencer");
	assert.ok(mage.spellbook.haveSpell("SPWI112"), "cancel preserves the memorized spell");
	const retrySequencer = castForSpellEditor("SPWI420", "Minor Sequencer", 7);
	click(retrySequencer, 11);
	click(retrySequencer, 27);
	assert.ok(!hud.manager.modalWindow(), "confirmation closes the sequencer");
	const stored = getEffects(eng.guiScript, mage.getGlobalID(), "Sequencer:Store");
	assert.equal(stored.length, 1);
	assert.equal(stored[0].Resource1.toUpperCase(), "SPWI112");
	assert.ok(mage.spellbook.haveSpell("SPWI420d"), "confirmation memorizes the release ability");
	assert.equal(mage.spellbook.haveSpell("SPWI112"), false, "storage consumes the memorized copy");

	const contingency = castForSpellEditor("SPWI617", "Contingency", 12);
	assert.equal(contingency.getControl(4).isVisible(), true);
	assert.equal(contingency.getControl(6).isVisible(), true);
	hud.manager.drawWindows(video);
	const condition = contingency.getControl(4).selectOptions.spans[1];
	clickPoint(condition.convertPointToScreen(new Point(5, Math.floor(condition.frame.h / 2))));
	assert.equal(eng.guiScript.getVar("ContCond"), 1);
	click(contingency, 11);
	click(contingency, 27);
	assert.ok(!hud.manager.modalWindow(), "confirmation closes the contingency editor");
	const contingencies = getEffects(eng.guiScript, mage.getGlobalID(), "CastSpellOnCondition");
	assert.equal(contingencies.length, 1);
	assert.equal(contingencies[0].Param2, 1);
	assert.equal(contingencies[0].Resource1.toUpperCase(), "SPWI114");
	assert.equal(mage.spellbook.haveSpell("SPWI114"), false);
	assert.ok(mage.fxqueue.hasEffectWithSource("CastSpellOnCondition", "SPWI617"));

	click(hud.menuWin, 5);
	const spellbook = hud.getTopWindow();
	assert.ok(spellbook && spellbook === getScriptingView("GUIMG", 2));
	assert.equal(spellbook.getControl(59).isVisible(), true, "stored effects expose Contingencies");
	click(spellbook, 59);
	const spellEffects = getScriptingView("GUIMG", 7);
	assert.ok(spellEffects, "the spellbook opens the stock effects list");
	assert.equal(spellEffects.getControl(0x10000000 + 32).queryText(), "2");
	assert.equal(spellEffects.getControl(0x10000000 + 38).queryText(), eng.getString(25951));
	assert.ok(spellEffects.getControl(25).picture, "the contingency row has the stored spell icon");
	assert.ok(spellEffects.getControl(26).picture, "the sequencer row has the stored spell icon");
	click(spellEffects, 44);
	assert.ok(
		!mage.fxqueue.hasEffectWithSource("Sequencer:Store", "SPWI420"),
		"disarm the selected sequence",
	);
	assert.ok(
		mage.fxqueue.hasEffectWithSource("CastSpellOnCondition", "SPWI617"),
		"the other row is still armed",
	);
	assert.equal(spellEffects.getControl(26).picture, null);
	assert.equal(spellEffects.getControl(44).isDisabled(), true);
	assert.equal(mage.spellbook.haveSpell("SPWI420d"), false, "no stale release ability");
	click(spellEffects, 43);
	assert.ok(
		!mage.fxqueue.hasEffectWithSource("CastSpellOnCondition", "SPWI617"),
		"the hand button dispels the contingency",
	);
	click(spellEffects, 2);
	assert.ok(!getScriptingView("GUIMG", 7), "Done closes the effects list");
	hud.closeTop();
	click(hud.menuWin, 1);
	const areaWindow = getScriptingView("GUIMAP", 2);
	assert.ok(areaWindow);
	const areaMap = areaWindow.getControl(2);
	assert.equal(areaMap.MapMOS, area.SmallMap);
	hud.manager.drawWindows(video);
	const mapPosition = new Point(Math.floor(areaMap.frame.w / 2), Math.floor(areaMap.frame.h / 2));
	const screenPosition = areaMap.convertPointToScreen(mapPosition);
	const gamePosition = areaMap.convertPointToGame(mapPosition);
	assert.ok(Number.isFinite(gamePosition.x) && Number.isFinite(gamePosition.y));
	const originalNoteCount = area.getMapNoteCount();
	clickPoint(screenPosition, GEM_MB.MENU);
	const noteEditor = hud.manager.modalWindow();
	assert.equal(noteEditor?.windowId, 5, "right-click opens the authored map note editor");
	click(noteEditor, 7);
	const noteField = noteEditor.getControl(1);
	click(noteEditor, 1);
	assert.ok(SDL.SDL_IsTextInputActive(), "clicking the map note field keeps text input active");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Meet here" } });
	assert.equal(noteField.queryText(), "Meet here");
	click(noteEditor, 0);
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(area.getMapNoteCount(), originalNoteCount + 1);
	const note = area.getMapNote(originalNoteCount);
	assert.deepEqual(note.Pos, gamePosition);
	assert.equal(note.text, "Meet here");
	assert.equal(note.color, 3);
	clickPoint(screenPosition, GEM_MB.MENU);
	const editExisting = hud.manager.modalWindow();
	assert.equal(editExisting?.getControl(1)?.queryText(), "Meet here");
	click(editExisting, 9);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " soon" } });
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
	assert.equal(hud.manager.modalWindow(), null, "Enter saves the edited note");
	assert.equal(area.getMapNoteCount(), originalNoteCount + 1);
	assert.equal(area.getMapNote(originalNoteCount).text, "Meet here soon");
	assert.equal(area.getMapNote(originalNoteCount).color, 5);
	clickPoint(screenPosition, GEM_MB.MENU);
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: " cancelled" } });
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
	hud.events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, false));
	assert.equal(hud.manager.modalWindow(), null);
	assert.equal(area.getMapNote(originalNoteCount).text, "Meet here soon");
	clickPoint(screenPosition, GEM_MB.MENU);
	const removeEditor = hud.manager.modalWindow();
	assert.equal(removeEditor?.getControl(1)?.queryText(), "Meet here soon");
	click(removeEditor, 3);
	assert.equal(area.getMapNoteCount(), originalNoteCount);
	click(areaWindow, 1);
	const worldWindow = getScriptingView("GUIWMAP", 0);
	assert.ok(worldWindow);
	const worldMap = worldWindow.getControl(4).worldMap();
	assert.ok(worldMap.getMapMOS()?.Frame.w, "the active WMP owns the original world-map sprite");
	assert.ok(worldMap.bam, "the active WMP owns its location icons");
	const worldControl = worldWindow.getControl(4);
	const oldX = worldControl.Pos.x;
	click(worldWindow, 12);
	assert.ok(worldControl.Pos.x > oldX, "the authored east arrow moves the map");
	hud.closeTop();

	const openSaveAndQuit = () => {
		click(hud.menuWin, 7);
		click(getScriptingView("GUIOPT", 2), 10);
		const quit = hud.manager.modalWindow();
		assert.equal(quit?.windowId, 5);
		click(quit, 0);
		return getScriptingView("GUISAVE", 0);
	};
	// The driver screenshot and scaling are tested independently. Keep this
	// screen-input test from rendering the whole real level for every draft.
	hud.manager.getScreenshotPreview = (driver) => {
		assert.equal(driver, video);
		captures++;
		return previewSprite;
	};
	click(openSaveAndQuit(), 34);
	// CloseSaveWindow honours QuitAfterSave on **every** close and never clears it
	// (GUISAVE.py:308–318; the Cancel button is bound to the same function, :55). Only
	// OpenSaveMsgWindow clears it, for a plain save (GUIOPT.py:446–447).
	assert.equal(eng.guiScript.getVar("QuitAfterSave"), 1, "the arm survives the close");
	assert.equal(exitTarget(), "Start", "cancelling Save and Quit returns to Start too");
	key(GEM_KEY.ESCAPE);
	clearExit();
	const confirmSaveAndQuit = (name) => {
		click(openSaveAndQuit(), 26);
		const confirm = hud.manager.modalWindow();
		video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: name } });
		click(confirm, 7);
	};
	confirmSaveAndQuit("Before exiting");
	// ConfirmedSaveGame closes the page *before* it writes (GUISAVE.py:185–195), so the
	// deferred quit — `QuitGame` only sets QF_QUITGAME (GUIScript.cpp:377–381) — is
	// already armed when the writer runs.
	assert.equal(exitTarget(), "Start", "the quit is armed before the write");
	saveOutcome.resolve(false);
	await saveOutcome.promise;
	assert.equal(exitTarget(), "Start", "an armed quit is not undone by a failed write");
	saveOutcome = Promise.withResolvers();
	clearExit();
	confirmSaveAndQuit("After retry");
	assert.deepEqual(savedNames, ["Before exiting", "After retry"]);
	assert.equal(captures, 3, "the Options path captures a preview when the list opens");
	assert.equal(exitTarget(), "Start", "successful Save and Quit returns to the start screen");
	saveOutcome.resolve(true);
	await saveOutcome.promise;

	click(hud.menuWin, 7);
	const quitOptions = getScriptingView("GUIOPT", 2);
	clearExit();
	click(quitOptions, 10);
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.manager.modalWindow(), null);
	assert.notEqual(exitTarget(), "Start", "Escape cancels the Quit confirmation");
	clearExit();
	click(quitOptions, 10);
	key(GEM_KEY.RETURN);
	assert.equal(exitTarget(), "Start", "Enter confirms Quit without writing a save");
	assert.equal(savedNames.length, 2);

	const loadSlots = ["Older save", "Selected save"].map((name) => ({
		getName: () => name,
		getGameDate: () => "1 day",
		getPreview: () => null,
		getPortrait: () => null,
	}));
	// GemRB.GetSaveGames reads the game's SaveGameIterator (Game::GetSaveGameIterator,
	// GUIScript.cpp binding), so the fixture feeds the iterator itself — the load window the
	// engine opens (GUILOAD.OnLoad) fills its rows from that same list.
	getSaveGameIterator().getSaveGames = () => loadSlots;
	const still = () => eng.guiScriptSvc().gamePause(3, 1);
	assert.equal(still(), 0);
	const loadList = hud.openLoadWindow();
	hud.holdWorld();
	assert.equal(still(), 1, "the list of the bar holds the game still by itself (LOADFREEZE-1)");
	click(loadList, 27);
	const loadPrompt = hud.manager.modalWindow();
	assert.equal(loadPrompt?.windowId, 4);
	assert.equal(hud.openLoadWindow(), loadList, "the toolbar reuses the active Load list");
	assert.equal(hud.manager.modalWindow(), loadPrompt);
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.manager.modalWindow(), null);
	assert.deepEqual(loadRequests, []);
	assert.equal(hud.getTopPage(), "load");
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.getTopPage(), null, "Cancel closes the list");
	hud.holdWorld();
	assert.equal(still(), 0, "and the game goes on");
	click(hud.menuWin, 7);
	const options = getScriptingView("GUIOPT", 2);
	click(options, 5);
	// GUIOPT.py:453–455 sets the next script; QF_CHANGESCRIPT is drained by Interface::HandleFlags
	// on the next Main frame (Interface.cpp:889–893), so the frame is what runs GUILOAD.OnLoad.
	eng.updateGameLoop();
	const fromOptions = getScriptingView("GUILOAD", 0);
	assert.ok(fromOptions, "the Options button opens the original Load list");
	assert.equal(hud.getTopPage(), "load");
	// Escape closes the authored list (its Cancel carries MakeEscape, GUILOAD.py:25–27).
	key(GEM_KEY.ESCAPE);
	assert.equal(getScriptingView("GUILOAD", 0), null, "Escape closes the authored load list");
	// Its LoadGame goes to a host that starts every game with a new engine (ONEENGINE-1).
	const taken = [];
	eng.guiHooks.loadGame = (slot) => taken.push(slot);
	eng.guiScriptSvc().loadGame(loadSlots[0]);
	assert.deepEqual(taken, [loadSlots[0]]);
	assert.equal(getQuitFlag() & QuitFlags.LOADGAME, 0, "and is not loaded into this engine as well");
	eng.guiHooks.loadGame = null;
	// The retry half drives the host's own load boundary (it replaces the session at
	// navigation), which keeps the old campaign alive under the prompt.
	const retryList = hud.openLoadWindow();
	assert.ok(retryList, "the host load boundary opens its own list");
	click(retryList, 27);
	const retryPrompt = hud.manager.modalWindow();
	retryPrompt.setFocused(retryPrompt.getControl(1));
	key(GEM_KEY.RETURN);
	// GUILOAD.py:112–114 — the confirmation's Load is AbandonGame: GemRB.QuitGame, then
	// GemRB.SetTimer(LoadGamePress, 0, 0). The host's load request is the timer's callback
	// (SVL-1, r2104), so one timer sweep — not a game tick — reaches the navigation.
	assert.deepEqual(loadRequests, [], "the quit runs before the load");
	updateTimers(Date.now() + 1);
	assert.deepEqual(
		loadRequests,
		[loadSlots[1]],
		"Enter loads the selected slot without ticking the game",
	);
	key(GEM_KEY.RETURN);
	assert.deepEqual(loadRequests, [loadSlots[1]], "a pending load only requests one navigation");
	navigation.resolve(false);
	await navigation.promise;
	// the refusal travels LoadGamePress → loadSelectedSlot → the prompt's restore, one
	// microtask past the navigation promise
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(hud.manager.modalWindow(), retryPrompt, "a refused load returns to confirmation");
	assert.equal(retryPrompt.getControl(0).isDisabled(), false);
	// AbandonGame destroyed the running session before the load was requested: upstream's
	// `GemRB.QuitGame()` → `QuitFlag = QF_QUITGAME` → `Interface::QuitGame` → `game.reset()`
	// (GUILOAD.py:112–114, Interface.cpp:2491), so there is no area to come back to — the refused
	// load leaves the prompt over a reset session, which is the closest a JS engine can be to
	// upstream's `game == nullptr` (GO-27-1, r2117).
	assert.equal(eng.game.getCurrentArea(), null, "the abandoned session holds no area");
	navigation = Promise.withResolvers();
	click(retryPrompt, 0);
	updateTimers(Date.now() + 1);
	assert.deepEqual(loadRequests, [loadSlots[1], loadSlots[1]]);
	navigation.resolve(true);
	await navigation.promise;
	// The navigation is the host's stub, not a real load: upstream's `LoadGame` rebuilds the game
	// (`game = std::move(newGame)`, Interface.cpp:2608), so put the same cast back for the second
	// half of this test instead of leaving the abandoned session empty (GO-27-1, r2117).
	for (const pc of [fighter, mage]) eng.game.joinParty(pc);
	eng.game.selectActor(fighter, true, 1);
	// the *same* AreaMap, not a re-loaded copy: the second half below pokes its script array
	eng.game.addMap(area);
	eng.game.getMap("AR0601", true);

	retryPrompt.close();
	key(GEM_KEY.ESCAPE);
	assert.equal(hud.getTopPage(), null, "canceling Load releases the suspended game loop");
	hud.closeTop();
	eng.setPause(false, { quiet: true, forced: true });
	eng.game.setProtagonistMode(ProtagonistMode.Yes);
	area.Scripts.fill(null);
	fighter.setBase(IE.IE_STATE_ID, fighter.getStat(IE.IE_STATE_ID) | IE.STATE_DEAD);
	for (let tick = 0; tick < 12; tick++) eng.game.updateScripts();
	const gameOver = hud.manager.modalWindow();
	assert.equal(gameOver?.windowId, 17, "the party death opens the original game-over window");
	assert.equal(gameOver.getControl(0x0fffffff).queryText(), eng.getString(16498));
	assert.equal(eng.isPaused(), true);

	click(gameOver, 1);
	// GUIWORLD.py:149–152 — the death window's Load button quits the dead session and hands
	// the next script over. One Main frame drains QF_QUITGAME (close-all + QuitGame,
	// Interface.cpp:824–838) and then QF_CHANGESCRIPT (:889–893), which runs GUILOAD.OnLoad:
	// the authored list opens over the closed stack, exactly as upstream leaves it.
	eng.updateGameLoop();
	const recovery = getScriptingView("GUILOAD", 0);
	assert.ok(recovery, "Load opens the authored list after quitting the dead session");
	assert.equal(hud.getTopPage(), "load");
	key(GEM_KEY.ESCAPE);
	assert.equal(getScriptingView("GUILOAD", 0), null, "Escape closes the authored list");
	clearExit();
});
