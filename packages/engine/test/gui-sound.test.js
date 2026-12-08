// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getResourceDirectory } from "../src/core/Interface.js";
import { Region } from "../src/core/Region.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "../src/core/System/VFS.js";
import { openSoundWindow } from "../src/GUIScripts/GUIRECCommon.js";
import { IE } from "../src/includes/ie_stats.js";
import { SClassID } from "../src/includes/SClassID.js";
import { textAreaListResources } from "../src/plugins/GUIScript/GUIScript.js";

const SOUND_FILES = ["female4A.wav", "male005A.wav", "male01A.wav"];

test("the sound page lists sets, preselects the current one, and applies on Done (GUIRECCommon.py:120–162)", () => {
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: (path) => (path === "sounds" ? [...SOUND_FILES] : []),
		isDirectorySync: (path) => path === "sounds",
		existsSync: (path) => path.startsWith("sounds/"),
	});
	try {
		const manager = new WindowManager();
		const win = manager.createWindow(20, new Region(0, 0, 300, 240));
		const font = new Font(null, 10, 8);
		const voiceList = new TextArea(font, new Region(10, 10, 200, 120));
		voiceList.controlId = 5;
		win.addSubview(voiceList);
		for (const id of [7, 8, 10, 11]) {
			const b = new Button(new Region(10, id * 20, 80, 18));
			b.controlId = id;
			win.addSubview(b);
		}
		const pc = {
			InParty: 1,
			soundSet: "MALE005",
			getStat: (stat) => (stat === IE.IE_SEX ? 1 : 0),
			getSoundFolder: () => pc.soundSet,
			setSoundFolder: (s) => {
				pc.soundSet = s;
			},
		};
		let played = null;
		const svc = {
			GameGetSelectedPCSingle: () => pc,
			getString: (ref) => `[${ref}]`,
			loadWindow: () => win,
			gs: {
				getResourceDirectory: (type, profile) =>
					getResourceDirectory(
						{
							config: { GamePath: "", GameSoundsPath: "sounds" },
							gameData: null,
							hasFeature: () => false,
						},
						type,
						profile,
					),
			},
			hasResource: (ref) => ref === "male005a" || ref === "female4a",
			playSound: (res, channel) => {
				played = [res, channel];
			},
			gameType: "bg2ee",
			isIWD1: false,
			isIWD2: false,
		};
		openSoundWindow(svc);

		// CHR_SOUNDS drops the extension and the trailing "A" (:4582–4608), sorted;
		// BG2/EE prepends "default" (GUICommon.py:792–799)
		const options = voiceList.values;
		assert.deepEqual(options, [0, 1, 2, 3]);
		assert.equal(voiceList.queryText(), "male005", "the current voice set is preselected");

		win.getControl(10).performAction(ControlAction.Click);
		assert.equal(pc.soundSet, "male005");

		// play probes the letter sequence from the current set
		win.getControl(7).performAction(ControlAction.Click);
		assert.deepEqual(played, ["male005a", "CHARACT0"]);
		played = null;
		win.getControl(7).performAction(ControlAction.Click);
		assert.deepEqual(played, ["male005a", "CHARACT0"], "a sparse set wraps to its existing sample");
		played = null;
		svc.hasResource = () => false;
		win.getControl(7).performAction(ControlAction.Click);
		assert.equal(played, null, "an empty set sends no invalid preview to the audio driver");

		// cancel restores the previous set
		pc.soundSet = "female4";
		win.getControl(11).performAction(ControlAction.Click);
		assert.equal(pc.soundSet, "MALE005");
	} finally {
		setPlatformFilesystem(previous);
	}
});

test("TextArea_ListResources honours the CHR_SOUNDS wav filter and empty directories (GUIScript.cpp:4619–4694)", () => {
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: (path) => (path === "sounds" ? ["male01.wav", "notes.txt", ".hiddenA.wav"] : []),
		isDirectorySync: (path) => path === "sounds",
		existsSync: (path) => path.startsWith("sounds/"),
	});
	try {
		const manager = new WindowManager();
		const win = manager.createWindow(20, new Region(0, 0, 300, 240));
		const voiceList = new TextArea(new Font(null, 10, 8), new Region(10, 10, 200, 120));
		voiceList.controlId = 5;
		win.addSubview(voiceList);
		const svc = {
			gs: {
				getResourceDirectory: (type, profile) =>
					getResourceDirectory(
						{
							config: { GamePath: "", GameSoundsPath: "sounds" },
							gameData: null,
							hasFeature: () => false,
						},
						type,
						profile,
					),
			},
			hasResource: () => true,
		};
		// EndsWithFilter("A") keeps only soundset files; male01.wav lacks the A suffix
		const voices = textAreaListResources(svc.gs, voiceList, 1);
		assert.deepEqual(voices, []);
		assert.equal(SClassID.IE_WAV_CLASS_ID, 4);
	} finally {
		setPlatformFilesystem(previous);
	}
});
