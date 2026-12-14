// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/doors.md §10, §15 — the status sentence that used to call
// SetNewOverlay a backlog item. Upstream swaps the overlay and re-toggles the tiles for the
// current door state (Door.cpp:304–308) through ToggleTiles (Door.cpp:103–124), and
// DoorTrigger::SetState/StatePolygon drive the wall groups and the trigger polygon
// (Door.cpp:27–55). Both are pinned here through the real classes, so the page's "ported and
// pinned" claim is answered by a test rather than by a comment.
import assert from "node:assert/strict";
import test from "node:test";
import { Door, DoorTrigger } from "../../../packages/engine/src/core/Scriptable/Door.js";

const services = { hasFeature: () => false };

/** A door over two WED tile slots, closed index 1 (so open draws slot 0). */
function makeDoor() {
	const overlay = { tiles: [{ tileIndex: 9 }, { tileIndex: 9 }] };
	const trigger = new DoorTrigger(null, [], null, []);
	const door = new Door(services, overlay, trigger);
	door.closedIndex = 1;
	door.tiles = [0, 1];
	return { door, overlay };
}

test("setNewOverlay re-applies ToggleTiles to the new overlay (Door.cpp:304–308)", () => {
	const { door } = makeDoor();
	const closed = { tiles: [{ tileIndex: 9 }, { tileIndex: 9 }] };
	door.setNewOverlay(closed);
	assert.deepEqual(
		closed.tiles.map((t) => t.tileIndex),
		[1, 1],
		"a closed door paints the closed animation slot",
	);

	// Open it (ToggleTiles(1)) and swap again: the new overlay must get the open slot, i.e.
	// the overlay swap alone cannot leave a stale closed tile behind.
	door.toggleTiles(1, false);
	const open = { tiles: [{ tileIndex: 9 }, { tileIndex: 9 }] };
	door.setNewOverlay(open);
	assert.deepEqual(
		open.tiles.map((t) => t.tileIndex),
		[0, 0],
		"the new overlay follows the live state, not closedIndex",
	);
	assert.equal(door.overlay, open, "the overlay itself is replaced");
	// Door.cpp:123 keeps the open flag in step with the raw State argument.
	assert.ok(door.Flags & 0x1, "DOOR_OPEN is set after ToggleTiles(1)");
});

test("DoorTrigger.SetState/StatePolygon select the open or closed group and polygon", () => {
	const walls = () => ({
		disabled: null,
		setDisabled(value) {
			this.disabled = value;
		},
	});
	const openPoly = { tag: "open" };
	const closedPoly = { tag: "closed" };
	const openWall = walls();
	const closedWall = walls();
	const trigger = new DoorTrigger(openPoly, [openWall], closedPoly, [closedWall]);

	assert.equal(trigger.statePolygon(), closedPoly, "a fresh trigger is closed");
	assert.equal(trigger.statePolygon(true), openPoly, ":47–50 reads the argument");
	trigger.setState(true, null);
	assert.equal(trigger.statePolygon(), openPoly, "the default reads isOpen");
	assert.equal(openWall.disabled, false, ":30–34 enables the open wall group");
	assert.equal(closedWall.disabled, true, ":36–40 disables the closed one");
	trigger.setState(false, null);
	assert.equal(trigger.statePolygon(), closedPoly);
	assert.equal(openWall.disabled, true, "and the reverse when it closes");
	assert.equal(closedWall.disabled, false);
});
