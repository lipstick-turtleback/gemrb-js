// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the Door batch verified r1223 (Door.cpp): DoorTrigger (:22–50),
// ImpedeBlocks (:57–63), UpdateDoor (:65–101), SetDoorOpen (:231–272),
// SetDoorLocked (:144–161), GetCursor (:327–350), TryDetectSecret (:283–296),
// TryBashLock (:317–324), dump (:365–385) — plus the HCStrings strref fix
// (string names → HCStrings indices; DisplayMessage.cpp:112–118 maps them to
// TLK refs), shared with Container (:133–146).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Point, Region, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { setAudioPlayback } from "../src/core/Interface.js";
// Import Container FIRST: Door.js→Highlightable→GSUtils→EffectQueue→Actor→
// StatTriggerLinks→Container closes a cycle whose class-body order needs
// Highlightable initialized (boot.js resolves it via TileMap→Container first).
import { Container } from "../src/core/Scriptable/Container.js";
import {
	DOOR_BROKEN,
	DOOR_FOUND,
	DOOR_KEY,
	DOOR_LOCKED,
	DOOR_OPEN,
	DOOR_SECRET,
	DOOR_SLIDE,
	DOOR_TRANSPARENT,
	Door,
	DoorTrigger,
} from "../src/core/Scriptable/Door.js";
import { Highlightable } from "../src/core/Scriptable/Highlightable.js";
import { INFO_DOOR, TRIGGER } from "../src/core/Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";
import { HCStrings } from "../src/includes/strrefs.js";

function mkDoor(services = {}) {
	const door = new Door(services);
	door.getCurrentArea = () => door.area;
	return door;
}

test("DoorTrigger.SetState: opposite wall groups disable; stencil refresh forced (:27–40)", () => {
	const walls = [];
	const mkWall = () => {
		const w = {
			disabled: false,
			setDisabled(d) {
				this.disabled = d;
				walls.push(w);
			},
		};
		return w;
	};
	const o1 = mkWall();
	const o2 = mkWall();
	const c1 = mkWall();
	const t = new DoorTrigger({ tag: "open-poly" }, [o1, o2], { tag: "closed-poly" }, [c1]);
	const resets = [];
	t.setState(true, { resetStencilViewport: () => resets.push(1) });
	assert.equal(o1.disabled, false, "open walls live when open (:30–32)");
	assert.equal(c1.disabled, true, "closed walls disabled when open (:33–35)");
	assert.deepEqual(resets, [1], ":39 stencil viewport reset");
	t.setState(false, { resetStencilViewport: () => resets.push(2) });
	assert.equal(o1.disabled, true);
	assert.equal(c1.disabled, false);
	assert.equal(t.statePolygon().tag, "closed-poly", ":42–50 state selects polygon");
	assert.equal(t.statePolygon(true).tag, "open-poly");
});

test("ImpedeBlocks: NOTDOOR mask keeps actor bits, paints requested state (:57–63)", () => {
	const paints = [];
	const area = {
		tileProps: {
			querySearchMap: () => PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.PC,
			paintSearchMap: (p, v) => paints.push(v),
		},
	};
	const door = mkDoor();
	door.area = area;
	door.ID = "d1";
	door.impedeBlocks([new Point(3, 4)], PATH_MAP_FLAGS.DOOR_IMPASSABLE);
	// NOTDOOR = ACTOR|AREAMASK (TileProps.h:32–40): terrain PASSABLE survives,
	// only the door bits are stripped before repainting
	assert.deepEqual(paints, [
		PATH_MAP_FLAGS.PC | PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.DOOR_IMPASSABLE,
	]);
});

