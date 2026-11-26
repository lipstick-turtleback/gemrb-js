// Batch 65 — Container ground piles and locked containers (round 530).
// Pins lock flags/GetCursor/TryPickLock/AddItem/CanDetectTrap (Container.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	CONT_DISABLED,
	CONT_LOCKED,
	Container,
	IE_CONTAINER_PILE,
	IE_CURSOR,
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
