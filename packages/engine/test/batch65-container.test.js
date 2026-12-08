// SPDX-License-Identifier: GPL-2.0-or-later
// Batch 65 — Container ground piles and locked containers (round 530).
// Pins lock flags/GetCursor/TryPickLock/AddItem/CanDetectTrap (Container.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	BlitFlags,
	CONT_DISABLED,
	CONT_LOCKED,
	Color,
	Container,
	IE_CONTAINER_PILE,
	IE_CURSOR,
	ieInventoryType,
	Palette,
	Point,
	Region,
} from "../src/index.js";

function mkActor(over = {}) {
	return {
		getStat: () => 50,
		getAbilityBonus: () => 0,
		getGlobalID: () => 7,
		faceTarget: () => {},
		luckyRoll: (_d, size, add) => size + add,
		getXPLevel: () => 1,
		InParty: 0,
		inventory: { countItems: () => 0, removeItem: () => {} },
		...over,
	};
}

test("Container lock flags (Container.h)", () => {
	const c = new Container();
	assert.equal(c.isLocked(), false);
	c.setContainerLocked(true);
	assert.equal(c.isLocked(), true);
	assert.ok(c.Flags & CONT_LOCKED);
	c.setContainerLocked(false);
	assert.equal(c.isLocked(), false);
});

test("Container GetCursor disabled/pick/locked (Container.cpp)", () => {
	const c = new Container();
	c.Cursor = 42;
	c.Flags = CONT_DISABLED;
	assert.equal(c.getCursor(5, 99), 99, "disabled returns lastCursor");
	c.Flags = CONT_LOCKED;
	assert.equal(c.getCursor(5, 99), 26, "locked pick → LOCK2");
	c.Flags = 0;
	// Upstream GetCursor never returns the stored Cursor field: non-Pick modes
	// yield IE_CURSOR_TAKE (Container.cpp:64–80).
	assert.equal(c.getCursor(0, 99), IE_CURSOR.IE_CURSOR_TAKE, "take cursor");
});

test("Container TryPickLock unlocks on success (Container.cpp:133)", () => {
	const c = new Container();
	c.LockDifficulty = 30;
	c.setContainerLocked(true);
	c.tryPickLock(mkActor()); // skill 50 >= 30
	assert.equal(c.isLocked(), false);
});

test("Container AddItem/RemoveItem refresh a pile's ground icons (Container.cpp:93–131)", () => {
	const sprites = [];
	const gameData = {
		getItem: (ref) => ({ GroundIcon: `G${ref}` }),
		freeItem: () => {},
		getBAMSprite: (ref, cycle, frame) => {
			sprites.push([ref, cycle, frame]);
			return { ref };
		},
	};
	const c = new Container({ gameData });
	c.containerType = IE_CONTAINER_PILE;
	for (const ref of ["A", "B", "C", "D"])
		c.addItem({ ItemResRef: ref, Usages: [1], MaxStackAmount: 1 });
	assert.equal(c.inventory.getSlotCount(), 4);
	assert.deepEqual(sprites[0], ["GA", 0, 0], "GetBAMSprite(GroundIcon, 0, 0)");
	assert.equal(c.groundicons.filter(Boolean).length, 3, "MAX_GROUND_ICON_DRAWN");
	c.removeItem(0, 0);
	c.removeItem(0, 0);
	c.removeItem(0, 0);
	assert.deepEqual(
		c.groundicons.map((g) => g?.ref ?? null),
		["GD", null, null],
		"emptied slots clear their icon",
	);
});

test("Container CanDetectTrap (Container.cpp)", () => {
	const c = new Container();
	c.Trapped = 1;
	c.TrapDetectionDiff = 0;
	assert.equal(c.canDetectTrap(), false, "BG needs nonzero diff");
	c.TrapDetectionDiff = 10;
	assert.equal(c.canDetectTrap(), true);
});

test("Container defaults match Container.h (Container.h:22–55)", () => {
	const c = new Container();
	assert.deepEqual(c.toOpen, new Point(0, 0));
	assert.equal(c.containerType, 0);
	assert.equal(c.Flags, 0);
	assert.equal(c.LockDifficulty, 0);
	assert.equal(c.OpenFail, 0xffffffff);
	assert.equal(c.inventory.InventoryType, ieInventoryType.HEAP);
	assert.deepEqual(c.groundicons, [null, null, null]);
});

