// SPDX-License-Identifier: GPL-2.0-or-later
// Batch 63 — Highlightable thieving lock/trap mechanics (round 527).
// Pins DetectTrap/TryBashLock/TryPickLock/TryUnlock/TryDisarm
// (Highlightable.cpp:81–246).
import assert from "node:assert/strict";
import { test } from "node:test";
import { setAudioPlayback } from "../src/core/Interface.js";
import {
	BlitFlags,
	Color,
	DisplayMessage,
	GFFlags,
	HCStrings,
	Highlightable,
	InfoPoint,
	ieStrRef,
	Point,
	Region,
	SFXChannel,
	TRIGGER,
} from "../src/index.js";

function mkH(services = {}) {
	const h = new Highlightable();
	// TryUnlock's HasItemCore needs gameData + checkItemType (GSUtils.cpp), and
	// DetectTrap resolves the detective by global id (Highlightable.cpp:100).
	h.services = {
		roll: (_d, size) => size,
		game: { getActorByGlobalID: () => mkActor() },
		gameData: { getItem: (ref) => ({ resRef: ref }), freeItem: () => {} },
		checkItemType: () => false,
		...services,
	};
	h.Scripts = ["trap"];
	return h;
}

function mkActor(over = {}) {
	return {
		getStat: () => 50,
		getAbilityBonus: () => 0,
		getGlobalID: () => 7,
		faceTarget: () => {},
		luckyRoll: (_d, size, add) => size + add,
		getXPLevel: () => 1,
		InParty: 0,
		inventory: {
			countItems: () => 0,
			hasItem: () => false,
			getSlotCount: () => 0,
			getSlotItem: () => null,
			removeItem: () => {},
			removeItemByRef: () => ({ slot: 0 }),
		},
		...over,
	};
}

function instrumentFeedback(h, extra = {}) {
	const events = [];
	const stringsTable = {
		queryFieldAsStrRef: (i) => 1000 + i,
		queryField: () => "0",
		queryDefault: () => "0",
	};
	const dm = new DisplayMessage({
		loadTable: (name) => (name === "strings" ? stringsTable : null),
		getString: (ref) => `str${ref}`,
		getColor: () => new Color(255, 255, 255, 255),
		hasFeedback: () => true,
		hasFeature: () => false,
		displayMessage: (text) => events.push({ kind: "text", text }),
	});
	const displayMsg = dm.displayMsgAtLocation.bind(dm);
	dm.displayMsgAtLocation = (...args) => {
		events.push({ kind: "msg", idx: args[0], trapped: h.Trapped });
		displayMsg(...args);
	};
	const displayRoll = dm.displayRollStringName.bind(dm);
	dm.displayRollStringName = (...args) => {
		events.push({ kind: "roll", idx: args[0], values: args.slice(3), trapped: h.Trapped });
		displayRoll(...args);
	};
	const addTrigger = h.addTrigger.bind(h);
	h.addTrigger = (entry) => {
		events.push({ kind: "trigger", id: entry.triggerID, trapped: h.Trapped });
		addTrigger(entry);
	};
	h.services = { ...h.services, displaymsg: dm, ...extra };
	return { events, dm };
}

function eventLabel(event) {
	switch (event.kind) {
		case "trigger":
			return `trigger:${event.id}:${Number(event.trapped)}`;
		case "msg":
			return `msg:${event.idx}:${Number(event.trapped)}`;
		case "roll":
			return `roll:${event.idx}:${event.values.join(",")}:${Number(event.trapped)}`;
		case "text":
			return `text:${event.text}`;
		case "sound":
			return `sound:${event.name}`;
		default:
			return event.kind;
	}
}

test("DetectTrap BG search check sets detected (Highlightable.cpp:81–104)", () => {
	const h = mkH();
	h.TrapDetectionDiff = 30;
	h.detectTrap(60, 7); // check = 30 + roll(30) = 60 > 30
	assert.equal(h.TrapDetected, 1);
	// already detected → no-op
	const h2 = mkH();
	h2.TrapDetected = 1;
	h2.TrapDetectionDiff = 0;
	h2.detectTrap(60, 7);
	assert.equal(h2.TrapDetected, 1);
});

test("TryBashLock strength check (Highlightable.cpp:106–137)", () => {
	const h = mkH({ getStrengthBonus: () => 0 });
	assert.equal(h.tryBashLock(mkActor(), 5, "fail"), true, "roll 10 >= 5");
	assert.equal(h.tryBashLock(mkActor(), 100, "fail"), false, "difficulty 100 always fails");
});

