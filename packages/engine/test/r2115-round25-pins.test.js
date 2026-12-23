// SPDX-License-Identifier: GPL-2.0-or-later
// r2115 / round 25 pins — one test per fixed finding of
// docs/engine/archive/audits/audit-round25-containers-spawning-timing-clock-reboot-2026-12-17.md.
// Every case here failed before its fix (measured by stashing packages/engine/src).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../../", import.meta.url);

/** @param {string} rel repo-relative path */
const source = (rel) => readFileSync(new URL(rel, root), "utf8");

test("RB-R25-1: destroying the Interface returns EventFlag to its member initialiser", async () => {
	const { destroyInterface, getEventFlag, setEventFlagValue, EventFlags } = await import(
		"../src/core/Interface.js"
	);
	// Boot 1 leaves a frame's worth of flags pending, exactly as HandleEvents does.
	setEventFlagValue(EventFlags.CONTROL | EventFlags.PORTRAIT | EventFlags.SELECTION);
	assert.notEqual(getEventFlag(), EventFlags.CONTROL);
	destroyInterface(); // boot-order step 0 of the next boot
	assert.equal(
		getEventFlag(),
		EventFlags.CONTROL,
		"Interface.h:366 `int EventFlag = EF_CONTROL` is a member initialiser: a fresh Interface starts at EF_CONTROL",
	);
});

test("RB-R25-2/3: the palette stores and the movie player are members too", async () => {
	const iface = await import("../src/core/Interface.js");
	iface.setPaletteRows(256, [{ r: 1, g: 2, b: 3 }]);
	assert.notEqual(iface.getPalette256(0), null);
	iface.destroyInterface();
	assert.equal(
		iface.getPalette256(0),
		null,
		"a fresh Interface has no palettes (Interface.h:400–402)",
	);
});

test("CLK25-01: DayNight's product is 32-bit and narrows to a signed int before the <0 test", () => {
	// Actions.cpp:5507 — `int delta = int0Parameter * Time.hour_size - GameTime % day_size`
	// computed in unsigned int and narrowed to int, then `AdvanceTime(delta)` converts that
	// int back to the ieDword the clock adds (Game.cpp:1429).
	const hourSize = 4500;
	const daySize = 108000;
	/** the resulting GameTime, which is what a player can observe */
	const advance = (gameTime, delta) => (gameTime + delta) >>> 0;
	const oracle = (param, gameTime) => {
		let delta = (Math.imul(param, hourSize) - (gameTime % daySize)) | 0;
		if (delta < 0) delta += daySize;
		return advance(gameTime, delta);
	};
	const exact = (param, gameTime) => {
		// the pre-fix port: exact JS arithmetic, no 32-bit product and no narrowing
		let delta = param * hourSize - (gameTime % daySize);
		if (delta < 0) delta += daySize;
		return advance(gameTime, delta);
	};
	const portSource = source("packages/engine/src/core/GameScript/ActionLinks.js");
	const port = /Math\.imul\(action\.int0Parameter, hourSize\)[^;]*\| 0/u.test(portSource)
		? oracle
		: exact;

	// Every real hour parameter agrees on both sides (216 cases measured by the lane).
	for (let param = 0; param < 24; param++) {
		assert.equal(port(param, 9000), oracle(param, 9000));
	}
	// The first divergence: the product passes 2^31 at |param| = 477219.
	assert.equal(oracle(477219, 0), 2147593500, "the oracle's narrowed delta wraps back to unsigned");
	assert.equal(exact(477219, 0), 2147485500, "exact arithmetic books a full day less");
	assert.equal(port(477219, 0), oracle(477219, 0));
	assert.equal(port(-477219, 0), oracle(-477219, 0));
	assert.equal(port(477218, 0), oracle(477218, 0), "below 2^31 the two agree");
	assert.equal(port(477219, 4294967295), oracle(477219, 4294967295));
});

