// r1533 — verify UseItem (ActionLinks.js) against upstream Actions.cpp:6820–6921:
// the 4 signatures (resref[+slot] vs slot), the invisible-target branch with
// release + targetunreachable trigger + NoSeeNoCast + Autopause(NOTARGET) (:6875–6881 —
// the autopause line has NO InParty gate here, unlike GSUtils.cpp:2227), the
// TARGET_DEAD header law (:6891–6903), the GetItemDistance/MoveNearerTo range gate
// (:6907–6911), and the aura-pollution early return WITHOUT release (:6916–6918).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE_ITEM } from "@gemrb-js/formats/core/Item.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { resolveItemName } from "../src/core/GameScript/GSUtils.js";
import { AUTOPAUSE } from "../src/core/Interface.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { IF, TRIGGER } from "../src/core/Scriptable/Scriptable.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { GameData, Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	pointParameter: new Point(0, 0),
	objects: [],
	...o,
});

const AREA = { getScriptRef: () => "AR0001" };

function mkSender(over = {}) {
	const calls = { released: 0, triggers: [], used: [], walked: [], exits: [] };
	return {
		Type: ST_ACTOR,
		Pos: new Point(0, 0),
		Destination: new Point(9999, 9999),
		InParty: 1,
		getGlobalID: () => "SELF",
		getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
		getStat: () => 0,
		validTarget: () => true,
		isInvisibleTo: () => false,
		inventory: {
			findItem: (res, flags, skip = 0) => (skip === 0 ? 5 : 7), // :6845–6849 skip-loop lands on int0 slot
			getSlotItem: (slot) => ({ ItemResRef: "ITEM1" }),
		},
		releaseCurrentAction() {
			calls.released++;
		},
		addTrigger(t) {
			calls.triggers.push(t);
		},
		useItem(...a) {
			calls.used.push(a);
		},
		auraPolluted: () => false,
		circleSize2Radius: () => 2,
		getCurrentArea: () => AREA,
		useExit(id) {
			calls.exits.push(id);
		},
		inMove: () => false,
		walkTo(p, f, d) {
			calls.walked.push([p, f, d]);
		},
		_calls: calls,
		...over,
	};
}

function mkTarget(over = {}) {
	return {
		Type: ST_ACTOR,
		Pos: new Point(30, 0), // personalDistance = 30 - 2*4 - 2*4 = 14 px
		InParty: 1,
		getGlobalID: () => "TAR1",
		getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
		getStat: (id) => (id === IE.IE_AVATARREMOVAL ? 0 : 0),
		validTarget: () => true,
		isInvisibleTo: () => false,
		circleSize2Radius: () => 2,
		getCurrentArea: () => AREA,
		...over,
	};
}

// item: headers by index, casting distance in feet, Flags
function mkGameData({ headers = { 0: { Target: 1 } }, feet = 2, flags = 0 } = {}) {
	const item = {
		Flags: flags,
		getExtHeader: (hdr) => headers[hdr],
		getCastingDistance: () => feet, // 2 ft → feet2Pixels(2, angle) = 32 px > 14 → in range
	};
	return {
		getItem: (res, silent) => (res === "ITEM1" ? item : null),
		freeItem() {},
	};
}

function rt({ tar, gameData }) {
	const rec = { paused: [], msgs: [] };
	return {
		rec,
		matching: {
			getStoredActorFromObject: () => tar,
			game: { services: { gameData } },
		},
		gameData,
		autopause: (reason, who) => rec.paused.push([reason, who]),
		displaymsg: { displayConstantStringName: (...a) => rec.msgs.push(a) },
		log() {},
	};
}

