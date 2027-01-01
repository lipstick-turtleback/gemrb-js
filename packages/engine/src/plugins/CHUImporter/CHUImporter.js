// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/CHUImporter/CHUImporter.cpp plugins/CHUImporter/CHUImporter.h
// Purpose: CHUImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): the CHU byte decode now lives HERE, inside the
// engine plugin, reading through the faithful core/Streams DataStream — GemRB's
// CHUImporter.cpp shape (Import reads the signature + header + windows + controls
// off one DataStream). Replaces the invented @grb/core formats/chu.js (owner
// directive: mirror GemRB names/locations; absorb core into engine).
//
// Field offsets per IESDP chu_v1.txt + NearInfinity chu/{Window,Control}.java;
// the read order mirrors CHUImporter::Import/GetWindow/GetControl. The record
// shape is unchanged (preservation/inspection contract). Parser-layer deviations
// carried over: a bad signature throws UnsupportedFormatError (GemRB logs + returns
// false), and ResRefs are upper-cased for lossless inspection (GemRB ReadResRef
// preserves case). The error classes are shared core primitives, absorbed later.

import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { GEM_STREAM_START, StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { Button, ButtonFlags, ButtonImage } from "../../core/GUI/Button.js";
import { GUIFactory } from "../../core/GUI/GUIFactory.js";
import { labelFeature, registerScriptableControl } from "../../core/GUI/GUIScriptInterface.js";
import { Label, LabelFlags, labelCase } from "../../core/GUI/Label.js";
import { Progressbar } from "../../core/GUI/Progressbar.js";
import { ScrollBar } from "../../core/GUI/ScrollBar.js";
import { Slider, SliderImage } from "../../core/GUI/Slider.js";
import { COLOR_TYPE, TextArea } from "../../core/GUI/TextArea.js";
import { TextEdit, TextEditBG } from "../../core/GUI/TextEdit.js";
import { WindowManager } from "../../core/GUI/WindowManager.js";
import { titleCase } from "../../GUIScripts/ChuMeasures.js";
import { corrects, gameProfile } from "../../games/index.js";

export const CHU_HEADER_SIZE = 20;
export const CHU_WINDOW_SIZE = 0x1c;

/** Control type codes (IESDP "known control types"). */
export const CHU_CONTROL = Object.freeze({
	BUTTON: 0,
	PROGRESSBAR: 1, // GemRB-specific (CHUImporter.cpp:443–445)
	SLIDER: 2,
	TEXTEDIT: 3,
	TEXTAREA: 5,
	LABEL: 6,
	SCROLLBAR: 7,
});

// Common header and per-type fields read by CHUImporter.cpp:41–373.
const CONTROL_PREFIX_SIZE = 14;
const CONTROL_RECORD_SIZE = {
	[CHU_CONTROL.BUTTON]: 32,
	[CHU_CONTROL.PROGRESSBAR]: 50,
	[CHU_CONTROL.SLIDER]: 44,
	[CHU_CONTROL.TEXTEDIT]: 106,
	[CHU_CONTROL.TEXTAREA]: 46,
	[CHU_CONTROL.LABEL]: 36,
	[CHU_CONTROL.SCROLLBAR]: 40,
};

/** Read n bytes as NUL-terminated ASCII (no rtrim) — the parser's readAscii. */
function readAscii(s, n) {
	const b = s.read(n);
	let out = "";
	for (let i = 0; i < b.length; i++) {
		if (b[i] === 0) break;
		out += String.fromCharCode(b[i]);
	}
	return out;
}

/** ReadResRef, upper-cased for the inspection contract (see header deviation). */
const readResRef = (s) => s.readResRef().toUpperCase();

/**
 * ReadPoint with rule-12 context (w9-UI-8). `DataStream.readPoint` answers `null` on a
 * short stream (DataStream.cpp:78–84), and the port then dereferenced it — a
 * contextless `TypeError` naming neither the file nor the offset. A truncated record
 * now logs the owner/offset and yields a zero origin, so the import still reports
 * what it could not read.
 * @param {{ readPoint: () => any, tell?: () => number }} s
 * @param {string} what the record being read ("window", "control", …)
 * @returns {{x: number, y: number}}
 */
function readPointRecord(s, what) {
	const pt = s.readPoint();
	if (pt) return pt;
	Log(
		LogLevel.ERROR,
		"CHUImporter",
		`ReadPoint past end of stream: ${what} at offset ${s.getPos?.() ?? "?"}`,
	);
	return { x: 0, y: 0 };
}

/** Common 14-byte control prefix (IESDP "Common fields"; CHUImporter GetControl). */
function readControlCommon(s) {
	return {
		controlId: s.readDword(),
		// ReadRegion origin is a ReadPoint — ieWordSigned (DataStream.cpp:76–84, CHUImporter.cpp:405)
		...(() => {
			const pt = readPointRecord(s, "control origin");
			return { x: pt.x, y: pt.y };
		})(),
		width: s.readWord(),
		height: s.readWord(),
		type: s.readByte(),
		unknown13: s.readByte(),
	};
}

/** Type-specific control body (IESDP per-type tables; CHUImporter Get*Control). */
function readControlBody(s, type) {
	switch (type) {
		case CHU_CONTROL.BUTTON:
			return {
				image: readResRef(s), // 0x0e
				cycle: s.readByte(), // 0x16
				justification: s.readByte(), // 0x17
				frameUnpressed: s.readByte(), // 0x18
				anchorX1: s.readByte(), // 0x19
				framePressed: s.readByte(), // 0x1a
				anchorX2: s.readByte(), // 0x1b
				frameSelected: s.readByte(), // 0x1c
				anchorY1: s.readByte(), // 0x1d
				frameDisabled: s.readByte(), // 0x1e
				anchorY2: s.readByte(), // 0x1f
			};
		case CHU_CONTROL.PROGRESSBAR:
			// GetProgressbar (CHUImporter.cpp:119–167) sequential reads.
			return {
				mosFile: readResRef(s), // 0x0e
				mosFile2: readResRef(s), // 0x16
				bamFile: readResRef(s), // 0x1e
				knobStepsCount: s.readWord(), // 0x26
				cycle: s.readWord(), // 0x28
				// knob/cap origins are ReadPoints — ieWordSigned (CHUImporter.cpp:225–230)
				...(() => {
					const pt = readPointRecord(s, "progressbar knob");
					return { knobX: pt.x, knobY: pt.y };
				})(), // 0x2a
				...(() => {
					const pt = readPointRecord(s, "progressbar cap");
					return { capX: pt.x, capY: pt.y };
				})(), // 0x2e
			};
		case CHU_CONTROL.SLIDER:
			return {
				background: readResRef(s), // 0x0e
				knobImage: readResRef(s), // 0x16
				cycle: s.readWord(), // 0x1e
				frameUngrabbed: s.readWord(), // 0x20
				frameGrabbed: s.readWord(), // 0x22
				knobX: s.readWordSigned(), // 0x24
				knobY: s.readWordSigned(), // 0x26
				knobJumpWidth: s.readWord(), // 0x28
				knobJumpCount: s.readWord(), // 0x2a
			};
		case CHU_CONTROL.TEXTEDIT:
			return {
				background1: readResRef(s), // 0x0e
				background2: readResRef(s), // 0x16
				background3: readResRef(s), // 0x1e
				cursor: readResRef(s), // 0x26
				carotCycle: s.readWord(), // 0x2e
				carotFrame: s.readWord(), // 0x30
				// carot pos and caret offset are ReadPoints — ieWordSigned (:227–230)
				...(() => {
					const pt = readPointRecord(s, "textedit carot");
					return { carotX: pt.x, carotY: pt.y };
				})(), // 0x32
				...(() => {
					const pt = readPointRecord(s, "textedit caret offset");
					return { caretOffsetX: pt.x, caretOffsetY: pt.y };
				})(), // 0x36
				font: readResRef(s), // 0x3a
				sequenceText: s.readWord(), // 0x42 (CHUImporter.cpp:232–233)
				initialText: readAscii(s, 32), // 0x44
				maxLength: s.readWord(), // 0x64
				textCase: s.readDword(), // 0x66
			};
		case CHU_CONTROL.TEXTAREA:
			return {
				// 0x0e/0x16 — GemRB reads fontResRef first and passes it as TextArea's
				// textFont, then the second as initialsFont (CHUImporter.cpp:267–281), i.e.
				// 0x0e is the MAIN font. IESDP chu_v1 labels the two the other way round;
				// GemRB wins (AGENTS.md), and the contest is in decisions.md (r1744 S5-14).
				fontMain: readResRef(s), // 0x0e (CHUImporter.cpp:267–270)
				fontInitials: readResRef(s), // 0x16
				textColour: s.readDword(), // 0x1e
				initialsColour: s.readDword(), // 0x22
				backgroundColour: s.readDword(), // 0x26
				// 0x2a — IESDP chu_v1 type 5 says a dword control id, GemRB reads a WORD
				// (CHUImporter.cpp:283 `str->ReadWord(scrollbarID)`). The port follows IESDP
				// here; the outcome is identical because the 0xffff sentinel is matched with
				// `(id & 0xffff) === 0xffff` (getLinkedControl below). Contest recorded in
				// docs/engine/decisions.md (r1744 S5-13).
				scrollbarId: s.readDword(), // 0x2a
			};
		case CHU_CONTROL.LABEL:
			return {
				textStrRef: s.readDword(), // 0x0e
				font: readResRef(s), // 0x12
				textColour: s.readDword(), // 0x1a
				backgroundColour: s.readDword(), // 0x1e
				justification: s.readWord(), // 0x22
			};
		case CHU_CONTROL.SCROLLBAR:
			return {
				image: readResRef(s), // 0x0e
				cycle: s.readWord(), // 0x16
				frameUpUnpressed: s.readWord(), // 0x18
				frameUpPressed: s.readWord(), // 0x1a
				frameDownUnpressed: s.readWord(), // 0x1c
				frameDownPressed: s.readWord(), // 0x1e
				frameTrough: s.readWord(), // 0x20
				frameSlider: s.readWord(), // 0x22
				// 0x24 — same contest as scrollbarId above (CHUImporter.cpp:345 reads a word).
				textareaId: s.readDword(), // 0x24
			};
		default:
			return {};
	}
}

/**
 * CHUImporter::Import (CHUImporter.cpp:27–) — header + windows + control table.
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {{name, signature, version, windows: object[], controls: object[]}}
 */
export function parseChu(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	if (bytes.length < CHU_HEADER_SIZE) {
		// rule 12: upstream reads the signature regardless and logs the refusal
		// (CHUImporter.cpp:29–33); a short stream can never match, so log too.
		Log(LogLevel.ERROR, "CHUImporter", "Not a Valid CHU File");
		throw new BinaryFormatError(`CHU ${name}: truncated header`, { name });
	}
	const s = new MemoryStream(name, bytes);
	// CHUImporter.cpp:29–31 reads the 8-byte signature raw ("CHUIV1  ").
	const sigBytes = s.read(8);
	let sig = "";
	for (let i = 0; i < 8; i++) sig += String.fromCharCode(sigBytes[i]);
	const signature = sig.slice(0, 4);
	const version = sig.slice(4, 8);
	if (signature !== "CHUI" || version !== "V1  ") {
		// CHUImporter.cpp:31–33 logs the refusal before failing the import.
		Log(LogLevel.ERROR, "CHUImporter", "Not a Valid CHU File");
		throw new UnsupportedFormatError(`CHU ${name}: bad signature "${sig}"`, {
			name,
			signature,
			version,
		});
	}
	const windowCountRaw = s.readDword(); // 0x08
	const controlsOffset = s.readDword(); // 0x0c
	const windowsOffset = s.readDword(); // 0x10
	const invalid = (message, offset) => {
		const error = new BinaryFormatError(message, { file: name, offset });
		Log(LogLevel.ERROR, "CHUImporter", "{}", error.message);
		throw error;
	};

	// Panel record size and the optional window-name prefix. IESDP's chu_v1 table documents
	// the 28-byte record only, and GemRB hardcodes it (`WEOffset + 0x1c * c`,
	// CHUImporter.cpp:393); the shipped data also carries a 36-byte variant whose record
	// begins with an 8-byte window name, e.g. WORLD.CHU in the BG2:EE install (panels
	// 20→272 over 7 windows = 36). NearInfinity derives the size from the header gaps
	// (`ChuResource.initData`: |controlsOffset − panelsOffset| / panelCount, clamped to
	// 36 else 28) and skips the name (`Window.read`: `getPanelSize() == 36` → 8 bytes).
	// Read the same way: the number comes from the file itself, no game branch. Deviation
	// from GemRB is recorded in docs/engine/decisions.md (round 1511) — for every 28-byte
	// pack, which is all of BG2:EE's gameplay packs, this is byte-identical to it.
	if (windowCountRaw === 0) return { name, signature, version, windows: [], controls: [] };
	if (windowsOffset < CHU_HEADER_SIZE || windowsOffset > bytes.length)
		invalid("Invalid CHU window table", windowsOffset);
	if (controlsOffset < CHU_HEADER_SIZE || controlsOffset > bytes.length)
		invalid("Invalid CHU control table", controlsOffset);
	const panelSpan = controlsOffset - windowsOffset;
	const panelSize = panelSpan === windowCountRaw * 36 ? 36 : CHU_WINDOW_SIZE;
	const namePrefix = panelSize === 36 ? 8 : 0;
	// rule 21: the window count is a raw dword (up to 2^32-1) and upstream loops it
	// unchecked (CHUImporter.cpp:36–39) — a corrupt pack would spin for 2^32 iterations
	// and grow the windows array until the process died. A record needs panelSize bytes,
	// so the file itself is the bound.
	const windowsEnd = windowsOffset + windowCountRaw * panelSize;
	if (windowsEnd > bytes.length || (controlsOffset >= windowsOffset && controlsOffset < windowsEnd))
		invalid("CHU window table is truncated or overlaps the control table", windowsOffset);

	const windows = [];
	for (let i = 0; i < windowCountRaw; i++) {
		s.seek(windowsOffset + i * panelSize, GEM_STREAM_START);
		let windowName = "";
		if (namePrefix) {
			const raw = s.read(namePrefix);
			if (raw === StreamError) break;
			// a char[8] name: C-string semantics, so cut at the first NUL (the tail of
			// WORLD's `Top\0.\0\0\0` field carries unrelated bytes)
			windowName = new TextDecoder("windows-1252").decode(raw).split("\0")[0];
		}
		windows.push({
			windowName,
			windowId: s.readWord(),
			unknown2: s.readWord(),
			// window record origin is a ReadPoint too (CHUImporter.cpp:134–135)
			...(() => {
				const pt = readPointRecord(s, "window origin");
				return { x: pt.x, y: pt.y };
			})(),
			width: s.readWord(),
			height: s.readWord(),
			backgroundFlag: s.readWord(),
			controlCount: s.readWord(),
			backgroundMos: readResRef(s),
			firstControlIndex: s.readWord(),
			unknown26: s.readWord(),
		});
	}

	// Control table: (offset, length) pairs; the count is the max firstControlIndex
	// + controlCount across windows (NearInfinity derives it from the windows).
	let controlCount = 0;
	for (const w of windows) {
		controlCount = Math.max(controlCount, w.firstControlIndex + w.controlCount);
	}
	// rule 21: same bound for the control table — each entry is an 8-byte (offset,
	// length) pair, so the file length caps the count (upstream reads it unchecked,
	// CHUImporter.cpp:389–400).
	const controlsEnd = controlsOffset + controlCount * 8;
	if (controlsEnd > bytes.length || (controlsOffset < windowsOffset && controlsEnd > windowsOffset))
		invalid("CHU control table is truncated or overlaps the window table", controlsOffset);
	const controls = [];
	for (let i = 0; i < controlCount; i++) {
		s.seek(controlsOffset + i * 8, GEM_STREAM_START);
		const co = s.readDword(); // control record offset
		const length = s.readDword();
		const end = co + length;
		if (
			co < CHU_HEADER_SIZE ||
			length < CONTROL_PREFIX_SIZE ||
			end > bytes.length ||
			(co < windowsEnd && end > windowsOffset) ||
			(co < controlsEnd && end > controlsOffset)
		)
			invalid(`Invalid CHU control ${i} record bounds (${length} bytes)`, co);
		s.seek(co, GEM_STREAM_START);
		const common = readControlCommon(s);
		if (length < (CONTROL_RECORD_SIZE[common.type] ?? CONTROL_PREFIX_SIZE))
			invalid(`Truncated CHU control ${common.controlId} of type ${common.type}`, co);
		controls.push({ ...common, ...readControlBody(s, common.type) });
	}

	return { name, signature, version, windows, controls };
}

/** GetButton (CHUImporter.cpp:41–116). Missing art leaves a scriptable button. */
function getButton(c, frame, noImage, services, location) {
	const button = new Button(frame);
	// Button ctor's SetFont(core->GetButtonFont()) (Button.cpp:23): CHU carries a font
	// only for the TEXTEDIT branch (CHUImporter.cpp:248–252) and TEXTAREA (:278), so the engine's
	// button font is injected by the creator (DI seam; no global core).
	button.font = services.getButtonFont?.() ?? null;
	button.setImages({
		bam: c.image,
		cycle: c.cycle,
		unpressed: c.frameUnpressed,
		pressed: c.framePressed,
		selected: c.frameSelected,
		disabled: c.frameDisabled,
	});
	const flags = (c.justification ?? 0) << 8;
	button.setFlags(flags, BitOp.OR);
	if (noImage) button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
	if (services.hasFeature?.(GFFlags.UPPER_BUTTON_TEXT)) button.setFlags(ButtonFlags.CAPS, BitOp.OR);
	if (flags & ButtonFlags.ANCHOR) {
		button.setAnchor(c.anchorX1 | (c.anchorX2 << 8), c.anchorY1 | (c.anchorY2 << 8));
	}

	// CHUImporter.cpp:84–86 — a "guictrl" button authored with frame 0 is an empty
	// slot: upstream returns before touching the resource store. (readResRef
	// uppercases, so this comparison matches upstream's case-insensitive ResRef.)
	// An empty image does NOT early-return here: it falls through to the BAM
	// lookup, which fails and logs "Cannot Load Button Images" (:88–93).
	if (c.image === "GUICTRL" && c.frameUnpressed === 0) return button;
	const bam = services.getAnimationFactory?.(c.image);
	if (!bam) {
		// CHUImporter.cpp:44 sets `ctrl = btn` BEFORE the BAM lookup and :88–93 only
		// logs on failure — the image-less button is still returned, added and
		// registered (IWD2 carries fake BAM ResRefs for some buttons; their scripts
		// must still resolve GetControl(id)). The wording is upstream's, although its
		// "skipping control" means only that the images are skipped (IWE-4).
		Log(
			c.image ? LogLevel.ERROR : LogLevel.MESSAGE, // a spare button names no picture (QUIETLOG-1)
			"CHUImporter",
			"Cannot Load Button Images, skipping control: {} names BAM '{}'",
			location,
			c.image,
		);
		return button;
	}
	const cycle = c.cycle;
	const cycleSize = bam.getCycleSize(cycle); // CHUImporter.cpp:101
	const resetIndex =
		services.hasFeature?.(GFFlags.IGNORE_BUTTON_FRAMES) && (cycleSize === 3 || cycleSize === 4);
	// CHUImporter.cpp:106–108 — the reset overwrites the authored selected/disabled index.
	const selectedIndex = resetIndex ? 2 : c.frameSelected;
	const disabledIndex = resetIndex && cycleSize === 4 ? 3 : c.frameDisabled;
	button.setImage(ButtonImage.Unpressed, bam.getFrame(c.frameUnpressed, cycle)); // :95
	button.setImage(ButtonImage.Pressed, bam.getFrame(c.framePressed, cycle)); // :98
	button.setImage(ButtonImage.Selected, bam.getFrame(selectedIndex, cycle)); // :110
	button.setImage(ButtonImage.Disabled, bam.getFrame(disabledIndex, cycle)); // :112

	// rule-12 port addition (GUI-1, 2026-12-14): GemRB resolves an authored frame index
	// past its cycle to nullptr (AnimationFactory.cpp:44–55), SetImage stores the empty
	// holder and Button::DrawSelf then skips the null image (Button.cpp:141–142 ≡
	// Button.js:405–406) — the button paints nothing and no line says why. The paint law
	// stays upstream's (the nulls are still stored); only the report is ours. The list is
	// exactly upstream's four indices (:95, :98, :110, :112), so this is at most one line
	// per control (rule 21). A cycleSize of 0 means the cycle itself is out of range or
	// empty (AnimationFactory.cpp:45–47, :65–70) — the same message then names that cycle.
	const unpaintable = [
		["unpressed", c.frameUnpressed],
		["pressed", c.framePressed],
		["selected", selectedIndex],
		["disabled", disabledIndex],
	].filter(([, index]) => index >= cycleSize);
	if (unpaintable.length) {
		// An empty cycle is how the files make a button that cannot be seen, and a button that is never off has no
		// picture for it: notes, both (QUIETLOG-1). One that loses its usual face is worth a warning.
		const hurt = cycleSize > 0 && c.frameUnpressed >= cycleSize;
		Log(
			hurt ? LogLevel.WARNING : LogLevel.MESSAGE,
			"CHUImporter",
			"{}: BAM '{}' cycle {} has {} frames; frame index out of range ({}), so those button states paint nothing",
			location,
			c.image,
			cycle,
			cycleSize,
			unpaintable.map(([field, index]) => `${field} ${index}`).join(", "),
		);
	}
	return button;
}

/** GetProgressbar (CHUImporter.cpp:119–167) — a GemRB-specific CHU control. */
function getProgressbar(c, frame, services) {
	const pbar = new Progressbar(frame, c.knobStepsCount ?? 0);
	pbar.setSliderPos(new Point(c.knobX ?? 0, c.knobY ?? 0), new Point(c.capX ?? 0, c.capY ?? 0));

	// MOS1 is the control background (View::SetBackground, :158), MOS2 fills the
	// bar; both lookups are skipped when the BAM ResRef is empty (CHUImporter.cpp:143, :147).
	pbar.setBackground(c.mosFile ? (services.getBackgroundSprite?.(c.mosFile) ?? null) : null);
	const fill = c.mosFile2 ? (services.getBackgroundSprite?.(c.mosFile2) ?? null) : null;
	let cap = null;
	if (c.knobStepsCount) {
		const af = services.getAnimationFactory?.(c.bamFile);
		if (af) {
			// CHUImporter.cpp:153 — cycle & 0xff selects the knob animation.
			pbar.setAnimation(af.getCycle((c.cycle ?? 0) & 0xff));
		} else if (services.getAnimationFactory) {
			Log(
				LogLevel.ERROR,
				"CHUImporter",
				"Couldn't create animationfactory for knob: {}",
				c.bamFile,
			);
		}
	} else {
		// the linear (PST/IWD) bar reuses the BAM slot as the cap MOS (:160)
		cap = services.getBackgroundSprite?.(c.bamFile) ?? null;
	}
	pbar.setImages(fill, cap);
	return pbar;
}

/** GetSlider (CHUImporter.cpp:167–203). */
function getSlider(c, frame, services) {
	const slider = new Slider(
		frame,
		{ x: c.knobX ?? 0, y: c.knobY ?? 0 },
		c.knobJumpWidth,
		c.knobJumpCount,
	);
	// Port deviation (rule 25; SLIDERSPAN-1): a game can say how far apart the steps of its art are
	const step = services.getSliderStep?.(c.background, slider.knobPos.x, slider.knobStepsCount);
	if (step) slider.knobStep = step;
	// CHUImporter.cpp:190 — the background MOS lookup is unconditional.
	slider.setImage(SliderImage.Background, services.getBackgroundSprite?.(c.background) ?? null);
	// :194 — the knob BAM lookup is unconditional too (a miss just resets state).
	const bam = services.getAnimationFactory?.(c.knobImage) ?? null;
	if (bam) {
		// CHUImporter.cpp:194–199 always selects cycle zero.
		slider.setImage(SliderImage.Knob, bam.getFrame(c.frameUngrabbed, 0));
		slider.setImage(SliderImage.GrabbedKnob, bam.getFrame(c.frameGrabbed, 0));
	} else {
		slider.setState(SliderImage.Background);
	}
	return slider;
}

/** GetScrollbar (CHUImporter.cpp:337–373). */
function getScrollbar(c, frame, services) {
	const bam = services.getAnimationFactory?.(c.image);
	if (services.getAnimationFactory && !bam) {
		// Port deviation (owner request, IWDBARS-1): CHUImporter.cpp:347–350 omits the bar.
		// Use all six images of the game's template (GUIClasses.py:15–39) together.
		const template = services.scrollbarTemplate;
		if (template && gameProfile(services).missingBars?.has(c.image.toUpperCase())) {
			Log(LogLevel.WARNING, "CHUImporter", "Missing {}, using the default scrollbar", c.image);
			return new ScrollBar(frame, template.frames);
		}
		Log(LogLevel.ERROR, "CHUImporter", "Unable to create scrollbar, no BAM: {}", c.image);
		return null;
	}
	const { frameUpUnpressed, frameUpPressed, frameDownUnpressed, frameDownPressed } = c;
	let { frameTrough, frameSlider } = c;
	// Port deviation (rule 25; BARFRAMES-1): the knob cannot be the upper arrow; the file left the numbers out.
	if (frameSlider === frameUpUnpressed) {
		const known = services.getBarFrames?.(c.image);
		if (known) ({ trough: frameTrough, slider: frameSlider } = known);
	}
	const frames = bam
		? [
				frameUpUnpressed,
				frameUpPressed,
				frameDownUnpressed,
				frameDownPressed,
				frameTrough,
				frameSlider,
			].map((index) => bam.getFrame(index, c.cycle))
		: [];
	// Without a resource service, keep an inspectable control with its authored references.
	const bar = new ScrollBar(frame, frames);
	bar.setImages({
		bam: c.image,
		cycle: c.cycle,
		upUnpressed: frameUpUnpressed,
		upPressed: frameUpPressed,
		downUnpressed: frameDownUnpressed,
		downPressed: frameDownPressed,
		trough: frameTrough,
		slider: frameSlider,
	});
	// ScrollBar carries no textarea id of its own (ScrollBar.h:32–104): the record's
	// `textareaId` is consumed by getLinkedControl below, which is where upstream resolves
	// the link (CHUImporter.cpp:274–288).
	return bar;
}

/** CHUImporter.cpp:274–288,356–372 reads a word and looks up the existing control. */
function getLinkedControl(window, id, type) {
	if (id == null || (id & 0xffff) === 0xffff) return null;
	const target = window.getControl(id & 0xffff);
	return target?.ControlType === type ? target : null;
}

/**
 * GetWindow dispatch (CHUImporter.cpp:405–475) — instantiate Window controls from a
 * parsed CHU. Services resolve strings, fonts, MOS/BAM sprites and feature flags.
 * services.windowManager owns the window.
 * @param {object} chu parseChu result
 * @param {number} windowIndex
 * @param {object} [services]
 * @returns {import("../../core/GUI/Window.js").Window|null}
 */
export function createWindowFromChu(chu, windowIndex, services = {}, importer = null) {
	const w = chu?.windows?.[windowIndex];
	if (!w) {
		Log(LogLevel.ERROR, "CHUImporter", "{}: missing window index {}", chu?.name, windowIndex);
		return null;
	}
	const factory = importer ?? new GUIFactory();
	if (!importer) {
		factory.winPack = chu.name;
		factory.setWindowManager(services.windowManager ?? new WindowManager());
	}
	const scrollbarTemplate = services.scrollbarTemplate ?? null;
	const win = factory.createWindow(
		w.windowId,
		new Region(w.x, w.y, w.width, w.height),
		scrollbarTemplate,
	);
	if (!win) return null;
	// CHUImporter.cpp:412–420 — attach the MOS through the window's background.
	if (w.backgroundFlag === 1 && w.backgroundMos) {
		win.setBackground(services.getBackgroundSprite?.(w.backgroundMos) ?? null);
	}
	for (let i = 0; i < w.controlCount; i++) {
		const c = chu.controls[w.firstControlIndex + i];
		if (!c) {
			Log(
				LogLevel.ERROR,
				"CHUImporter",
				"{} window {}: missing control slot {}",
				chu.name,
				w.windowId,
				i,
			);
			continue;
		}
		const location = `${chu.name} window ${w.windowId} control ${c.controlId}`;
		const frame = new Region(c.x, c.y, c.width, c.height);
		let ctrl = null;
		let linked = null;
		if (c.type === CHU_CONTROL.BUTTON) {
			ctrl = getButton(c, frame, !w.width, services, location);
		} else if (c.type === CHU_CONTROL.LABEL) {
			// Port deviation (owner request, IWDSCRIPTTITLE-1): CHUImporter.cpp:305–309
			// trusts the label's resource. Leave a corrected or modded font alone.
			const replacement =
				gameProfile(services).labelFonts?.[chu.name.toUpperCase()]?.[
					`${w.windowId}:${c.controlId}`
				];
			const named = replacement?.from === c.font.toUpperCase() ? replacement.to : c.font;
			// Port addition (owner request, PLAINLABEL-1): without the letters of the plain font, the one of the file.
			const plainRef = gameProfile(services).plainFonts?.[named.toUpperCase()];
			const plain = plainRef ? services.getFont?.(plainRef) : null;
			const fontRef = plain ? plainRef : named;
			const font = plain ?? services.getFont?.(fontRef) ?? null;
			const strRef = services.getCaptionRef?.(chu.name, w.windowId, c.controlId) ?? c.textStrRef;
			const authored = services.getString?.(strRef) ?? "";
			// Port deviation (rule 25; LABELCASE-1): the text file of the Enhanced Editions has labels
			// in both cases, often on one page.
			const mixed = labelFeature(GFFlags.HAS_EE_EFFECTS) && !labelFeature(GFFlags.LOWER_LABEL_TEXT);
			const text = mixed ? labelCase(titleCase(authored, services)) : authored;
			ctrl = new Label(frame, font, text);
			ctrl.fontResRef = fontRef.toUpperCase();
			const j = c.justification ?? 0;
			let align = IE_FONT_ALIGN_CENTER;
			if (j & 0x10) align = IE_FONT_ALIGN_RIGHT;
			else if (j & 0x04) {
				// center — nothing to do (CHUImporter.cpp:319–320)
			} else if (j & 0x08) align = IE_FONT_ALIGN_LEFT;
			if (j & 0x20) align |= IE_FONT_ALIGN_TOP;
			else if (j & 0x80) align |= IE_FONT_ALIGN_BOTTOM;
			else align |= IE_FONT_ALIGN_MIDDLE;
			ctrl.setAlignment(align);
			if (j & 1) ctrl.setFlags(LabelFlags.UseColor, BitOp.OR);
			services.placeLabel?.(ctrl, chu.name, w.windowId, c.controlId); // PLANK-1
			// CHUImporter.cpp:299–314 reads the RGB bytes and forces both colors opaque.
			const fg = c.textColour ?? 0;
			const bg = c.backgroundColour ?? 0;
			ctrl.setColors(
				new Color(fg, fg >>> 8, fg >>> 16, 255),
				new Color(bg, bg >>> 8, bg >>> 16, 255),
			);
		} else if (c.type === CHU_CONTROL.SLIDER) {
			ctrl = getSlider(c, frame, services);
		} else if (c.type === CHU_CONTROL.PROGRESSBAR) {
			ctrl = getProgressbar(c, frame, services);
		} else if (c.type === CHU_CONTROL.TEXTEDIT) {
			ctrl = new TextEdit(frame, c.maxLength ?? 32, { x: c.carotX ?? 0, y: c.carotY ?? 0 });
			ctrl.setFont(
				services.getFont?.(pageFontFor(c.font, frame, services) ?? c.font) ??
					services.getFont?.(c.font) ??
					null,
			);
			// CHUImporter.cpp:243–253 — the BAM frame from cursorResRef is the view's
			// cursor override (View::SetCursor), not the text caret; the caret is
			// core->GetCursorSprite() (TextCursorBam) drawn by TextContainer.
			const cursorAnim = c.cursor ? (services.getAnimationFactory?.(c.cursor) ?? null) : null;
			if (c.cursor && !cursorAnim) {
				// Upstream leaves the holder empty; rule 12 names the missing BAM.
				Log(
					LogLevel.WARNING,
					"CHUImporter",
					"GetTextEdit: cursor BAM '{}' has no animation factory",
					c.cursor,
				);
			}
			// CHUImporter.cpp:245 passes curCycle first to the frame-first API.
			const cursor = cursorAnim?.getFrame(c.carotCycle ?? 0, c.carotFrame ?? 0) ?? null;
			ctrl.setCursor(cursor ?? null);
			// CHUImporter.cpp:252–255 wires all three background slots
			ctrl.setBackgroundRef(c.background1 ?? null, TextEditBG.Normal);
			ctrl.setBackgroundRef(c.background2 ?? null, TextEditBG.Editing);
			ctrl.setBackgroundRef(c.background3 ?? null, TextEditBG.Over);
			// TextEdit.cpp:133 gamedata->GetResourceHolder seam for SetBackground(type)
			ctrl.services = services;
			// CHUImporter.cpp:234–258 ignores DefaultString and shows the normal MOS;
			// the ref→sprite resolution is the loader's gamedata seam.
			ctrl.setBackground(services.getBackgroundSprite?.(c.background1) ?? null, TextEditBG.Normal);
		} else if (c.type === CHU_CONTROL.TEXTAREA) {
			// PLAINLABEL-1, as for the labels: IWD:EE's record was in small capitals
			const plainMain =
				pageFontFor(c.fontMain, frame, services) ??
				gameProfile(services).plainFonts?.[c.fontMain?.toUpperCase()];
			ctrl = new TextArea(
				frame,
				(plainMain ? services.getFont?.(plainMain) : null) ??
					services.getFont?.(c.fontMain) ??
					null,
				services.getFont?.(c.fontInitials) ?? null,
				scrollbarTemplate,
			);
			// Port deviation (owner request, rule 25; PLAINSTART-1): no painted letter at the start of a text. Three pages of the
			// Enhanced Editions named one, the others none. The font stays, for the signs in a record.
			if (corrects(services, "PLAINSTART-1")) ctrl.capital = false;
			ctrl.wholeLines = corrects(services, "WHOLELINES-1");
			// CHUImporter.cpp:271–281 reads the bytes into Color and forces opaque alpha.
			for (const [rgb, which] of [
				[c.textColour, COLOR_TYPE.NORMAL],
				[c.initialsColour, COLOR_TYPE.INITIALS],
				[c.backgroundColour, COLOR_TYPE.BACKGROUND],
			]) {
				if (rgb != null) ctrl.setColor(new Color(rgb, rgb >>> 8, rgb >>> 16, 255), which);
			}
			// Port deviation (rule 25; TEXTMARGIN-1): a game can add space between a text and its painted frame
			const inset = services.getTextInset?.(chu.name, w.windowId, c.controlId);
			if (inset) ctrl.setMargins({ ...ctrl.getMargins(), ...inset });
			linked = getLinkedControl(win, c.scrollbarId, CHU_CONTROL.SCROLLBAR);
		} else if (c.type === CHU_CONTROL.SCROLLBAR) {
			// Port deviation (rule 25; BARPLACE-1): a game can move a bar off its painted frame
			const place = services.getBarPlace?.(chu.name, w.windowId, c.controlId);
			if (place) {
				[frame.x, frame.y] = place;
				frame.h = place[2];
			}
			ctrl = getScrollbar(c, frame, services);
			linked = getLinkedControl(win, c.textareaId, CHU_CONTROL.TEXTAREA);
		} else {
			// CHUImporter.cpp:461–462 — upstream's switch default: an unsupported
			// IE_GUI_* type is reported, and no control is created for it.
			Log(LogLevel.ERROR, "CHUImporter", "{}: control type {} is unsupported", location, c.type);
		}
		if (ctrl) {
			// CHUImporter.cpp:359–372 — a linked scrollbar leaves ctrl null in
			// upstream's GetControl switch, so it is NOT added to the window's
			// subview/draw list (the textarea's scrollview owns it); it is only
			// registered as a scripting alias (:372, :464–466).
			if (!(linked && c.type !== CHU_CONTROL.TEXTAREA)) win.addSubviewInFrontOfView(ctrl);
			if (linked) {
				if (c.type === CHU_CONTROL.TEXTAREA) ctrl.setScrollbar(linked);
				else linked.setScrollbar(ctrl);
			}
			// CHUImporter.cpp:466 — every instantiated control is a scripting alias;
			// a linked scrollbar is registered too (CHUImporter.cpp:372) once it is
			// parented into the text area's scroll view, so it resolves under the
			// window's pack.
			registerScriptableControl(ctrl, c.controlId ?? 0);
		}
	}
	// Port addition (QUITBOX-1): the corrections a game makes to a whole window, not to one control.
	services.dressWindow?.(win);
	return win;
}

/** Port addition (owner request; PAGETEXT-1): a text to read is in larger letters where its box has the room for it. */
function pageFontFor(named, frame, services) {
	const page = gameProfile(services).pageFont;
	const fits = page && frame.w >= page.width && frame.h >= page.height;
	return fits && page.from === named?.toUpperCase() ? page.to : null;
}

/**
 * CHUImporter (plugins/CHUImporter/CHUImporter.cpp) — the concrete GUIFactory:
 * holds the currently loaded window pack and instantiates its windows on demand.
 * `services` are the CHUImporter services createWindowFromChu takes (strings,
 * fonts, MOS/BAM lookups, feature flags) plus `getBytes(ref, type)` — the sync
 * GameData::GetResourceStream seam (ResourceManager.cpp:166) — and the
 * `windowManager` that owns the created windows.
 */
export class CHUImporter extends GUIFactory {
	constructor(services = {}) {
		super();
		this.services = services;
		this.chu = null;
		if (services.windowManager) this.setWindowManager(services.windowManager);
	}

	/** LoadWindowPack (CHUImporter.cpp:479–495) — read the pack CHU through the
	 * GameData stream (IE_CHU_CLASS_ID). A ref that is already loaded is a no-op;
	 * a missing or undecodable pack is logged and refused (rule 12). */
	loadWindowPack(ref) {
		// CHUImporter.cpp:481 — ScriptingGroup_t compares with strnicmp.
		if (ref?.toLowerCase() === this.winPack?.toLowerCase() && this.chu) return true;
		const bytes = this.services.getBytes?.(ref, SClassID.IE_CHU_CLASS_ID) ?? null;
		if (!bytes) {
			Log(LogLevel.ERROR, "CHUImporter", "Error: Cannot find {}.chu!", ref);
			return false;
		}
		let chu = null;
		try {
			chu = parseChu(bytes, ref);
		} catch (e) {
			Log(LogLevel.ERROR, "CHUImporter", "Error: Cannot load {}.chu! ({})", ref, e?.message ?? e);
			return false;
		}
		if (!chu) {
			Log(LogLevel.ERROR, "CHUImporter", "Error: Cannot load {}.chu!", ref);
			return false;
		}
		this.chu = chu;
		this.winPack = ref;
		return true;
	}

	/** GetWindowsCount (CHUImporter.cpp:473–476). */
	getWindowsCount() {
		return this.chu?.windows?.length ?? 0;
	}

	/** GetWindow (CHUImporter.cpp:377–475) — scan the loaded pack for the authored
	 * window id, then instantiate it (controls + scripting aliases) in the manager. */
	getWindow(wid) {
		if (!this.chu) {
			Log(LogLevel.ERROR, "CHUImporter", "No data stream to read from, skipping controls");
			return null;
		}
		const index = this.chu.windows.findIndex((w) => w.windowId === wid);
		if (index < 0) return null;
		return createWindowFromChu(this.chu, index, this.services, this);
	}
}
