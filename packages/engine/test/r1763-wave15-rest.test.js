// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-15 batches B2–B7 (the rows left after r1759b–r1762) — docs/engine/audit-code-review-wave15-2026-12-06.md.
// Each case pins one row's law against the GemRB line it cites; the host-side rows (W15-11…14)
// are pinned in apps/game/host-input-law.test.js, the node adapter row (W15-08) in
// platform-node/test/filesystem-write.test.js, the map rows (W15-09/10) in map-stencil.test.js.

import assert from "node:assert/strict";
import test from "node:test";
import { readSoundBytesSync, readSpeechBytes } from "../src/boot.js";
import { PlaybackHandle } from "../src/core/Audio/Playback.js";
import { DebugMode, setDebugMode } from "../src/core/Debug.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { blitGlyphToCanvas } from "../src/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "../src/core/globals.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { MoviePlayer } from "../src/core/MoviePlayer.js";
import { Point, Size } from "../src/core/Region.js";
import * as DoorModel from "../src/core/Scriptable/Door.js";
import { TileMap } from "../src/core/TileMap.js";
import {
	Actor,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	makeEffectDesc,
	OpcodeRegistry,
} from "../src/index.js";
import * as AreFormat from "../src/plugins/AREImporter/AREFormat.js";
import { installPythonBindings } from "../src/plugins/GUIScript/GUIScript.js";

/** Run `fn` with every log line captured as "owner message". */
function captureLog(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	const previous = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
		setMainLogLevel(previous);
	}
	return lines;
}

// --- B2 -----------------------------------------------------------------------------------

test("W15-07: an alias whose seam the facade lacks is logged, not a silent undefined", () => {
	const svc = installPythonBindings({ playSound: (ref) => `played ${ref}` });
	let answer;
	const lines = captureLog(() => {
		assert.equal(svc.PlaySound("X"), "played X", "a resolved alias forwards its arguments");
		answer = svc.SetVar("A", 1); // setVar is absent from this facade
	});
	assert.equal(answer, undefined);
	assert.equal(
		lines.filter((l) => l.includes("SetVar") && l.includes("'setVar'")).length,
		1,
		lines.join(" | "),
	);
});

// --- B3 (engine half) -----------------------------------------------------------------------

test("W15-12: GameControl reads EdgeScrollOffset from the config seam on every move", () => {
	const services = {
		edgeScrollOffset: 5,
		getMouseScrollSpeed: () => 20,
		setMoveViewPort: () => {},
	};
	const gc = new GameControl(null, services);
	gc.frame = { x: 0, y: 0, w: 640, h: 480 };
	gc.window = { isDisabled: () => false };
	assert.equal(gc.edgeScrollOffset, 5);
	assert.equal(gc.onGlobalMouseMove({ x: 2, y: 200 }), true, "inside the 5-px band → scroll");
	// GameControl.cpp:1683 reads core->config.EdgeScrollOffset each time: a config change after
	// construction applies at once (the host's interim "no edge scroll" writes the config).
	services.edgeScrollOffset = -1e7;
	assert.equal(gc.edgeScrollOffset, -1e7);
	gc.onGlobalMouseMove({ x: 2, y: 200 });
	assert.deepEqual(
		[gc.vpVector.x, gc.vpVector.y],
		[0, 0],
		"a negative offset grows the mask: no scroll",
	);
});

// --- B4 -----------------------------------------------------------------------------------

test("W15-17: PST's 532-byte automap notes are refused with a line, never misread as BG2 records", () => {
	const entities = {
		actors: [],
		infoPoints: [],
		spawns: [],
		entrances: [],
		containers: [],
		doors: [],
		items: [],
		vertices: [],
		animations: [],
		ambients: [],
		notes: [{ point: { x: 1, y: 2 }, strref: 7, location: 1, color: 0 }],
		variables: [],
		traps: [],
		tiles: [],
		songs: {},
		restHeader: null,
	};
	// writer: AUTOMAP_INI drops the notes with a warning (AREImporter.cpp:1796, :2376–2399)
	let out;
	const writeLines = captureLog(() => {
		out = AreFormat.serializeAre({
			name: "PSTAREA",
			wedResRef: "WED",
			entities,
			hasAutomapIni: true,
		});
	});
	assert.equal(
		writeLines.filter((l) => l.includes("not written")).length,
		1,
		writeLines.join(" | "),
	);
	const pst = AreFormat.parseAre(
		{ name: "PSTAREA", bytes: out },
		{ hasFeature: (f) => f === GFFlags.AUTOMAP_INI },
	);
	assert.equal(pst.noteCount, 0, "no BG2-shaped note records in a PST file");

	// reader: a BG2-written area read with AUTOMAP_INI reports the skip instead of decoding
	const bg2 = AreFormat.serializeAre({ name: "BG2AREA", wedResRef: "WED", entities });
	const header = AreFormat.parseAre({ name: "BG2AREA", bytes: bg2 });
	assert.equal(header.noteCount, 1);
	let parsed;
	const readLines = captureLog(() => {
		parsed = AreFormat.parseAreEntities(bg2, header, {
			hasFeature: (f) => f === GFFlags.AUTOMAP_INI,
		});
	});
	assert.deepEqual(parsed.notes, []);
	assert.equal(readLines.filter((l) => l.includes("skipped")).length, 1, readLines.join(" | "));
	// …and the BG2 path still decodes it
	assert.equal(AreFormat.parseAreEntities(bg2, header).notes.length, 1);
});