test("Container DrawingRegion uses frame-origin offsets and unions all icons (Container.cpp:29–43)", () => {
	const c = new Container();
	c.Pos = new Point(100, 200);
	c.groundicons = [
		{ Frame: new Region(-10, -20, 30, 40) },
		null,
		{ Frame: new Region(5, 8, 20, 10) },
	];
	assert.deepEqual(c.drawingRegion(), new Region(95, 192, 45, 68));
	c.groundicons = [null, null, null];
	assert.deepEqual(c.drawingRegion(), new Region(100, 200, 0, 0));
});

test("Container Draw hides and restores palette index 1 only when unhighlighted (Container.cpp:45–62)", () => {
	const palette = new Palette();
	const outline = new Color(12, 34, 56, 78);
	palette.setColor(1, outline);
	const seen = [];
	const icon = {
		Frame: new Region(0, 0, 16, 24),
		getPalette: () => palette,
	};
	const c = new Container({
		videoDriver: {
			// the probe snapshots the entry as the blit sees it — a live reference
			// would be rewritten by the restore the draw performs afterwards (r1504)
			blitGameSprite: (sprite, pos, flags, tint) => {
				const c = palette.getColorAt(1);
				seen.push({ sprite, pos, flags, tint, color: new Color(c.r, c.g, c.b, c.a) });
			},
		},
	});
	c.Pos = new Point(100, 50);
	c.groundicons = [icon];
	const viewport = { origin: new Point(10, 20) };
	const tint = new Color(1, 2, 3, 4);

	c.draw(false, viewport, tint, BlitFlags.ADD);
	c.draw(true, viewport, tint, BlitFlags.ADD);

	assert.equal(seen[0].sprite, icon);
	assert.deepEqual(seen[0].pos, { x: 90, y: 30 });
	assert.equal(seen[0].flags, BlitFlags.ADD);
	assert.equal(seen[0].tint, tint);
	assert.deepEqual(seen[0].color, new Color(0, 0, 0, 0));
	assert.deepEqual(palette.getColorAt(1), outline);
	assert.deepEqual(seen[1].color, outline);
});

test("Container dump formats Point like the upstream ostream (Container.cpp:148–166)", () => {
	const c = new Container();
	c.setScriptName("chest");
	c.getGlobalID = () => 77;
	c.Pos = new Point(40, 50);
	c.Scripts = [null];
	c.KeyResRef = "KEY01";
	c.containerType = 2;
	c.LockDifficulty = 9;
	c.setContainerLocked(true);
	c.Trapped = 1;
	c.TrapDetected = 1;
	c.TrapDetectionDiff = 12;
	c.TrapRemovalDiff = 15;

	const text = c.dump();
	assert.ok(text.startsWith("Debugdump of Container chest\n"));
	assert.ok(text.includes("Position: (40, 50)\n"));
	assert.ok(text.includes("Type: 2, Locked: Yes, LockDifficulty: 9\n"));
	assert.ok(text.includes("Script: NONE, Key: KEY01\n"));
	assert.ok(!text.includes("[object Object]"));
});

test("Container TryUnlock borrows the key and leaves non-key locks alone (Container.cpp:168)", () => {
	const c = new Container({
		gameData: { getItem: () => null, freeItem: () => {} },
		checkItemType: () => false,
	});
	const actor = mkActor();
	assert.equal(c.tryUnlock(actor), true, "already unlocked");
	c.setContainerLocked(true);
	assert.equal(c.tryUnlock(actor), false, "no key");
	c.KeyResRef = "KEY1";
	let removed = false;
	actor.inventory.hasItem = (ref) => ref === c.KeyResRef;
	actor.inventory.getSlotCount = () => 0;
	actor.inventory.getSlotItem = () => null;
	actor.inventory.removeItemByRef = () => {
		removed = true;
		return { slot: 0 };
	};
	assert.equal(c.tryUnlock(actor), true);
	assert.equal(removed, false, "Container passes removeKey=false");
});

test("Container GetCursor prioritizes a visible trap over its lock (Container.cpp:64–81)", () => {
	const c = new Container();
	c.Flags = CONT_LOCKED;
	c.Trapped = 1;
	c.TrapDetected = 1;
	c.TrapDetectionDiff = 10;
	c.Scripts = [{}];
	assert.equal(c.getCursor(5, 99), IE_CURSOR.IE_CURSOR_TRAP);
});
