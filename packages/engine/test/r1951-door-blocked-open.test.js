// SPDX-License-Identifier: GPL-2.0-or-later
// r1951 — LB-1's eighth file (Door.cpp) and the one defect the read found (DR-1):
// BlockedOpen calls area->GetActorsInRect unconditionally (Door.cpp:215). The port asked for it
// with `area.getActorsInRect?.(…) ?? []`, so an area without the method silently found nobody to
// flag for a jump: the actors standing in a closing door would be crushed with no trace (rule 12).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { DOOR_SLIDE, Door } from "../src/core/Scriptable/Door.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";

let logs = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "Door" && msg.level === LogLevel.WARNING) logs.push(msg.message);
	},
	flush() {},
});

const cell = (x, y) => ({ x, y, toNavmapOrigin: () => ({ x: x * 16, y: y * 12 }) });

function mkDoor(area) {
	const door = new Door({});
	door.area = area;
	door.ID = "d1";
	// One cell stamped with an actor in the closed impeded-block list.
	door.closed_ib = [cell(2, 3)];
	return door;
}

const tileProps = { querySearchMap: () => PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.NPC };

test("r1951 BlockedOpen logs an area that cannot query actors, once per area (DR-1)", () => {
	logs = [];
	const noActorQuery = { tileProps };
	const door = mkDoor(noActorQuery);
	assert.equal(door.blockedOpen(0, 0), false, "nothing can be flagged, so nothing blocks");
	assert.equal(logs.length, 1);
	assert.match(logs[0], /no getActorsInRect/);

	// A second door on the same area does not repeat it — the WeakSet is the dedupe, as with
	// missingStencilReset above it.
	const second = mkDoor(noActorQuery);
	assert.equal(second.blockedOpen(0, 0), false);
	assert.equal(logs.length, 1);

	// And a *different* area is reported on its own.
	assert.equal(
		mkDoor({ tileProps: { querySearchMap: () => PATH_MAP_FLAGS.PASSABLE } }).blockedOpen(0, 0),
		false,
	);
	assert.equal(logs.length, 2);
});

test("r1951 BlockedOpen still flags a free actor with DNJ_JUMP, and honours SLIDE", () => {
	logs = [];
	const flagged = [];
	const actor = {
		getBase: () => 0,
		setBase: (stat, value) => flagged.push([stat, value]),
	};
	const door = mkDoor({
		tileProps,
		getActorsInRect: () => [actor],
	});
	assert.equal(door.blockedOpen(0, 0), true);
	assert.deepEqual(flagged, [[IE.IE_DONOTJUMP, 4]], "DNJ_JUMP (Actor.h:77)");
	assert.deepEqual(logs, []);

	flagged.length = 0;
	door.Flags |= DOOR_SLIDE;
	assert.equal(door.blockedOpen(0, 0), false, "sliding doors never block (:224)");
	assert.equal(flagged.length, 1, "…but the actors are still flagged first");
});