test("W15-18: the PST spwi102 pool runs the complete RemoveAllEffects(ResRef), undo walk included", () => {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([makeEffectDesc("ACVsDamageTypeModifier", () => FX_RESULT.APPLIED)]);
	registry.init({ 42: "ACVsDamageTypeModifier" });
	const asked = [];
	const queue = new EffectQueue({
		resolveEffect: (ref) => registry.resolveEffect(ref),
		getSpell: (ref) => {
			asked.push(ref);
			return null; // EffectQueue.cpp:1436 — no spell, nothing to undo
		},
	});
	queue.addEffect(
		Object.assign(new Effect(), {
			Opcode: 42,
			SourceRef: "spwi102",
			Parameter2: 0xffffffff,
			Parameter3: 2,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
		}),
	);
	const a = new Actor({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	a.fxqueue = queue;
	queue.Owner = a;
	a.modifyDamage(null, 10, 0);
	assert.equal(queue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.deepEqual(asked, ["spwi102"], "the second half (gamedata->GetSpell, :1436) ran");
	assert.equal(typeof queue.removeAllEffectsOfSpell, "undefined", "one implementation only");
});

test("W15-31: AREFormat's restated Door.h flags equal the Door model's (door-flag-parity)", () => {
	for (const name of [
		"DOOR_TRANSPARENT",
		"DOOR_KEY",
		"DOOR_SLIDE",
		"DOOR_USEUPKEY",
		"DOOR_LOCKEDINFOTEXT",
		"DOOR_WARNINGINFOTEXT",
	]) {
		assert.equal(AreFormat[name], DoorModel[name], name);
	}
});

test("W15-34: AddInfoPoint's third argument is the outline whose BBox the point takes (TileMap.cpp:263–266)", () => {
	const tm = new TileMap({});
	const outline = { BBox: { x: 1, y: 2, w: 3, h: 4 } };
	const ip = tm.addInfoPoint("TRAP1", 1, outline);
	assert.equal(ip.outline, outline);
	assert.equal(ip.BBox, outline.BBox);
});

// --- B5 -----------------------------------------------------------------------------------

class OneFrame extends MoviePlayer {
	constructor(services) {
		super(services);
		this.frames = 0;
	}
	decodeFrame() {
		this.frames++;
		return this.frames < 50; // the driver, not the decoder, must end the loop
	}
}

test("W15-19: the movie loop continues only on SwapBuffers(0) == GEM_OK (MoviePlayer.cpp:91)", () => {
	for (const [answer, frames] of [
		[-1, 1], // GEM_ERROR: a quit from PollEvents
		[undefined, 1], // a driver that answers nothing
		[true, 1], // not GEM_OK either
	]) {
		const mp = new OneFrame({ video: { drawingBuffer: {}, swapBuffers: () => answer } });
		mp.play({});
		assert.equal(mp.frames, frames, `swap answered ${answer}`);
	}
	let n = 0;
	const ok = new OneFrame({ video: { drawingBuffer: {}, swapBuffers: () => (++n < 3 ? 0 : -1) } });
	ok.play({});
	assert.equal(ok.frames, 3, "GEM_OK keeps playing until the driver errors");
});

test("W15-21: sounds are looked up through every SoundMgr type, in registration order", async () => {
	const seen = [];
	const scheduler = {
		getBytesSync(ref, type) {
			seen.push(type);
			return type === 4095 /* acm */ ? null : type === 7 /* ogg */ ? Uint8Array.of(1) : null;
		},
		async getBytes(ref, type) {
			return this.getBytesSync(ref, type);
		},
	};
	const warnings = [];
	const logger = { warning: (...args) => warnings.push(args) };
	assert.deepEqual(
		[...readSoundBytesSync(scheduler, "OGGONLY", logger)],
		[1],
		"an .ogg-only sound is found",
	);
	assert.deepEqual(seen, [4095, 4, 7], "acm, wav, ogg (ACMReader.cpp:130–131, OGGReader.cpp:163)");
	assert.equal(warnings.length, 0);

	const none = { getBytesSync: () => null };
	assert.equal(readSoundBytesSync(none, "NOPE", logger), null);
	assert.equal(warnings.length, 1);
	assert.equal(warnings[0][3], "NOPE.acm NOPE.wav NOPE.ogg", "the miss names every file tried");

	seen.length = 0;
	assert.deepEqual(
		[...(await readSpeechBytes(scheduler, "OGGSPK", null))],
		[1],
		"speech walks the same list",
	);
});

test("W15-22: BlitGlyphToCanvas' top clip is upstream's, both limbs (Font.cpp:32–37)", () => {
	const glyph = (w, h) => ({
		size: new Size(w, h),
		pos: new Point(0, 0),
		pitch: w,
		bytesPerPx: 4,
		pixels: Uint8Array.from({ length: w * h * 4 }, (_, i) => (i >> 2) + 1),
	});
	// 1 px wide: the pixel offset equals the row offset — row 0 is clipped, rows 1–2 land
	const thin = new Uint8Array(4 * 4 * 4);
	blitGlyphToCanvas(glyph(1, 3), new Point(0, -1), thin, new Size(4, 4));
	assert.equal(thin[0], 2, "first drawn pixel is source row 1");
	assert.equal(thin[4 * 4], 3, "then source row 2");
	assert.equal(thin[2 * 4 * 4], 0, "only two rows remain");
	// 2 px wide: offset = 1·w = 2 pixels, and the HEIGHT shrinks by 2 as well → 1 row drawn
	const wide = new Uint8Array(4 * 4 * 4);
	blitGlyphToCanvas(glyph(2, 3), new Point(0, -1), wide, new Size(4, 4));
	assert.equal(wide[0], 3, "src advanced by -y·w pixels");
	assert.equal(wide[4 * 4], 0, "srcSize.h -= offset leaves a single row");
});

test("W15-23: TakeItemListPartyNum grants the default item through a BLANK action (Actions.cpp:4850–4853)", () => {
	const entry = actionLinksBatch.find(([n]) => n === "createitem");
	const take = actionLinksBatch.find(([n]) => n === "takeitemlistpartynum")[1];
	const original = entry[1];
	const granted = [];
	entry[1] = (_sender, action) => granted.push(action);
	try {
		const runtime = {
			gameData: { loadTable: () => ({ getRowCount: () => 0, queryDefault: () => "DEFITEM" }) },
			matching: { game: { getPartySize: () => 0, getPC: () => null } },
		};
		const caller = {
			int0Parameter: 1,
			int1Parameter: 9,
			objects: [null, { objectFilters: [21] }, null],
		};
		caller.resref0Parameter = "LIST";
		take({}, caller, runtime);
	} finally {
		entry[1] = original;
	}
	assert.equal(granted.length, 1);
	assert.equal(granted[0].resref0Parameter, "DEFITEM");
	assert.equal(granted[0].int0Parameter, 0, "the caller's count does not leak into CreateItem");
	assert.equal(granted[0].int1Parameter, 0);
	assert.equal(granted[0].objects[1], null, "no target object: CreateItem gives to the Sender");
});

test("W15-24: Trigger::Evaluate traces each trigger under DebugMode::TRIGGERS (GameScript.cpp:2084)", () => {
	const runtime = new ScriptRuntime({
		triggers: [() => 1],
		getTriggerName: (id) => (id === 0 ? "True" : ""),
	});
	const sender = { getScriptName: () => "IMOEN", getName: () => "Imoen" };
	const quiet = captureLog(() => runtime.evaluateTrigger({ triggerID: 0, flags: 0 }, sender));
	assert.equal(
		quiet.filter((l) => l.includes("Executing trigger")).length,
		0,
		"off without the debug bit",
	);
	setDebugMode(DebugMode.TRIGGERS, BitOp.OR);
	try {
		const traced = captureLog(() => runtime.evaluateTrigger({ triggerID: 0, flags: 0 }, sender));
		assert.ok(
			traced.some((l) => l.includes("Executing trigger code: 0x0 True (Sender: IMOEN / Imoen)")),
			traced.join(" | "),
		);
	} finally {
		setDebugMode(DebugMode.TRIGGERS, BitOp.NAND);
	}
});

// --- ledger row re-pointed by W15-33 (its r1488 file was deleted in r1698) -------------------

test("PlaybackHandle::IsPlaying asks the source, and a handle without one is idle (Playback.cpp:26–33)", () => {
	assert.equal(new PlaybackHandle({ hasFinishedPlaying: () => false }, 0, 0).isPlaying(), true);
	assert.equal(new PlaybackHandle({ hasFinishedPlaying: () => true }, 0, 0).isPlaying(), false);
	assert.equal(new PlaybackHandle(null, 0, 0).isPlaying(), false);
});
