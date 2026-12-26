// Wave 19 W19-S6-02 — the voice preview dropped three of PlaySound's five arguments.
//
// `PlaySoundPressed` ends (GUIRECCommon.py:201):
//
//	GemRB.PlaySound (VoiceSet + SoundSeq[SoundIndex], "CHARACT" + str(pc - 1), 0, 0, SND_SPEECH)
//
// The port called `svc.playSound(ref, channel)` (`GUIRECCommon.js:313` at 272443ae). The facade —
// `playSound(ref, channel = null, x = 0, y = 0, flags = 0)` (boot.js:6304) — defaults the tail, and
// `GemRB_PlaySound`'s whole speech branch is `if (pyref == Py_None && (flags & GEM_SND_SPEECH))
// StopSpeech();` (GUIScript.cpp:3773), with the flag documented as *"use 4 for speeches or other
// sounds that should stop the previous sounds"* (:3732). So the dropped tail is the difference
// between a preview that cuts the previous sample and one that does not.
//
// The flag had no shared home either: `SND_SPEECH = 4` and `CHAN_GUI = "GUI"` were private copies
// inside TextScreen.js:46–47 (ie_sounds.py:34/58 are the originals). Both callers now import from
// one place — GUIRECCommon — so the next script cannot re-invent a copy that forgets the flag.
// Cases 1 and 3 pin the arguments at both call sites; case 2 pins the one home.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getResourceDirectory } from "../src/core/Interface.js";
import {
	CHAN_GUI,
	openSoundWindow,
	playSound,
	SND_SPEECH,
} from "../src/GUIScripts/GUIRECCommon.js";
import { replayTextScreen } from "../src/GUIScripts/TextScreen.js";

const SOUND_FILES = ["female4A.wav", "male005A.wav", "male01A.wav"];
const GUISCRIPTS = new URL("../src/GUIScripts/", import.meta.url).pathname;

/** The voice window as the CHU authors it: the list (5) plus play/done/cancel (7/8/10/11). */
function soundWindow() {
	const manager = new WindowManager();
	const win = manager.createWindow(20, new Region(0, 0, 300, 240));
	const voiceList = new TextArea(new Font(null, 10, 8), new Region(10, 10, 200, 120));
	voiceList.controlId = 5;
	win.addSubview(voiceList);
	for (const id of [7, 8, 10, 11]) {
		const button = new Button(new Region(10, id * 20, 80, 18));
		button.controlId = id;
		win.addSubview(button);
	}
	return win;
}

/** A service bag shaped like the one GUIREC hands the modules, with a 5-argument PlaySound. */
function soundSvc(win, calls, pc) {
	return {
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
		hasResource: (ref) => ref === "male005a",
		// ...args, not (ref, channel): the pin is the *whole* argument list.
		playSound: (...args) => calls.push(args),
		gameType: "bg2ee",
		isIWD1: false,
		isIWD2: false,
	};
}

function voicePc() {
	const pc = {
		InParty: 1,
		soundSet: "MALE005",
		getStat: (stat) => (stat === IE.IE_SEX ? 1 : 0),
		getSoundFolder: () => pc.soundSet,
		setSoundFolder: (set) => {
			pc.soundSet = set;
		},
	};
	return pc;
}

/** Every .js under GUIScripts, so "no private copy" means the whole tree. */
function guiScriptFiles(dir = GUISCRIPTS) {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...guiScriptFiles(full));
		else if (entry.name.endsWith(".js")) out.push(full);
	}
	return out;
}

test("the voice preview passes all five PlaySound arguments (GUIRECCommon.py:201)", () => {
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: (path) => (path === "sounds" ? [...SOUND_FILES] : []),
		isDirectorySync: (path) => path === "sounds",
		existsSync: (path) => path.startsWith("sounds/"),
	});
	try {
		const win = soundWindow();
		const calls = [];
		openSoundWindow(soundSvc(win, calls, voicePc()));
		win.getControl(7).performAction(ControlAction.Click);
		assert.deepEqual(
			calls,
			// GUIRECCommon.py:193–201: the sample after the first present one (CHU-17)
			[["male005b", "CHARACT0", 0, 0, 4]],
			"PlaySound(ref, 'CHARACT' + str(pc - 1), 0, 0, SND_SPEECH)",
		);
	} finally {
		setPlatformFilesystem(previous);
	}
});

test("SND_SPEECH and CHAN_GUI have one home and no GUIScript re-declares them (ie_sounds.py:34/58)", () => {
	assert.equal(SND_SPEECH, 4, "ie_sounds.py:58 — SND_SPEECH");
	assert.equal(CHAN_GUI, "GUI", "ie_sounds.py:34 — CHAN_GUI");
	const owners = guiScriptFiles().filter((file) => {
		// Code only: a name in prose never counts as a declaration.
		const code = readFileSync(file, "utf8")
			.split("\n")
			.filter((line) => !line.trim().startsWith("//"))
			.join("\n");
		return /\bconst\s+(SND_SPEECH|CHAN_GUI)\s*=/.test(code);
	});
	assert.deepEqual(
		owners.map((file) => file.slice(GUISCRIPTS.length)),
		["GUIRECCommon.js"],
		"only the one home declares the speech flag and the GUI channel",
	);
	const textScreen = readFileSync(join(GUISCRIPTS, "TextScreen.js"), "utf8");
	assert.match(
		textScreen,
		/import \{[^}]*\bCHAN_GUI\b[^}]*\bSND_SPEECH\b[^}]*\} from "\.\/GUIRECCommon\.js"/,
		"TextScreen imports both from the one home",
	);
});

test("the text screen stops the chapter speech with the same five arguments (TextScreen.py:191)", () => {
	const calls = [];
	// ReplayTextScreen opens with the stop-the-speech PlaySound (:191) before it
	// reads the chapter table, so an unloaded table already proves the call shape.
	replayTextScreen({ playSound: (...args) => calls.push(args) });
	assert.deepEqual(calls, [[null, "GUI", 0, 0, 4]], "PlaySound(None, CHAN_GUI, 0, 0, SND_SPEECH)");
});

test("a missing seam is a refusal with a return value, not a silent drop (rule 12)", () => {
	assert.equal(playSound({}, "act_01"), false, "no seam → false");
	let seen = null;
	assert.equal(
		playSound({ playSound: (...args) => (seen = args) }, "act_01"),
		true,
		"the seam ran",
	);
	assert.deepEqual(seen, ["act_01", null, 0, 0, 0], "the defaults are upstream's");
});