test("TryPickLock skill vs difficulty (Highlightable.cpp:139–180)", () => {
	const h = mkH();
	assert.equal(h.tryPickLock(mkActor(), 100, 0, "fail"), false, "difficulty 100");
	assert.equal(h.tryPickLock(mkActor(), 60, 0, "fail"), false, "skill 50 < 60");
	assert.equal(h.tryPickLock(mkActor(), 30, 0, "fail"), true, "skill 50 >= 30");
});

test("TryUnlock key check (Highlightable.cpp:182–224)", () => {
	const h = mkH();
	assert.equal(h.tryUnlock(mkActor()), false, "no key resref");
	h.KeyResRef = "KEY1";
	assert.equal(h.tryUnlock(mkActor()), false, "no key in inventory");
	const withKey = mkActor({
		inventory: {
			countItems: (r) => (r === "KEY1" ? 1 : 0),
			hasItem: (r) => r === "KEY1",
			getSlotCount: () => 0,
			getSlotItem: () => null,
			removeItem: () => {},
			removeItemByRef: () => ({ slot: 0 }),
		},
	});
	assert.equal(h.tryUnlock(withKey), true, "has key");
	assert.equal(h.tryUnlock(withKey, true), true, "remove key");
});

test("TryDisarm success removes trap, fail triggers it (Highlightable.cpp:226–246)", () => {
	const h = mkH();
	h.Trapped = 1;
	h.TrapDetected = 1;
	h.TrapRemovalDiff = 30;
	h.tryDisarm(mkActor()); // check = 25 + roll(25) = 50 > 30
	assert.equal(h.Trapped, 0, "disarmed");
	// fail path
	const h2 = mkH();
	h2.Trapped = 1;
	h2.TrapDetected = 1;
	h2.TrapRemovalDiff = 100;
	h2.trapResets = () => false; // subclass hook (Door/Container/InfoPoint)
	h2.tryDisarm(mkActor()); // 50 < 100 → failed disarm triggers the trap
	assert.equal(h2.Trapped, 0, "failed disarm triggers the trap (clears it)");
});

test("THS-1: classic locks reject a stored negative lockpicking skill (Highlightable.cpp:182–197)", () => {
	const h = mkH();
	const { events } = instrumentFeedback(h);
	assert.equal(h.tryPickLock(mkActor({ getStat: () => 0xfffffffd }), 30, 0), false);
	assert.ok(events.some((e) => e.kind === "trigger" && e.id === TRIGGER.picklockfailed));
});

test("THS-1: classic disarming rolls with signed skill and can spring the trap (Highlightable.cpp:274–315)", () => {
	const rolls = [];
	const h = mkH({
		roll: (_dice, size) => {
			rolls.push(size);
			return 0;
		},
	});
	const { events } = instrumentFeedback(h);
	h.Trapped = 1;
	h.TrapDetected = 1;
	h.TrapRemovalDiff = 30;
	const sprung = [];
	h.triggerTrap = (...args) => sprung.push(args);
	h.tryDisarm(mkActor({ getStat: () => 0xfffffffd }));
	assert.deepEqual(rolls, [-1]);
	assert.deepEqual(sprung, [[-1, 7]]);
	assert.ok(events.some((e) => e.kind === "trigger" && e.id === TRIGGER.disarmfailed));
});

test("InfoPoint Reset re-evaluates use-point flag (InfoPoint.cpp:42–45)", () => {
	let mode = GFFlags.USEPOINT_400;
	const ip = new InfoPoint({ hasFeature: (f) => f === mode });
	assert.equal(ip.usePointFlag, 1024, "_TRAP_USEPOINT");
	mode = GFFlags.USEPOINT_200;
	ip.reset();
	assert.equal(ip.usePointFlag, 512, "_TRAVEL_NONPC after reset");
});

test("Highlightable::DetectTrap resolves the HCString and reports after detection", () => {
	const h = mkH();
	const actor = mkActor();
	const { events } = instrumentFeedback(h, {
		game: { getActorByGlobalID: () => actor },
		autopauseTrap: () => events.push({ kind: "autopause" }),
	});
	// PlayDefaultSound(DS_FOUNDSECRET, SFXChannel::Hits) (Highlightable.cpp:265)
	setAudioPlayback({ playDefaultSound: (ds) => ds === 10 && events.push({ kind: "found" }) });
	h.Trapped = 1;
	h.TrapDetectionDiff = 30;

	h.detectTrap(60, actor.getGlobalID());

	assert.equal(h.TrapDetected, 1);
	assert.deepEqual(events.map(eventLabel), [
		"found",
		"autopause",
		`trigger:${TRIGGER.detected}:1`,
		`msg:${HCStrings.TrapFound}:1`,
		`text:str${1000 + HCStrings.TrapFound}`,
	]);
	setAudioPlayback(null);
});

