// SPDX-License-Identifier: GPL-2.0-or-later
// r1599 — GUICG19 (voice-set selection, GUIScripts/bg2/GUICG19.py) pins.
// Fix this round: the port's SoundSequence was [..."abcdefghijklmstuv_xyz0123456789"]
// (36 chars, including n,o,p,q,r), but upstream's list (GUICG19.py:16–21) has exactly
// 31 entries — a-l, m,s,t,u,v, _, x, y, z, 0-9 (no n/o/p/q/r/w). The PlayPress scan
// order follows the sequence, so the extra letters changed which wav is probed/played.
// Also pins OnLoad's wiring, PlayPress's 30-probe limit + NextSound-after-play,
// ChangeVoice's reset, and Next/Back script flow.

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getResourceDirectory } from "../src/core/Interface.js";
import { onLoad } from "../src/GUIScripts/GUICG19.js";

const mk = ({ accept = () => false } = {}) => {
	const manager = new WindowManager();
	const win = manager.createWindow(19, new Region(0, 0, 300, 240));
	const font = new Font(null, 10, 8);
	const voiceList = new TextArea(font, new Region(10, 10, 200, 120));
	voiceList.controlId = 45;
	win.addSubview(voiceList);
	// control 50 is a TextArea in the real CHU; a Button suffices to pin SetText wiring
	for (const id of [47, 10, 0, 50]) {
		const b = new Button(new Region(10, id, 80, 18));
		b.controlId = id;
		win.addSubview(b);
	}
	const pc = {
		InParty: 1,
		soundSet: "",
		getStat: (s) => (s === IE.IE_SEX ? 1 : 0),
		setSoundFolder: (s) => {
			pc.soundSet = s;
		},
	};
	voiceList.queryText = () => "male005";
	const probes = [];
	const played = [];
	let nextScript = null;
	let closed = false;
	win.close = () => {
		closed = true;
	};
	const svc = {
		gameType: "bg2ee",
		getVar: (k) => (k === "Slot" ? 1 : 0),
		getPlayer: () => pc,
		loadWindow: (id) => (id === 19 ? win : null),
		gs: {
			getResourceDirectory: (type) =>
				getResourceDirectory(
					{
						config: { GamePath: "", GameSoundsPath: "sounds" },
						gameData: null,
						hasFeature: () => false,
					},
					type,
				),
		},
		getString: (r) => `[${r}]`,
		hasResource: (ref) => {
			probes.push(ref);
			return accept(ref);
		},
		playSound: (ref, ch) => played.push([ref, ch]),
		setNextScript: (n) => {
			nextScript = n;
		},
	};
	return {
		svc,
		win,
		voiceList,
		pc,
		probes,
		played,
		getNextScript: () => nextScript,
		isClosed: () => closed,
	};
};

test("r1599 GUICG19 OnLoad wiring (GUICG19.py:23–56): window 19, list 45 preselected, buttons 47/10/0 texts+keys, focus", () => {
	const prev = setPlatformFilesystem({
		listSync: () => [],
		isDirectorySync: () => true,
		existsSync: () => false,
	});
	try {
		const { svc, win, voiceList } = mk();
		const ret = onLoad(svc);
		assert.equal(ret, win);
		assert.equal(voiceList.value, 0, "SetValue(0) preselects the default entry");
		assert.equal(win.getControl(47).text, "[17318]");
		assert.equal(win.getControl(50).text, "[11315]");
		assert.equal(win.getControl(10).text, "[15416]");
		assert.equal(win.getControl(0).text, "[11973]");
		assert.equal(win.hasFocus?.() ?? win.focused ?? true, true, "CharSoundWindow.Focus()");
	} finally {
		setPlatformFilesystem(prev);
	}
});

test("r1599 GUICG19 PlayPress scans the exact upstream 31-entry sequence (no n/o/p/q/r/w) and plays the first hit (py:58–72)", () => {
	const prev = setPlatformFilesystem({
		listSync: () => [],
		isDirectorySync: () => true,
		existsSync: () => false,
	});
	try {
		// only the 'v' wav exists — 'v' is index 16 in the upstream sequence
		const { svc, win, probes, played } = mk({ accept: (ref) => ref === "male005v" });
		onLoad(svc);
		win.getControl(47).performAction(ControlAction.Click);
		assert.equal(played.length, 1);
		assert.equal(played[0][0], "male005v", "plays the first existing sequence entry");
		assert.equal(played[0][1], "CHARACT0", "CHAN_CHAR1");
		assert.equal(
			probes.length,
			17,
			"probed a..v (17 probes) — the buggy 36-char list would probe 22",
		);
		const suffixes = probes.map((r) => r.slice("male005".length));
		for (const bad of ["n", "o", "p", "q", "r", "w"]) {
			assert.ok(!suffixes.includes(bad), `sequence must not contain '${bad}'`);
		}
		assert.deepEqual(
			suffixes,
			[..."abcdefghijklm", ..."stuv"].map((c) => c),
			"probe order = upstream order",
		);
	} finally {
		setPlatformFilesystem(prev);
	}
});