test("r1533: UseItem 4 signatures — resref/slot/header/flags decode (:6842–6864)", () => {
	// UseItem(S,O): resref only → findItem(res, UNDROPPABLE), header=int0=0, flags=int1
	let sender = mkSender();
	const tar = mkTarget();
	const gameData = mkGameData();
	h.useitem(sender, act({ resref0Parameter: "ITEM1", int1Parameter: 4 }), rt({ tar, gameData }));
	assert.deepEqual(
		sender._calls.used,
		[[5, 0, tar, 4]],
		"resref sig: slot from findItem, header=int0, flags=int1",
	);
	assert.equal(sender._calls.released, 1, "release before UseItem (:6920)");

	// UseItemAbility: resref + int0 slot → skip-loop until Slot==int0, header=int0, flags=int1
	sender = mkSender();
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1", int0Parameter: 7, int1Parameter: 2 }),
		rt({ tar, gameData: mkGameData({ headers: { 0: { Target: 1 }, 7: { Target: 1 } } }) }),
	);
	assert.deepEqual(
		sender._calls.used,
		[[7, 7, tar, 2]],
		"resref+slot sig: findItem skip loop lands on int0 (:6846–6849)",
	);

	// UseItemSlot: no resref → Slot=int0, header=int1, flags=int2
	sender = mkSender();
	h.useitem(
		sender,
		act({ int0Parameter: 3, int1Parameter: 1, int2Parameter: 8 }),
		rt({ tar, gameData: mkGameData({ headers: { 1: { Target: 1 } } }) }),
	);
	assert.deepEqual(
		sender._calls.used,
		[[3, 1, tar, 8]],
		"slot sig: Slot=int0, header=int1, flags=int2 (:6856–6860)",
	);

	// Slot == -1 → release, no use
	sender = mkSender({ inventory: { findItem: () => -1, getSlotItem: () => null } });
	h.useitem(sender, act({ resref0Parameter: "ITEM1" }), rt({ tar, gameData }));
	assert.equal(sender._calls.released, 1);
	assert.equal(sender._calls.used.length, 0);

	// non-actor sender / null target → release only
	sender = mkSender();
	h.useitem(
		{
			Type: 99,
			releaseCurrentAction() {
				this.released = (this.released || 0) + 1;
			},
		},
		act({}),
		rt({ tar, gameData }),
	);
	sender = mkSender();
	h.useitem(sender, act({ resref0Parameter: "ITEM1" }), rt({ tar: null, gameData }));
	assert.equal(sender._calls.released, 1);
	assert.equal(sender._calls.used.length, 0);
});

test("r1533: invisible target — release + targetunreachable + NoSeeNoCast + Autopause NOTARGET (:6875–6881)", () => {
	const sender = mkSender();
	const tar = mkTarget({ isInvisibleTo: () => true });
	const gameData = mkGameData({ flags: 0 }); // no IE_ITEM.NO_INVIS
	const r = rt({ tar, gameData });
	h.useitem(sender, act({ resref0Parameter: "ITEM1" }), r);
	assert.equal(sender._calls.released, 1, "release (:6875)");
	assert.equal(sender._calls.used.length, 0, "no UseItem");
	assert.equal(sender._calls.triggers.length, 1);
	assert.equal(sender._calls.triggers[0].triggerID, TRIGGER.targetunreachable);
	assert.equal(sender._calls.triggers[0].param1, "TAR1");
	assert.equal(r.rec.msgs.length, 1);
	assert.equal(r.rec.msgs[0][0], HCStrings.NoSeeNoCast, "NoSeeNoCast (:6877)");
	assert.equal(r.rec.msgs[0][1], GUIColors.RED);
	assert.equal(r.rec.msgs[0][2], sender);
	assert.deepEqual(r.rec.paused, [[AUTOPAUSE.NOTARGET, sender]]);
	sender.InParty = 0;
	h.useitem(sender, act({ resref0Parameter: "ITEM1" }), r);
	assert.equal(r.rec.paused.length, 1, "TARGETPAUSE-1: not for a stranger; :6878 has no such gate");

	// item WITH NO_INVIS skips the branch entirely
	const s2 = mkSender();
	const r2 = rt({ tar, gameData: mkGameData({ flags: IE_ITEM.NO_INVIS }) });
	h.useitem(s2, act({ resref0Parameter: "ITEM1" }), r2);
	assert.equal(s2._calls.used.length, 1, "NO_INVIS item → no invis check");
	assert.equal(r2.rec.paused.length, 0);

	// self-target (sender === tar) also skips the check
	const s3 = mkSender();
	const r3 = rt({ tar: s3, gameData });
	h.useitem(s3, act({ resref0Parameter: "ITEM1" }), r3);
	assert.equal(s3._calls.used.length, 1);
	assert.equal(r3.rec.paused.length, 0);
});

