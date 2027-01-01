// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-16 batch B1 pins (docs/engine/archive/audits/audit-parity-wave16-2026-12-06.md §10): the five live
// laws — the cache budget's delete path, the single speech limb, the five CFGCache options,
// existence sounds, and the item ext header's MeleeAnimation words.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	CacheFileStream,
	cacheByteCount,
	cacheDirectory,
	openCacheFile,
} from "@gemrb-js/formats/core/Streams/FileCache.js";
import { importItem } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";
import { CFGCache, Verbal } from "../src/core/Scriptable/Actor.js";
import { Actor, DSF, defaultTimeStruct, IE, Point } from "../src/index.js";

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

const commit = (name, n) => {
	const s = new CacheFileStream(name);
	s.write(new Uint8Array(n));
	s.close();
};

test("W16-S1-01 deleting straight out of the cache directory releases its bytes", () => {
	cacheDirectory.clear();
	commit("Cache/AR0100.ARE", 1000);
	commit("Cache/AR0200.ARE", 500);
	assert.equal(cacheByteCount(), 1500);
	// what LoadGame (Interface.cpp:2535) and SwapoutArea (:3767–3772) do in boot/Interface
	cacheDirectory.delete("Cache/AR0100.ARE");
	assert.equal(cacheByteCount(), 500, "the deleted entry no longer counts");
	assert.equal(cacheDirectory.delete("Cache/NOPE.ARE"), false);
	assert.equal(cacheByteCount(), 500, "a miss changes nothing");
	// the LRU refresh is a delete + set of the same bytes: net zero
	assert.ok(openCacheFile("Cache/AR0200.ARE"));
	assert.equal(cacheByteCount(), 500);
	// a direct set replacing an entry counts only the new bytes
	cacheDirectory.set("Cache/AR0200.ARE", new Uint8Array(64));
	assert.equal(cacheByteCount(), 64);
	cacheDirectory.clear();
	assert.equal(cacheByteCount(), 0);
});

test("W16-S1-02 DisplayStringWait makes one DisplayStringCore call and no second speech limb", () => {
	const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));
	const sender = new Actor({});
	sender.activate();
	const displayed = [];
	let secondLimb = 0;
	const runtime = {
		matching: { getScriptableFromObject: () => null, game: { gameTime: 10 } },
		timeStruct: defaultTimeStruct(),
		displayString: (t, s, f) => displayed.push([t, s, f]),
		resolveSpeech: () => secondLimb++, // a leftover seam must stay unused
	};
	const action = { int0Parameter: 42, int1Parameter: 0, int2Parameter: 0 };
	handlers.displaystringwait(sender, action, runtime);
	assert.deepEqual(displayed, [[sender, 42, DSF.CONSOLE | DSF.WAIT | DSF.SPEECH | DSF.HEAD]]);
	assert.equal(secondLimb, 0, "Actions.cpp:1780 — the voice plays once, inside DisplayStringCore");
	assert.equal("resolveSpeech" in new ScriptRuntime({}), false, "the runtime carries no such seam");
});

test("W16-S3-01 the five CFGCache options reach the actor's services, live", () => {
	const keys = ["commandSndFreq", "selectionSndFreq", "warCries", "footstepSnds", "critHitShake"];
	const saved = Object.fromEntries(keys.map((k) => [k, CFGCache[k]]));
	try {
		const a = new Actor({});
		for (const k of keys) CFGCache[k] = 2;
		for (const k of keys) assert.equal(a.svc()[k], 2, `${k} is read through svc()`);
		CFGCache.warCries = 0; // UpdateActorConfig after the svc layer was cached
		assert.equal(a.svc().warCries, 0, "a getter, not a snapshot");

		// PlayWarCry (Actor.cpp:3808): with the option on, the BattleCry verbal is tried
		CFGCache.warCries = 1;
		const verbals = [];
		a.verbalConstant = (...args) => {
			verbals.push(args);
			return true;
		};
		a.playWarCry(10);
		assert.equal(verbals.length, 1);
		assert.equal(verbals[0][0], Verbal.BattleCry);
		CFGCache.warCries = 0;
		a.playWarCry(10);
		assert.equal(verbals.length, 1, "Attack Sounds off → no war cry");

		// injected services still win (tests and hosts that override one option)
		assert.equal(new Actor({ warCries: 7 }).svc().warCries, 7);
	} finally {
		Object.assign(CFGCache, saved);
	}
});

function mkExistence(services) {
	const played = [];
	const a = new Actor({
		game: { gameTime: 1000 },
		getStringBlock: () => ({ Sound: "EXIST1" }),
		playSound: (ref) => {
			played.push(ref);
			return { getLengthMs: () => 0 };
		},
		...services,
	});
	a.Pos = new Point(100, 100);
	a.Timers = { nextComment: 600 };
	a.Modified = { ...a.Modified, [IE.IE_EXISTANCEDELAY]: 300 };
	a.persistent = () => false;
	a.immobile = () => false;
	a.getVerbalConstant = () => 1234;
	a.getVisualRange = () => 30;
	return { a, played };
}

test("W16-S3-02 existence sounds use the listener and Core's WithinAudibleRange (Actor.cpp:3914–3938)", () => {
	// listener next to the actor: the real range law (bg2 fixed 28 ft) lets the sound through
	const near = mkExistence({
		hasFeature: () => false,
		getListenerPosition: () => ({ x: 110, y: 105 }),
	});
	near.a.playExistenceSounds();
	assert.deepEqual(near.played, ["EXIST1"]);
	// listener far away: out of range, the timer is re-armed and nothing plays
	const far = mkExistence({
		hasFeature: () => false,
		getListenerPosition: () => ({ x: 5000, y: 5000 }),
	});
	far.a.playExistenceSounds();
	assert.deepEqual(far.played, []);
	assert.ok(far.a.Timers.nextComment > 1000, "re-armed");
	// no listener seam: named, not a silent skip (rule 12)
	const none = mkExistence({ hasFeature: () => false });
	const lines = captureLog(() => none.a.playExistenceSounds());
	assert.deepEqual(none.played, []);
	assert.ok(
		lines.some((l) => /no getListenerPosition seam/.test(l)),
		lines.join("\n"),
	);
});

test("W16-S4-01 the ext header carries its MeleeAnimation words (ITMImporter.cpp:322–324)", () => {
	const item = importItem(
		{
			flags: 0,
			itemType: 0x14,
			weaProf: 89,
			price: 1,
			stackAmount: 1,
			extHeaders: [{ attackType: 1, meleeAnimation: [40, 35, 25], effects: [] }],
		},
		{ name: "SW1H01" },
	);
	assert.deepEqual(item.extHeaders[0].MeleeAnimation, [40, 35, 25]);
});