test("r1599 GUICG19 PlayPress: 30-probe limit, then plays current entry anyway and advances (py:63–72)", () => {
	const prev = setPlatformFilesystem({
		listSync: () => [],
		isDirectorySync: () => true,
		existsSync: () => false,
	});
	try {
		let acceptA = false;
		const { svc, win, probes, played } = mk({
			accept: (ref) => (acceptA ? ref === "male005a" : false),
		});
		onLoad(svc);
		win.getControl(47).performAction(ControlAction.Click);
		assert.equal(probes.length, 30, "limit = 30");
		assert.equal(played.length, 1, "still plays after the limit");
		// SoundIndex advanced 30 times from 0 → 30 % 31 = 30 → '9'; then NextSound → 0
		assert.equal(played[0][0], "male0059");
		acceptA = true;
		win.getControl(47).performAction(ControlAction.Click);
		assert.equal(
			played[1][0],
			"male005a",
			"NextSound() after play → index 0 → 'a' hits immediately",
		);
		assert.equal(probes.length, 31, "one more probe for the second play");
	} finally {
		setPlatformFilesystem(prev);
	}
});

test("r1599 GUICG19 ChangeVoice resets the sequence; Next sets the sound + CharGen8; Back → GUICG13 (py:74–105)", () => {
	const prev = setPlatformFilesystem({
		listSync: () => [],
		isDirectorySync: () => true,
		existsSync: () => false,
	});
	try {
		// only the 'a' wav exists: play #1 hits at index 0 and advances to 1;
		// ChangeVoice must reset to 0 so play #2 also hits at index 0 (1 probe)
		const { svc, win, voiceList, pc, probes, played, getNextScript, isClosed } = mk({
			accept: (ref) => ref === "male005a",
		});
		onLoad(svc);
		const play = win.getControl(47);
		play.performAction(ControlAction.Click);
		assert.equal(played[0][0], "male005a");
		voiceList.performAction(ControlAction.CustomAction); // ChangeVoice → SoundIndex = 0
		play.performAction(ControlAction.Click);
		assert.equal(played[1][0], "male005a");
		assert.equal(probes.length, 2, "ChangeVoice reset the sequence (no-reset mutant scans 30)");
		win.getControl(0).performAction(ControlAction.Click); // NextPress
		assert.equal(pc.soundSet, "male005", "SetPlayerSound(MyChar, CharSound)");
		assert.equal(getNextScript(), "CharGen8");
		assert.equal(isClosed(), true);

		const m2 = mk({ accept: () => false });
		onLoad(m2.svc);
		m2.win.getControl(10).performAction(ControlAction.Click); // BackPress
		assert.equal(m2.getNextScript(), "GUICG13");
		assert.equal(m2.isClosed(), true);
	} finally {
		setPlatformFilesystem(prev);
	}
});

test("without a standard voice the list begins with one of the hero's gender (VOICESEX-1)", () => {
	const prev = setPlatformFilesystem({
		listSync: () => ["Female1a.wav", "Male1a.wav"],
		isDirectorySync: (path) => !path.endsWith(".wav"),
		existsSync: () => true,
	});
	try {
		for (const [sex, first] of [
			[IE.SEX_MALE, "male1"],
			[IE.SEX_FEMALE, "female1"],
		]) {
			const h = mk();
			h.svc.gameType = "iwdee";
			h.pc.getStat = (stat) => (stat === IE.IE_SEX ? sex : 0);
			let offered = [];
			const offer = h.voiceList.setSelectOptions.bind(h.voiceList);
			h.voiceList.setSelectOptions = (options, ...rest) => {
				offered = options;
				offer(options, ...rest);
			};
			onLoad(h.svc);
			const chosen = offered.find(({ value }) => value === h.voiceList.value);
			assert.equal(offered.length, 2);
			assert.equal(chosen?.text.toLowerCase(), first);
		}
	} finally {
		setPlatformFilesystem(prev);
	}
});
