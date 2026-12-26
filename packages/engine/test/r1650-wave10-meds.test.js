// r1650 pins — the first wave-10 MED batch (docs/engine/archive/audits/audit-wave10-report.md):
//  W10-UIC-1  Slider had no drawSelf, so a knob was never painted
//  W10-UIC-2  TextEdit background lookup read a `services` no View carries
//  W10-UIC-3  the invented services.displayMessage sink replaced target.overHead
//  W10-WORLD-2 SaveGameAREExtractor never released the SAV stream it opened
//  W10-SVC-4  PosixFile swallowed a missing/refused write seam (a save vanished)
//  W10-SVC-5  SrcMgr trusted the stream's string count (rule 21 bound)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { SaveGameAREExtractor } from "@gemrb-js/formats/core/SaveGameAREExtractor.js";
import { PosixFile } from "@gemrb-js/formats/core/Streams/PosixFile.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { DisplayMessage, GUIColors } from "../src/core/DisplayMessage.js";
import { Slider, SliderImage } from "../src/core/GUI/Slider.js";
import { TextEdit, TextEditBG } from "../src/core/GUI/TextEdit.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { SrcVector } from "../src/core/SrcMgr.js";

/** Capture engine log lines while `fn` runs (rule 12 checks). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	return lines;
}

// ---------- W10-UIC-1: Slider::DrawSelf (Slider.cpp:22–35) ----------

test("r1650 W10-UIC-1: View::Draw reaches the slider knob (drawSelf, not drawImage)", () => {
	const slider = new Slider(new Region(10, 20, 60, 12), new Point(2, 3), 4, 5);
	const knob = { Frame: { x: 0, y: 0, w: 8, h: 12 } };
	slider.setImage(SliderImage.Knob, knob);
	slider.setPosition(2);
	const blits = [];
	const video = {
		screenSize: { w: 200, h: 200 },
		screenClip: new Region(0, 0, 200, 200),
		setScreenClip(clip) {
			this.screenClip = clip;
		},
		blitSprite(sprite, p, clip) {
			blits.push({ sprite, x: p.x, y: p.y, clip });
		},
	};
	assert.equal(typeof slider.drawSelf, "function", "View::Draw calls drawSelf");
	slider.draw(video);
	assert.equal(blits.length, 1, "the knob is painted");
	assert.equal(blits[0].sprite, knob);
	// rgn.origin + KnobPos, then + Pos * KnobStep, blitted with no clip
	const origin = slider.drawingFrame();
	assert.deepEqual({ x: blits[0].x, y: blits[0].y }, { x: origin.x + 2 + 2 * 4, y: origin.y + 3 });
	assert.equal(blits[0].clip, null, "Slider.cpp:29 passes no clip");
});

// ---------- W10-UIC-2: TextEdit::SetBackground(type) (TextEdit.cpp:131–138) ----------

test("r1650 W10-UIC-2: a TextEdit background resolves through the window manager's gamedata seam", () => {
	const manager = new WindowManager();
	const edit = new TextEdit(new Region(0, 0, 200, 40));
	// the control's window is what carries the manager (View.cpp:580–582/590–593)
	edit.window = { manager };
	const sprite = { Frame: { x: 0, y: 0, w: 200, h: 40 }, name: "TEEDIT" };
	manager.services.getImageMgr = (ref) => (ref === "TEEDIT" ? { getSprite2D: () => sprite } : null);
	edit.setBackgroundRef("TEEDIT", TextEditBG.Normal);
	const lines = captureLogs(() => edit.setBackground(TextEditBG.Normal));
	assert.equal(edit.background, sprite, "gamedata->GetResourceHolder<ImageMgr>() → GetSprite2D()");
	assert.deepEqual(lines, [], "a resolved background logs nothing");

	const missing = captureLogs(() => {
		edit.setBackgroundRef("NOPE", TextEditBG.Normal);
		edit.setBackground(TextEditBG.Normal);
	});
	assert.ok(
		missing.some((l) => l.includes("NOPE")),
		"a missing image is named (rule-12 port addition)",
	);
});

// ---------- W10-UIC-3: the overhead message is engine state first ----------

test("r1650 W10-UIC-3: displayString writes target.overHead even when a host sink is wired", () => {
	const seen = [];
	const msg = new DisplayMessage({
		// no message label / textareas: fall through to the overhead path
		displayMessage: (text, color, target) => seen.push({ text, color, target }),
		// A colour seam, so this pin keeps its subject: the *routing* writes no log. A missing seam
		// now reports once per instance (`GameData.cpp:564–571` answers red, rule 12 — MW50-5), and
		// that warning is pinned by r2145-round52-static-row-and-colors.test.js.
		getColor: () => new Color(255, 255, 255, 255),
	});
	const overHead = {
		text: "",
		setText(t) {
			this.text = t;
		},
	};
	const target = { overHead };
	const lines = captureLogs(() =>
		msg.displayString("You cannot rest here", msg.getColor(GUIColors.WHITE), target),
	);
	assert.equal(overHead.text, "You cannot rest here", "DisplayMessage.cpp:229–231 ran");
	assert.equal(seen.length, 1, "the sink still observes (never replaces) the message");
	assert.equal(seen[0].target, target);
	assert.deepEqual(lines, []);
});

// ---------- W10-WORLD-2: the SAV stream is released ----------

function fakeSaveGame(entryOffset = 0) {
	const closes = [];
	const words = [3, 8]; // declen, complen
	let cursor = 0;
	const stream = {
		size: 4096,
		close() {
			closes.push("save");
		},
		seek(pos) {
			cursor = pos;
			return true;
		},
		readDword() {
			const value = words.shift() ?? 0;
			return value;
		},
		read(n) {
			return new Uint8Array(n);
		},
	};
	return {
		closes,
		saveGame: {
			getSaveID: () => 1,
			getSave: () => stream,
		},
		entryOffset,
	};
}

test("r1650 W10-WORLD-2: copyRetainedAREs/extractByEntry close the stream they opened (SaveGameAREExtractor.cpp:69,127)", () => {
	const { saveGame, closes } = fakeSaveGame();
	const extractor = new SaveGameAREExtractor(saveGame, {});
	extractor.areLocations.set("AR0601", 24);
	const dest = { writeDword() {}, writeString() {}, write() {} };
	assert.equal(extractor.copyRetainedAREs(dest), 1);
	assert.deepEqual(closes, ["save"], "delete saveGameStream after copyRetainedAREs");

	extractor.areLocations.set("AR0602", 40);
	extractor.extractByEntry("AR0602");
	assert.deepEqual(closes, ["save", "save"], "and after extractByEntry");
	assert.equal(extractor.areLocations.has("AR0602"), false);
});

// ---------- W10-SVC-4: a refused write is never silent ----------

test("r1650 W10-SVC-4: PosixFile names a missing write seam instead of dropping the file", () => {
	const previous = setPlatformFilesystem({
		// read-only host: no writeFileSync at all
		openSync: () => {
			throw new Error("none");
		},
	});
	try {
		const file = new PosixFile();
		let lines = captureLogs(() => assert.equal(file.openNew("save/quick.gam"), false));
		assert.ok(
			lines.some((l) => l.includes("no write seam")),
			"openNew says why",
		);
		lines = captureLogs(() => assert.equal(file.openRW("save/quick.gam"), false));
		assert.ok(
			lines.some((l) => l.includes("no write seam")),
			"openRW says why",
		);
	} finally {
		setPlatformFilesystem(previous);
	}

	// a host that HAS the seam but refuses the write: fclose must report it
	const refused = setPlatformFilesystem({
		openSync: () => {
			throw new Error("none");
		},
		writeFileSync: (path) => path !== "save/quick.gam",
	});
	try {
		const file = new PosixFile();
		file.out = { path: "save/quick.gam", bytes: new Uint8Array([1, 2]), size: 2 };
		const lines = captureLogs(() => file.close());
		assert.ok(
			lines.some((l) => l.includes("Cannot flush save/quick.gam")),
			"the flushed file is named at ERROR",
		);
	} finally {
		setPlatformFilesystem(refused);
	}
});

// ---------- W10-SVC-5: the string count is bounded by the stream ----------

function srcStream(count, entries, size) {
	let pos = 0;
	const bytes = new Uint8Array(size);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, count, true);
	entries.forEach(([ref, weight], i) => {
		view.setUint32(4 + i * 8, ref, true);
		view.setUint32(8 + i * 8, weight, true);
	});
	return {
		size,
		readDword() {
			if (pos + 4 > size) return 0xffffffff; // StreamError
			const v = view.getUint32(pos, true);
			pos += 4;
			return v;
		},
		readStrRef() {
			return this.readDword();
		},
	};
}

test("r1650 W10-SVC-5: a lying count truncates to the stream and terminates (rule 21)", () => {
	const entries = [
		[11, 2],
		[22, 3],
	];
	const stream = srcStream(0x7fffffff, entries, 20); // says 2³¹−1 entries, holds 2
	const lines = captureLogs(() => {
		const src = new SrcVector("RNDSRC", { getResourceStream: () => stream });
		assert.equal(src.strings.length, 2, "clamped to the stream's capacity");
		// the array stays reversed (SrcMgr.cpp:39–43): the first entry lands last
		assert.deepEqual(src.strings[1], { ref: 11, weight: 2 });
		assert.deepEqual(src.strings[0], { ref: 22, weight: 3 });
		assert.equal(src.totalWeight, 5);
	});
	assert.ok(
		lines.some((l) => l.includes("claims")),
		"the truncated list is named (rule 12)",
	);
});