test("SPAWN-R25-F2: one fog pass triggers spawn points in authored order", () => {
	// Map.cpp:3116–3118 walks a std::set<Spawn*>: authored order, not actor-scan order.
	const portSource = source("packages/engine/src/core/Map.js");
	const fog = portSource.slice(portSource.indexOf("\tupdateFog()"));
	const triggerLoop = fog.slice(0, fog.indexOf("\n\t}\n"));
	assert.match(
		triggerLoop,
		/for \(const spawn of this\.spawns\) \{\s*\n\s*if \(potentialSpawns\.has\(spawn\)\)/u,
		"the trigger loop walks the authored spawn list, not the insertion-ordered Set",
	);
});

test("SPAWN-R25-F3: a spawn has one name, not two", () => {
	// Map.cpp:2552 `sp->Name = MakeVariable(Name)` is the ctor's job; a second `Name` alias
	// that nothing reads is two homes for one name.
	const portSource = source("packages/engine/src/core/Map.js");
	const addSpawn = portSource.slice(portSource.indexOf("\taddSpawn("));
	const body = addSpawn.slice(0, addSpawn.indexOf("\n\t}\n"));
	assert.doesNotMatch(body, /sp\.Name = name/u);
	assert.doesNotMatch(body, /sp\.Pos = p/u);
	assert.doesNotMatch(body, /sp\.Creatures = creatures/u);
});

test("TIM25-F1/F2/F3: `Parameter2 >> 16` is the logical ieDword shift", () => {
	const handlers = source("packages/engine/src/plugins/FXOpcodes/handlers.js");
	assert.match(handlers, /let x = fx\.Parameter2 >>> 16; \/\/ rounds/u);
	assert.match(handlers, /const x = fx\.Parameter2 >>> 16; \/\/ dice sides/u);
	assert.match(handlers, /const type = fx\.Parameter2 >>> 16;/u);
	// Every remaining `>> 16` must be self-masking (`& 0xff`) or a switch whose default is
	// case 0 either way, which is exactly the immunity the audit measured.
	for (const line of handlers.split("\n")) {
		if (!line.includes("fx.Parameter2 >> 16")) continue;
		assert.match(line, /& 0xff|switch/u, `unmasked sign-extending shift: ${line.trim()}`);
	}
	// FXOpcodes.cpp:6003/6251/8134: `ieDword x = fx->Parameter2 >> 16`.
	const mask = 0xffffffff;
	assert.equal((0x8000_0001 & mask) >>> 16, 0x8000, "logical");
	assert.notEqual((0x8000_0001 | 0) >> 16, 0x8000, "arithmetic would sign-extend");
});

test("CLK25-02: a failed DAY tileset load leaves DayNight alone", async () => {
	const { AreaMap } = await import("../src/core/Map.js");
	const m = Object.create(AreaMap.prototype);
	m.AreaType = 0x40; // AREA_TYPE.EXTENDED_NIGHT
	// The area currently shows its night tilemap and the DAY WED fails to load. Upstream's
	// `if (!ChangeMap(...) && !day_or_night)` short-circuits on `!day_or_night`, so the block
	// never runs and DayNight keeps its old value; the port used to assign it anyway.
	m.DayNight = false;
	m.tileMap = null;
	m.services = { changeMapTileset: () => false }; // the day WED fails, no night fallback
	assert.equal(m.changeMap(true), true);
	assert.equal(m.DayNight, false, "Map::ChangeMap only assigns DayNight inside the night fallback");
});

test("CLK25-04: SCHEDULE_MASK has one home and AmbientMgr calls it", async () => {
	const core = await import("../src/core/Core.js");
	const timeStruct = { hour_size: 4500, getHour: (t) => Math.trunc(t / 4500) % 24 };
	// globals.h:158 — the hour is offset by half an hour, so the bit for GameTime 0 is 16.
	const hourOf = (t) => Math.trunc(Math.trunc((t - 2250) >>> 0) / 4500) % 24;
	assert.equal(core.scheduleMask(0, timeStruct), 1 << hourOf(0));
	assert.equal(core.scheduleMask(4500 * 13, timeStruct), 1 << hourOf(4500 * 13));
	const mask = core.scheduleMask(4500 * 13, timeStruct);
	assert.equal(core.schedule(mask, 4500 * 13, timeStruct), true);
	assert.equal(core.schedule(1, 4500 * 13, timeStruct), false);
	assert.equal(hourOf(0), 4, "the half-hour offset makes GameTime 0 land in hour 4 (bit 16)");
	const mgr = source("packages/engine/src/core/Audio/AmbientMgr.js");
	assert.doesNotMatch(mgr, /1 << hour/u, "the inlined mask is gone");
	assert.match(mgr, /scheduleMask\(game\.gameTime, game\.time\)/u);
});

test("C-R25-1/C-R25-4: a negative slot is a named port deviation, not a silent `None`", async () => {
	// Inventory.cpp:894–900 casts to ieDword and aborts; the port keeps SLOT_FIST = -1
	// (Inventory.cpp:30) and `equipItem` needs `undefined` there, so the arm stays and must
	// say so (rule 12). GUIScript.cpp:6836's guard has no lower bound at all.
	const { Inventory } = await import("../src/core/Inventory.js");
	const inv = new Inventory({});
	inv.Slots = [{ ItemResRef: "SW1H01" }];
	assert.equal(inv.getSlotItem(-1), undefined, "the documented deviation, kept for SLOT_FIST");
	assert.equal(inv.getSlotItem(0).ItemResRef, "SW1H01");
	assert.throws(() => inv.getSlotItem(9), /Invalid slot/u, "the upper bound is still fatal");
	assert.match(
		source("packages/engine/src/core/Inventory.js"),
		/GetSlotItem: negative slot \{\} \(port deviation/u,
		"the negative arm logs (rule 12)",
	);
	assert.match(
		source("packages/engine/src/plugins/GUIScript/GUIScript.js"),
		/GetContainerItem: negative index \{\}/u,
		"the container arm logs its caller's bug",
	);
});

test("TIM25-F4/F5, SPAWN-R25-F4, CLK25-05/06: the corrected cites are in place", () => {
	assert.match(
		source("packages/engine/src/core/EffectQueue.js"),
		/EffectQueue\.cpp:1223 is `error\(/u,
		"the fatal unknown-delay error is :1223",
	);
	assert.match(
		source("packages/engine/src/core/Audio/Ambient.js"),
		/IE_AMBI_LOOPING = 2; \/\/ :17/u,
		"IE_AMBI_LOOPING is Ambient.h:17",
	);
	assert.match(
		source("packages/engine/src/boot.js"),
		/GlobalID, 0 when nothing spawned \(Map\.cpp:2866/u,
		"CreateCreature returns the GlobalID, as Map::SpawnCreature does",
	);
	const clocks = source("docs/engine/mechanics/runtime/clocks.md");
	assert.doesNotMatch(clocks, /`Game\.js:777,828`/u, "the stale day/night cites are gone");
	// the line numbers follow Game.js; check-span-edges holds them to IsDay's body
	assert.match(clocks, /`Game\.js:\d+–\d+` ↔ `Game\.cpp:2241–2249`/u);
});