test("Highlightable::TryPickLock uses numeric HCStrings in upstream call order", () => {
	const h = mkH();
	const actor = mkActor();
	const { events } = instrumentFeedback(h, {
		resetTargetMode: () => events.push({ kind: "reset" }),
		getXPBonus: (name, level) => {
			events.push({ kind: "xpbonus", name, level });
			return 25;
		},
		game: {
			shareXP: (xp, divide) => events.push({ kind: "share", xp, divide }),
		},
	});

	// PlayDefaultSound(DS_PICKFAIL, SFXChannel::Hits) (Highlightable.cpp:198) — the port
	// used to hand the macro NAME to the resref-shaped playSound seam (w9-SCRIPTABLE-8).
	setAudioPlayback({
		playDefaultSound: (ds, channel) => events.push({ kind: "sound", name: ds, channel }),
	});
	assert.equal(h.tryPickLock(actor, 60, 0, HCStrings.ContNotpickable), false);
	assert.deepEqual(events.map(eventLabel), [
		`msg:${HCStrings.LockpickFailed}:0`,
		`text:str${1000 + HCStrings.LockpickFailed}`,
		`trigger:${TRIGGER.picklockfailed}:0`,
		"sound:12",
	]);
	assert.deepEqual(events.at(-1), { kind: "sound", name: 12, channel: SFXChannel.HITS });

	events.length = 0;
	assert.equal(h.tryPickLock(actor, 30, 0, HCStrings.ContNotpickable), true);
	assert.deepEqual(events.map(eventLabel), [
		"reset",
		`msg:${HCStrings.LockpickDone}:0`,
		`text:str${1000 + HCStrings.LockpickDone}`,
		"sound:11",
		`trigger:${TRIGGER.unlocked}:0`,
		"xpbonus",
		"share",
	]);
});

test("Highlightable::TryBashLock preserves the unsigned 3ED roll", () => {
	const h = mkH();
	const actor = mkActor({ getAbilityBonus: () => -5 });
	const rolls = [];
	const messages = [];
	h.services = {
		...h.services,
		hasFeature: (flag) => flag === GFFlags.RULES_3ED,
		roll: () => 1,
		displaymsg: {
			displayRollStringName: (...args) => rolls.push(args),
			displayMsgAtLocation: (...args) => messages.push(args),
		},
	};

	assert.equal(h.tryBashLock(actor, 12, HCStrings.ContBashFail), true);
	assert.equal(rolls[0][3], 4294967292);
	assert.equal(h.tryBashLock(actor, 100, HCStrings.ContBashFail), false);
	assert.equal(messages[0][0], HCStrings.ContBashFail);
});

test("Highlightable::TryDisarm emits 3ED roll feedback inside the success branch", () => {
	const h = mkH();
	const actor = mkActor({ getSkill: () => 5, getAbilityBonus: () => 2 });
	h.trapResets = () => false;
	h.Trapped = 1;
	h.TrapDetected = 1;
	h.TrapRemovalDiff = 35;
	const { events } = instrumentFeedback(h, {
		hasFeature: (flag) => flag === GFFlags.RULES_3ED,
		roll: () => 10,
		getXPBonus: (name, level) => {
			events.push({ kind: "xpbonus", name, level });
			return 30;
		},
		game: {
			shareXP: (xp, divide) => events.push({ kind: "share", xp, divide }),
		},
		resetTargetMode: () => events.push({ kind: "reset" }),
	});
	setAudioPlayback({
		playDefaultSound: (ds, channel) => events.push({ kind: "sound", name: ds, channel }),
	});

	h.tryDisarm(actor);

	assert.equal(h.Trapped, 0);
	assert.deepEqual(events.map(eventLabel), [
		`trigger:${TRIGGER.disarmed}:1`,
		`roll:${ieStrRef.ROLL6}:10,3,2,15:0`,
		`msg:${HCStrings.DisarmDone}:0`,
		`text:str${1000 + HCStrings.DisarmDone}`,
		"xpbonus",
		"share",
		"reset",
		"sound:13",
	]);
	assert.deepEqual(events.at(-1), { kind: "sound", name: 13, channel: SFXChannel.HITS });
	setAudioPlayback(null);
});