test("UpdateDoor: outline center, transparent paint split, INFO_DOOR toggle (:65–101)", () => {
	const paints = [];
	const area = {
		tileProps: {
			querySearchMap: () => PATH_MAP_FLAGS.PASSABLE,
			paintSearchMap: (p, v) => paints.push(v),
		},
		tileMap: { getInfoPoint: (ref) => (ref === "ip1" ? door.info : null) },
	};
	const door = mkDoor();
	door.area = area;
	door.ID = "d1";
	door.LinkedInfo = "ip1";
	door.info = { Flags: 0 };
	door.doorTrigger = new DoorTrigger(
		{ BBox: new Region(100, 100, 20, 10) },
		[],
		{ BBox: new Region(0, 0, 4, 4) },
		[],
	);
	door.closed_ib = [new Point(1, 1)];
	door.open_ib = [new Point(2, 2)];

	// closed, opaque: open cells impassable, closed cells get opaque+impassable
	door.Flags = 0;
	door.updateDoor();
	assert.deepEqual(door.Pos.x, 2, "closed outline center (:68–73)");
	// IMPASSABLE = 0: the underlying PASSABLE bit survives the mask (:59–62)
	assert.deepEqual(
		paints,
		[
			PATH_MAP_FLAGS.PASSABLE,
			PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.DOOR_OPAQUE | PATH_MAP_FLAGS.DOOR_IMPASSABLE,
		],
		":86–90",
	);
	assert.equal(door.info.Flags & INFO_DOOR, INFO_DOOR, ":95–99 closed marks INFO_DOOR");

	// open, transparent: closed cells impassable, open cells DOOR_IMPASSABLE only
	paints.length = 0;
	door.Flags = DOOR_OPEN | DOOR_TRANSPARENT;
	door.updateDoor();
	assert.deepEqual(door.Pos.x, 110, "open outline center (:70)");
	assert.deepEqual(
		paints,
		[PATH_MAP_FLAGS.PASSABLE, PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.DOOR_IMPASSABLE],
		":78–82 transparent split",
	);
	assert.equal(door.info.Flags & INFO_DOOR, 0, "open clears INFO_DOOR");
});

test("SetDoorOpen: push law, trigger selection, auto-unlock law, event flag (:231–272)", () => {
	const mk = (flags = 0, area = true) => {
		const calls = [];
		const door = mkDoor({ setEventFlag: (f) => calls.push(`ef:${f}`) });
		door.ID = "d1";
		door.Flags = flags;
		door.Trapped = false;
		door.Ticks = 5;
		door.area = area ? { jumpActors: (ok) => calls.push(`jump:${ok}`) } : null;
		door.addTrigger = (t) => calls.push(`trig:${t.triggerID}:${t.param1}`);
		door.blockedOpen = () => door.blocked;
		door.toggleTiles = (state, snd) => calls.push(`tiles:${state}:${snd}`);
		door.updateDoor = () => calls.push("update");
		door.setDoorLocked = (locked) => calls.push(`lock:${locked}`);
		door.calls = calls;
		return door;
	};

	// blocked close: actors pushed off, door stays closed (:236–242)
	const blocked = mk(DOOR_OPEN, true);
	blocked.blocked = true;
	blocked.setDoorOpen(false, true, 7);
	assert.deepEqual(blocked.calls, ["jump:false"], ":239–241 refused close");
	assert.equal(blocked.Flags & DOOR_OPEN, DOOR_OPEN);

	// open a trapped door: trigger_opened, unlock (Ticks>0, normal rules), tiles, update, EF_TARGETMODE
	const trapped = mk(0, true);
	trapped.Trapped = true;
	trapped.blocked = false;
	trapped.setDoorOpen(true, true, 12);
	assert.deepEqual(
		trapped.calls,
		["jump:true", "trig:82:12", "lock:false", "tiles:1:true", "update", "ef:4096"],
		":243–271",
	);
	assert.equal(
		trapped.Flags & DOOR_OPEN,
		0,
		"stub keeps flags; real flip is ToggleTiles (:103–124)",
	);

	// untrapped: harmless trigger; RULES_3ED keeps the lock (:257–261)
	const c3ed = mkDoor({
		setEventFlag: () => {},
		hasFeature: (f) => f === GFFlags.RULES_3ED,
	});
	c3ed.ID = "d2";
	c3ed.Ticks = 5;
	c3ed.blocked = false;
	c3ed.area = { jumpActors: () => {} };
	c3ed.addTrigger = (t) => (c3ed.t = t.triggerID);
	c3ed.toggleTiles = () => {};
	c3ed.updateDoor = () => {};
	c3ed.setDoorLocked = () => (c3ed.unlocked = true);
	c3ed.setDoorOpen(true, false, 3);
	assert.equal(c3ed.t, TRIGGER.harmlessopened, ":247–248");
	assert.equal(c3ed.unlocked, undefined, ":257 RULES_3ED never unlocks");

	// Ticks == 0 (fresh load) never unlocks (:257)
	const fresh = mk(0, true);
	fresh.Ticks = 0;
	fresh.setDoorOpen(true, false, 1);
	assert(!fresh.calls.includes("lock:false"), ":257 Ticks guard");

	// no area: logged refusal (rule-12 addition)
	const orphan = mk(0, false);
	orphan.blocked = false;
	orphan.setDoorOpen(false, true, 1);
	assert.equal(orphan.calls.length, 0, "no area → refused, logged");
});