test("r1533: TARGET_DEAD header law (:6891–6903) vs non-dead removed/inactive gate (:6905–6910)", () => {
	const deadHeader = mkGameData({ headers: { 0: { Target: 3 /* TARGET_DEAD */ } } });
	// !target → release
	let sender = mkSender();
	h.useitem(sender, act({ resref0Parameter: "ITEM1" }), rt({ tar: null, gameData: deadHeader }));
	assert.equal(sender._calls.used.length, 0);
	// validTarget(GA.NO_DEAD) true (alive) → release
	sender = mkSender();
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1" }),
		rt({ tar: mkTarget({ validTarget: () => true }), gameData: deadHeader }),
	);
	assert.equal(sender._calls.used.length, 0);
	// InParty==0 + inactive → release
	sender = mkSender();
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1" }),
		rt({
			tar: mkTarget({ InParty: 0, getInternalFlag: () => 0, validTarget: () => false }),
			gameData: deadHeader,
		}),
	);
	assert.equal(sender._calls.used.length, 0);
	// InParty && removed → release
	sender = mkSender();
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1" }),
		rt({
			tar: mkTarget({ InParty: 1, getStat: () => 1, validTarget: () => false }),
			gameData: deadHeader,
		}),
	);
	assert.equal(sender._calls.used.length, 0);
	// dead target, not in party, active, not removed → USE
	sender = mkSender();
	const tar = mkTarget({ InParty: 0, validTarget: (g) => false, getStat: () => 0 });
	h.useitem(sender, act({ resref0Parameter: "ITEM1" }), rt({ tar, gameData: deadHeader }));
	assert.equal(sender._calls.used.length, 1, "TARGET_DEAD item usable on a valid dead target");

	// non-dead header: removed target → release
	sender = mkSender();
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1" }),
		rt({
			tar: mkTarget({ getStat: () => 1 }),
			gameData: mkGameData({ headers: { 0: { Target: 1 } } }),
		}),
	);
	assert.equal(
		sender._calls.used.length,
		0,
		"IE_AVATARREMOVAL set → release for non-dead headers (:6906)",
	);
	// non-dead header: inactive target → release
	sender = mkSender();
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1" }),
		rt({
			tar: mkTarget({ getInternalFlag: () => 0 }),
			gameData: mkGameData({ headers: { 0: { Target: 1 } } }),
		}),
	);
	assert.equal(sender._calls.used.length, 0, "inactive (not ACTIVE|VISIBLE) → release (:6906)");
});

test("r1533: range gate — PersonalDistance > GetItemDistance → MoveNearerTo, no use (:6907–6911); aura pollution return without release (:6916–6918)", () => {
	// out of range: casting distance 0 ft → dist 0 < 14 px → moveNearerTo
	let sender = mkSender();
	const tar = mkTarget();
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1" }),
		rt({ tar, gameData: mkGameData({ feet: 0 }) }),
	);
	assert.equal(sender._calls.used.length, 0);
	assert.equal(sender._calls.walked.length, 1, "MoveNearerTo walked toward target");
	assert.deepEqual(sender._calls.exits, [0], "same-area: useExit(0)");

	// aura polluted, no UI_NOAURA (16) in flags → early return WITHOUT release, no use
	sender = mkSender({ auraPolluted: () => true });
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1", int1Parameter: 0 }),
		rt({ tar, gameData: mkGameData() }),
	);
	assert.equal(sender._calls.used.length, 0);
	assert.equal(sender._calls.released, 0, "aura-polluted return keeps the action (:6916–6918)");

	// flags & UI_NOAURA (16) skips the pollution check → release + use
	sender = mkSender({ auraPolluted: () => true });
	h.useitem(
		sender,
		act({ resref0Parameter: "ITEM1", int1Parameter: 16 }),
		rt({ tar, gameData: mkGameData() }),
	);
	assert.equal(sender._calls.used.length, 1, "UI_NOAURA bypasses AuraPolluted");
	assert.equal(sender._calls.released, 1);
});