test("Highlightable::TryDisarm failure triggers the trap after branch-local feedback", () => {
	const h = mkH();
	const actor = mkActor({ getSkill: () => 5, getAbilityBonus: () => 2 });
	h.trapResets = () => false;
	h.Trapped = 1;
	h.TrapDetected = 1;
	h.TrapRemovalDiff = 70;
	const { events } = instrumentFeedback(h, {
		hasFeature: (flag) => flag === GFFlags.RULES_3ED,
		roll: () => 10,
	});

	h.tryDisarm(actor);

	assert.equal(h.Trapped, 0);
	assert.deepEqual(events.map(eventLabel), [
		`trigger:${TRIGGER.disarmfailed}:1`,
		`roll:${ieStrRef.ROLL6}:10,3,2,20:1`,
		`msg:${HCStrings.DisarmFail}:1`,
		`text:str${1000 + HCStrings.DisarmFail}`,
		`trigger:${TRIGGER.entered}:0`,
		`trigger:${TRIGGER.traptriggered}:0`,
	]);
});

test("Highlightable::TryUnlock searches all party members and removes their key", () => {
	const h = mkH();
	const actor = mkActor({ InParty: 1 });
	const keyed = mkActor();
	const empty = mkActor();
	let removed;
	keyed.inventory.hasItem = (ref) => ref === "KEY1";
	keyed.inventory.removeItemByRef = (...args) => {
		removed = args;
		return { slot: 0 };
	};
	h.services = {
		...h.services,
		game: {
			getPartySize: () => 2,
			findPC: (idx) => (idx === 1 ? empty : keyed),
		},
	};
	h.KeyResRef = "KEY1";

	assert.equal(h.tryUnlock(actor, true), true);
	assert.deepEqual(removed, ["KEY1", 0, 0]);
});

test("Highlightable::TryUnlock removes a key found inside a party member's bag", () => {
	const h = mkH();
	const actor = mkActor();
	const removed = [];
	const saved = [];
	const store = {
		findItem: () => 0,
		removeItemByName: (...args) => removed.push(args),
	};
	actor.inventory.getSlotCount = () => 1;
	actor.inventory.getSlotItem = () => ({ ItemResRef: "BAG" });
	actor.inventory.removeItemByRef = () => ({ slot: -1 });
	h.services = {
		...h.services,
		gameData: {
			getItem: (ref) => ({ resRef: ref }),
			freeItem: () => {},
			getStore: (ref) => {
				assert.equal(ref, "BAG");
				return store;
			},
			saveStore: (value) => saved.push(value),
		},
		checkItemType: () => true,
	};
	h.KeyResRef = "KEY1";

	assert.equal(h.tryUnlock(actor, true), true);
	assert.deepEqual(removed, [["KEY1", 0]]);
	assert.deepEqual(saved, [store]);
});

test("Highlightable::DrawOutline follows the BG2, outline-only and PST feature branches", () => {
	function callsFor(features, lineOnly = false) {
		const calls = [];
		const h = mkH({
			hasFeature: (flag) => features.includes(flag),
			videoDriver: { drawPolygon: (...args) => calls.push(args) },
		});
		h.outline = { BBox: new Region(10, 20, 30, 40) };
		h.lineOnly = lineOnly;
		h.drawOutline(new Point(2, 3));
		return calls;
	}

	const line = callsFor([], true);
	assert.equal(line.length, 1, "REGIONLINE-1");
	assert.equal(line[0][3], false);

	const bg2 = callsFor([]);
	assert.equal(bg2.length, 2);
	assert.deepEqual(bg2[0][1], new Point(8, 17));
	assert.equal(bg2[0][3], true);
	assert.equal(bg2[0][4], BlitFlags.HALFTRANS | BlitFlags.BLENDED);
	assert.equal(bg2[1][3], false);
	assert.equal(bg2[1][4] ?? 0, 0);

	const outlineOnly = callsFor([GFFlags.HIGHLIGHT_OUTLINE_ONLY]);
	assert.equal(outlineOnly.length, 1);
	assert.equal(outlineOnly[0][3], false);

	const pst = callsFor([GFFlags.PST_STATE_FLAGS]);
	assert.equal(pst.length, 1);
	assert.equal(pst[0][3], true);
	assert.equal(pst[0][4], BlitFlags.HALFTRANS | BlitFlags.MOD);
});

test("Highlightable accessors preserve the cursor mask and original name", () => {
	const h = mkH();
	h.OriginalName = "old name";
	h.setCursor(0x1ff);
	assert.equal(h.getOriginalName(), "old name");
	assert.equal(h.Cursor, 0xff);
});