test("SetDoorLocked: idempotent flip, PST close, sounds (:144–161)", () => {
	const mk = (features = []) => {
		const door = mkDoor({
			hasFeature: (f) => features.includes(f),
			playSound: (resref, pos) => door.sounds.push(resref),
		});
		door.sounds = [];
		door.LockSound = "LOCK01";
		door.UnLockSound = "UNLK01";
		door.setDoorOpen = (open, snd) => door.opens.push([open, snd]);
		door.opens = [];
		return door;
	};

	const normal = mk();
	normal.setDoorLocked(true, true);
	assert.equal(normal.Flags & DOOR_LOCKED, DOOR_LOCKED, ":147–148");
	assert.deepEqual(normal.sounds, ["LOCK01"], ":152–153");
	normal.setDoorLocked(true, true);
	assert.deepEqual(normal.sounds, ["LOCK01"], ":146 already locked → silent no-op");
	normal.setDoorLocked(false, true);
	assert.deepEqual(normal.sounds, ["LOCK01", "UNLK01"], ":156–159 unlock with sound");
	assert.equal(normal.Flags & DOOR_LOCKED, 0);
	normal.setDoorLocked(false, true);
	assert.deepEqual(normal.sounds, ["LOCK01", "UNLK01"], ":156 already unlocked → silent no-op");

	// PST REVERSE_DOOR closes on lock (:150–151)
	const pst = mk([GFFlags.REVERSE_DOOR]);
	pst.setDoorLocked(true, false);
	assert.deepEqual(pst.opens, [[false, false]], ":151 PST closes");
});

test("GetCursor: secret-door concealment + Pick modes (:327–350)", () => {
	const door = mkDoor();
	door.ID = "d1";
	door.area = { getCursor: () => 7 };
	door.Cursor = 12;
	door.visible = () => false;
	assert.equal(door.getCursor(0, 9), 7, ":330–334 None mode → area cursor (no giveaway)");
	assert.equal(
		door.getCursor(2, 9),
		9 | IE_CURSOR.IE_CURSOR_GRAY,
		":336 gray lastCursor in targeting modes",
	);
	door.visible = () => true;
	door.visibleTrap = () => true;
	assert.equal(door.getCursor(5, 0), IE_CURSOR.IE_CURSOR_TRAP, ":341–342");
	door.visibleTrap = () => false;
	door.Flags = DOOR_LOCKED;
	assert.equal(door.getCursor(5, 0), IE_CURSOR.IE_CURSOR_LOCK, ":343–344");
	door.Flags = 0;
	assert.equal(
		door.getCursor(5, 0),
		IE_CURSOR.IE_CURSOR_STEALTH | IE_CURSOR.IE_CURSOR_GRAY,
		":345",
	);
	assert.equal(door.getCursor(2, 0), 12, ":348 default Cursor");
});

test("TryDetectSecret: skill strictly above DiscoveryDiff; EE trigger split (:283–296)", (t) => {
	let sounds = [];
	// PlayDefaultSound(DS_FOUNDSECRET, SFXChannel::Hits) (Door.cpp:289)
	setAudioPlayback({ playDefaultSound: (ds) => ds === 10 && sounds.push("found") });
	t.after(() => setAudioPlayback(null));
	const mk = (features = []) => {
		sounds = [];
		const door = mkDoor({
			hasFeature: (f) => features.includes(f),
		});
		door.sounds = sounds;
		door.triggers = [];
		door.addTrigger = (t) => door.triggers.push(t.triggerID);
		door.getGlobalID = () => 42;
		door.Flags = DOOR_SECRET;
		door.DiscoveryDiff = 10;
		door.visible = () => false;
		return door;
	};

	const bg = mk();
	bg.tryDetectSecret(10, 9); // equal is not above (:286)
	assert.deepEqual(bg.sounds, [], "skill == diff → undetected");
	bg.tryDetectSecret(11, 9);
	assert.equal(bg.Flags & DOOR_FOUND, DOOR_FOUND, ":287–288");
	assert.deepEqual(bg.sounds, ["found"], ":289 DS_FOUNDSECRET");
	assert.deepEqual(bg.triggers, [TRIGGER.detected], ":292 classic trigger(actorID)");

	const ee = mk([GFFlags.HAS_EE_EFFECTS]);
	ee.tryDetectSecret(99, 9);
	assert.deepEqual(ee.triggers, [TRIGGER.secreddoordetected], ":290–291 EE trigger(GetGlobalID)");

	// visible secret doors are skipped (:285)
	const seen = mk();
	seen.visible = () => true;
	seen.tryDetectSecret(99, 9);
	assert.deepEqual(seen.sounds, []);

	// non-secret doors ignore detection (:283–284)
	const plain = mk();
	plain.Flags = 0;
	plain.tryDetectSecret(99, 9);
	assert.deepEqual(plain.sounds, []);
});

