// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/containers.md §3 "Flags" and §7 "Engine verification sweep" — the
// flag values, the lock bit, the container's own trap predicate and the key law. Oracle:
// Container.h:19–24 (CONT_LOCKED/CONT_RESET/CONT_DISABLED), TileMap.h:16 (IE_CONTAINER_PILE),
// Container::SetContainerLocked (Container.cpp:83–90), Container::CanDetectTrap
// (Container.cpp:175–178), Container::TryUnlock (Container.cpp:168–173) over
// Highlightable::TryUnlock (Highlightable.cpp:81–132, key consumed only when asked).
// Port: core/Scriptable/Container.js:28–31, 57–61, 64–67, 165–170.
import assert from "node:assert/strict";
import test from "node:test";
import {
	CONT_DISABLED,
	CONT_LOCKED,
	CONT_RESET,
	Container,
	IE_CONTAINER_PILE,
} from "../../../packages/engine/src/core/Scriptable/Container.js";

test("the container flag values are the header's, not a renumbering (Container.h:19–24, TileMap.h:16)", () => {
	assert.equal(CONT_LOCKED, 1, "CONT_LOCKED");
	assert.equal(CONT_RESET, 8, "CONT_RESET");
	assert.equal(CONT_DISABLED, 32 | 128, "CONT_DISABLED is the union of the BG2 and PST bits");
	assert.equal(CONT_DISABLED, 160, "32 | 128, literally");
	assert.equal(IE_CONTAINER_PILE, 4, "IE_CONTAINER_PILE");
});

test("SetContainerLocked only owns bit 0 and is idempotent (Container.cpp:83–90)", () => {
	const c = new Container();
	c.Flags = CONT_RESET | CONT_DISABLED;

	c.setContainerLocked(true);
	assert.equal(c.Flags, CONT_RESET | CONT_DISABLED | CONT_LOCKED, "the other flags survive");
	assert.equal(c.isLocked(), true);
	c.setContainerLocked(true);
	assert.equal(c.Flags, CONT_RESET | CONT_DISABLED | CONT_LOCKED, "locking twice changes nothing");

	c.setContainerLocked(false);
	assert.equal(c.Flags, CONT_RESET | CONT_DISABLED, "unlocking clears only CONT_LOCKED");
	assert.equal(c.isLocked(), false);
	c.setContainerLocked(false);
	assert.equal(c.Flags, CONT_RESET | CONT_DISABLED, "unlocking twice changes nothing");
});

test("CanDetectTrap needs a trap and either 3ED rules or a non-zero detection (Container.cpp:175–178)", () => {
	const plain = new Container({ hasFeature: () => false });
	plain.Trapped = 0;
	plain.TrapDetectionDiff = 50;
	assert.equal(plain.canDetectTrap(), false, "no trap, nothing to detect");

	plain.Trapped = 1;
	plain.TrapDetectionDiff = 0;
	assert.equal(plain.canDetectTrap(), false, "2ED trap with no author-set detection difference");

	plain.TrapDetectionDiff = 1;
	assert.equal(plain.canDetectTrap(), true, "any non-zero detection difference opens it up");

	plain.Trapped = 0;
	plain.TrapDetectionDiff = 1;
	assert.equal(plain.canDetectTrap(), false, "the trap bit is still required");

	const threeEd = new Container({ hasFeature: () => true });
	threeEd.Trapped = 1;
	threeEd.TrapDetectionDiff = 0;
	assert.equal(
		threeEd.canDetectTrap(),
		true,
		"RULES_3ED drops the detection-difference requirement",
	);
});

test("TryUnlock short-circuits when unlocked and never consumes the key (Container.cpp:168–173)", () => {
	const plain = new Container();
	assert.equal(plain.tryUnlock({ InvParty: false }), true, "an unlocked container needs no key");

	plain.Trapped = 0;
	plain.setContainerLocked(true);
	assert.equal(plain.tryUnlock({ InParty: false }), false, "locked with no KeyResRef cannot open");

	plain.KeyResRef = "KEY01";
	let consumed = false;
	const actor = {
		InParty: false,
		inventory: {
			hasItem: (ref) => ref === "KEY01",
			getSlotCount: () => 0,
			getSlotItem: () => null,
			removeItemByRef: () => {
				consumed = true;
				return { slot: 0 };
			},
		},
	};
	const withKey = new Container({
		gameData: { getItem: () => null, freeItem: () => {} },
		checkItemType: () => false,
	});
	withKey.KeyResRef = "KEY01";
	withKey.setContainerLocked(true);
	assert.equal(withKey.tryUnlock(actor), true, "the key opens it");
	assert.equal(consumed, false, "Container passes removeKey=false: a container key is reusable");
	assert.equal(withKey.isLocked(), true, "TryUnlock itself does not clear the lock");
});
