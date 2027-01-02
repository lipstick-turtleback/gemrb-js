// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getResourceDirectory } from "../src/core/Interface.js";
import { openSoundWindow } from "../src/GUIScripts/GUIRECCommon.js";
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

		// PlaySoundPressed (GUIRECCommon.py:193–201): the while finds the first present sample
		// ("a"), its else arm advances once more, and PlaySound gets the *next* index — upstream's
		// own order (CHU-17), even when that sample ("b") is missing from a sparse set.
		win.getControl(7).performAction(ControlAction.Click);
		assert.deepEqual(played, ["male005b", "CHARACT0"]);
		played = null;
		win.getControl(7).performAction(ControlAction.Click);
		assert.deepEqual(played, ["male005b", "CHARACT0"], "b is missing: wrap to a, then advance");
		played = null;
		svc.hasResource = () => false;
		win.getControl(7).performAction(ControlAction.Click);
		// a full fruitless cycle breaks out at tmp and still plays SoundSeq[SoundIndex]
		assert.deepEqual(played, ["male005b", "CHARACT0"], "upstream plays even with nothing present");

		// "default" reads the 13-entry SoundSequence2 while NextSound wraps at the game's
		// 31-entry SoundSequence (:183–185, :204–209): past index 12 Python raises IndexError
		// and the handler aborts. The port logs that and plays nothing.
		voiceList.selectAvailableOption(0);
		assert.equal(voiceList.queryText(), "default");
		played = null;
		win.getControl(7).performAction(ControlAction.Click);
		assert.equal(played, null, "IndexError: no PlaySound");

		// cancel restores the previous set
		pc.soundSet = "female4";
		win.getControl(11).performAction(ControlAction.Click);
		assert.equal(pc.soundSet, "MALE005");
	} finally {
		setPlatformFilesystem(previous);
	}
});

test("TextArea_ListResources honours the CHR_SOUNDS wav filter and empty directories (GUIScript.cpp:4637–4712)", () => {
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

test("each voice set of Icewind Dale is a folder, and its name is listed whole (VOICEDIRS-1)", () => {
	const previous = getPlatformFilesystem();
	const folders = ["Female_Bard_1", "Male_Monk_2"];
	setPlatformFilesystem({
		listSync: (path) => (path === "sounds" ? ["README.txt", ...folders] : []),
		isDirectorySync: (path) => path === "sounds" || folders.some((f) => path.endsWith(f)),
		existsSync: (path) => path.startsWith("sounds/"),
	});
	try {
		const voiceList = new TextArea(new Font(null, 10, 8), new Region(10, 10, 200, 120));
		const hasFeature = (flag) => flag === GFFlags.SOUNDFOLDERS;
		const config = { GamePath: "", GameSoundsPath: "sounds", GameProfile: "profile" };
		const gs = {
			hasFeature,
			getResourceDirectory: (type, profile) =>
				getResourceDirectory({ config, hasFeature }, type, profile),
		};
		assert.deepEqual(textAreaListResources(gs, voiceList, 1), folders);
	} finally {
		setPlatformFilesystem(previous);
	}
});