test("TryBashLock passes HCStrings indices (bug fix): fail path silent, success unlocks (:317–324)", () => {
	const orig = Highlightable.prototype.tryBashLock;
	try {
		Highlightable.prototype.tryBashLock = (actor, difficulty, failStr) => {
			assert.equal(typeof failStr, "number", "failStr must be an HCStrings index");
			assert.equal(failStr, HCStrings.DoorBashFail, ":319 HCStrings::DoorBashFail");
			return bashOk;
		};
		let bashOk = false;
		const door = mkDoor({
			displaymsg: {
				displayMsgAtLocation: (idx, type, owner, trigger, color) => {
					assert.equal(idx, HCStrings.DoorBashDone, ":321 DoorBashDone index");
					door.msgs.push(idx);
				},
			},
		});
		door.msgs = [];
		door.setDoorLocked = (locked, snd) => door.locks.push([locked, snd]);
		door.locks = [];
		door.tryBashLock({ getGlobalID: () => 5 });
		assert.deepEqual(door.msgs, [], "failed bash: no message beyond the fail path");
		assert.deepEqual(door.locks, []);

		bashOk = true;
		door.tryBashLock({ getGlobalID: () => 5 });
		assert.deepEqual(door.msgs, [HCStrings.DoorBashDone], ":321 success message");
		assert.deepEqual(door.locks, [[false, true]], ":322 unlock with sound");
		assert.equal(door.Flags & DOOR_BROKEN, DOOR_BROKEN, ":323 broken flag");
	} finally {
		Highlightable.prototype.tryBashLock = orig;
	}
});

test("TryPickLock passes HCStrings.DoorNotPickable; Container siblings too (:310–315, Container.cpp:133–146)", () => {
	const origPick = Highlightable.prototype.tryPickLock;
	const origBash = Highlightable.prototype.tryBashLock;
	try {
		Highlightable.prototype.tryPickLock = (actor, difficulty, custom, failStr) => {
			assert.equal(failStr, HCStrings.DoorNotPickable, ":312 HCStrings::DoorNotPickable");
			assert.equal(custom, 55, "LockedStrRef stays a custom strref");
			return false;
		};
		const door = mkDoor();
		door.LockedStrRef = 55;
		door.setDoorLocked = () => (door.locked = true);
		door.tryPickLock({});
		assert.equal(door.locked, undefined, "failed pick does not unlock");

		Highlightable.prototype.tryPickLock = (actor, difficulty, custom, failStr) => {
			assert.equal(failStr, HCStrings.ContNotpickable, "Container.cpp:135");
			return true;
		};
		const chest = new Container();
		chest.LockDifficulty = 5;
		chest.OpenFail = 100;
		chest.setContainerLocked = (l) => (chest.lockState = l);
		chest.tryPickLock({});
		assert.equal(chest.lockState, false, ":136 unlocked on success");

		Highlightable.prototype.tryBashLock = (actor, difficulty, failStr) => {
			assert.equal(failStr, HCStrings.ContBashFail, "Container.cpp:142");
			return true;
		};
		chest.services = { displaymsg: { displayMsgAtLocation: (idx) => chest.msgs.push(idx) } };
		chest.msgs = [];
		chest.tryBashLock({});
		assert.deepEqual(chest.msgs, [HCStrings.ContBashDone], "Container.cpp:144");
	} finally {
		Highlightable.prototype.tryPickLock = origPick;
		Highlightable.prototype.tryBashLock = origBash;
	}
});