test("ITU-1: item action resolution checks the slot's ITM source without loading it (GSUtils.cpp:195–203)", () => {
	let loads = 0;
	const gameData = new GameData({
		exists: (ref, type) => ref === "ITEM1" && type === SClassID.IE_ITM_CLASS_ID,
		loadItem: () => {
			loads++;
			return null;
		},
	});
	const sender = mkSender();
	for (let pass = 0; pass < 3; pass++) {
		assert.deepEqual(resolveItemName(sender, 1, gameData), { ok: true, itemres: "ITEM1" });
	}
	assert.equal(loads, 0);
	assert.equal(gameData.ItemCache.refCount("ITEM1"), -1);
});

test("ITU-2: targeted item use releases metadata on refusals and before moving or waiting (Actions.cpp:6872–6916)", () => {
	const gameData = new GameData({
		exists: (ref, type) => ref === "ITEM1" && type === SClassID.IE_ITM_CLASS_ID,
	});
	const item = { Flags: 0, getExtHeader: () => ({ Target: 1 }), getCastingDistance: () => 2 };
	gameData.ItemCache.setAt("ITEM1", item);
	const action = act({ resref0Parameter: "ITEM1" });
	const count = () => gameData.ItemCache.refCount("ITEM1");

	const hidden = mkSender();
	h.useitem(hidden, action, rt({ tar: mkTarget({ isInvisibleTo: () => true }), gameData }));
	assert.equal(hidden._calls.released, 1);
	assert.equal(count(), 1, "invisible targets release the borrowed metadata");

	const invalidHeader = mkSender();
	item.getExtHeader = () => null;
	h.useitem(invalidHeader, action, rt({ tar: mkTarget(), gameData }));
	assert.equal(invalidHeader._calls.released, 1);
	assert.equal(count(), 1, "missing ability headers release the borrowed metadata");
	item.getExtHeader = () => ({ Target: 1 });

	const inactive = mkSender();
	h.useitem(inactive, action, rt({ tar: mkTarget({ getInternalFlag: () => 0 }), gameData }));
	assert.equal(inactive._calls.released, 1);
	assert.equal(count(), 1, "inactive targets release the borrowed metadata");

	const checkRange = [];
	item.getCastingDistance = () => {
		checkRange.push(count());
		return 0;
	};
	const approach = mkSender();
	h.useitem(approach, action, rt({ tar: mkTarget(), gameData }));
	assert.deepEqual(checkRange, [2], "only the distance lookup is held while evaluating range");
	assert.equal(approach._calls.walked.length, 1);
	assert.equal(count(), 1);

	item.getCastingDistance = () => 2;
	const checkAura = [];
	const busy = mkSender({
		auraPolluted: () => {
			checkAura.push(count());
			return true;
		},
	});
	h.useitem(busy, action, rt({ tar: mkTarget(), gameData }));
	assert.deepEqual(checkAura, [1]);
	assert.equal(busy._calls.released, 0, "an aura wait keeps the action queued");

	const ready = mkSender();
	h.useitem(ready, action, rt({ tar: mkTarget(), gameData }));
	assert.equal(ready._calls.used.length, 1);
	assert.equal(count(), 1, "success releases all action lookups");
});