test("dump: DEBUG state lines (:365–385)", () => {
	const door = mkDoor();
	door.getScriptName = () => "door01";
	door.getGlobalID = () => 3;
	door.Pos = new Point(40, 50);
	door.isOpen = () => 1;
	door.Flags = DOOR_LOCKED | DOOR_SECRET | DOOR_FOUND | DOOR_KEY;
	door.Trapped = true;
	door.TrapRemovalDiff = 12;
	door.LockDifficulty = 9;
	door.KeyResRef = "KEY01";
	door.Dialog = "DLG01";
	door.Scripts = [null];
	const out = door.dump();
	assert.match(out, /Debugdump of Door door01/);
	assert.match(out, /Door Global ID: 3/);
	assert.match(out, /Position: \(40, 50\)/);
	assert.match(out, /Door Open: Yes/);
	assert.match(out, /Door Locked: Yes\tDifficulty: 9/);
	assert.match(out, /Door Trapped: Yes\tDifficulty: 12/);
	assert.match(out, /Trap Permanent: No Detectable: No/);
	assert.match(out, /Secret door: Yes \(Found: Yes\)/);
	assert.match(out, /Script: NONE, Key \(KEY01\) removed: Yes, Dialog: DLG01/);
});

test("BlockedOpen: actor-stamped cells flag jumpers; slide/force never block (:201–229)", () => {
	// AREImporter stores the impeded cells as SearchmapPoints (AREImporter.js:194–195)
	const occupied = new SearchmapPoint(2, 3);
	const empty = new SearchmapPoint(5, 5);
	const queries = [];
	const mkActor = (donotjump) => {
		const base = { [IE.IE_DONOTJUMP]: donotjump };
		return {
			base,
			getBase: (stat) => base[stat] ?? 0,
			setBase: (stat, value) => {
				base[stat] = value;
			},
		};
	};
	const jumper = mkActor(0);
	const anchored = mkActor(1);
	const area = {
		tileProps: {
			// only the ACTOR bits decide; terrain bits are ignored (:212)
			querySearchMap: (p) =>
				p === occupied ? PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.NPC : PATH_MAP_FLAGS.PASSABLE,
		},
		getActorsInRect: (rgn, flags) => {
			queries.push([rgn.x, rgn.y, rgn.w, rgn.h, flags]);
			return [jumper, anchored];
		},
	};
	const door = mkDoor();
	door.area = area;
	door.ID = "d1";
	door.open_ib = [empty];
	door.closed_ib = [occupied, empty];

	assert.equal(door.blockedOpen(1, 0), false, "open_ib has no stamped actor (:205)");
	assert.deepEqual(queries, []);

	assert.equal(door.blockedOpen(0, 0), true, "closing over an actor is blocked");
	// rgn = one search tile at the navmap origin of the cell, GA_NO_DEAD|GA_NO_UNSCHEDULED (:209–214)
	assert.deepEqual(queries, [[32, 36, 16, 12, GA.NO_DEAD | GA.NO_UNSCHEDULED]]);
	assert.equal(jumper.base[IE.IE_DONOTJUMP], 4, "DNJ_JUMP set on a free actor (:219)");
	assert.equal(anchored.base[IE.IE_DONOTJUMP], 1, "an actor with DONOTJUMP keeps it (:216–218)");

	jumper.base[IE.IE_DONOTJUMP] = 0;
	assert.equal(door.blockedOpen(0, 1), false, "ForceOpen never blocks (:224–226)");
	assert.equal(jumper.base[IE.IE_DONOTJUMP], 4, "…but still flags the actors first");
	door.Flags |= DOOR_SLIDE;
	assert.equal(door.blockedOpen(0, 0), false, "sliding doors never block");
});

test("Open/ClosedTriggerArea: the DoorTrigger state polygons, independent of state (:190–198)", () => {
	const door = mkDoor();
	door.doorTrigger = new DoorTrigger({ tag: "open" }, [], { tag: "closed" }, []);
	door.doorTrigger.isOpen = true;
	assert.equal(door.openTriggerArea().tag, "open");
	assert.equal(door.closedTriggerArea().tag, "closed");
	door.doorTrigger.isOpen = false;
	assert.equal(door.openTriggerArea().tag, "open");
});
