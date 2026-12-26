// SPDX-License-Identifier: GPL-2.0-or-later
// Map::UseExit / MoveToNewArea / RemoveActor feedback (Map.cpp:258–395,2588–2604):
// the party message, the unknown-EveryOne and invalid-map logs reach the real
// displaymsg and Log paths, not unwired service hooks.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	flushLogs,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { AreaMap } from "../src/core/Map.js";
import { CT } from "../src/core/Scriptable/Scriptable.js";
import { HCStrings } from "../src/includes/strrefs.js";

let sink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level <= LogLevel.WARNING) sink?.push([msg.owner, msg.message]);
	},
	flush() {},
});

function captureLogs(fn) {
	const saved = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	const out = [];
	sink = out;
	try {
		fn();
		flushLogs();
	} finally {
		sink = null;
		setMainLogLevel(saved);
	}
	return out;
}

const bareMap = (fields = {}, services = {}) =>
	Object.assign(Object.create(AreaMap.prototype), { services, ...fields });

test("UseExit CT_GO_CLOSER centres the WholeParty message once per round (Map.cpp:362–371)", () => {
	const shown = [];
	const map = bareMap(
		{ lastGoCloser: 0 },
		{ displaymsg: { displayMsgCentered: (...args) => shown.push(args) } },
	);
	const info = { Flags: 0, checkTravel: () => CT.GO_CLOSER };
	const game = { Ticks: 10, time: { round_size: 100 }, everyoneStopped: () => false };
	map.useExit({}, info, game);
	map.useExit({}, info, game);
	assert.deepEqual(shown, [[HCStrings.WholeParty, FT.ANY, GUIColors.WHITE]]);
	assert.equal(map.lastGoCloser, 110);
});

test("UseExit logs an unknown EveryOne value and still travels (Map.cpp:379–390)", () => {
	const moves = [];
	const map = bareMap();
	map.moveToNewArea = (...args) => moves.push(args);
	const info = { Destination: "AR0602", EntranceName: "EXIT", Scripts: [], checkTravel: () => 9 };
	const logs = captureLogs(() => map.useExit({}, info, {}));
	assert.ok(logs.some(([owner, m]) => owner === "Map" && m.includes("Unknown EveryOne value: 9")));
	assert.equal(moves.length, 1);
});

test("MoveToNewArea logs an invalid destination once (Map.cpp:280–283)", () => {
	const map = bareMap({}, {});
	const game = { getMap: () => null, services: {} };
	const logs = captureLogs(() => {
		map.moveToNewArea("NOAREA", "", 0, CT.ACTIVE, {}, game);
		map.moveToNewArea("NOAREA", "", 0, CT.ACTIVE, {}, game);
	});
	assert.deepEqual(
		logs.filter(([, m]) => m.includes("Invalid map")),
		[["Map", "Invalid map: NOAREA"]],
	);
});

test("RemoveActor logs an actor that is not on the map (Map.cpp:2602)", () => {
	const map = bareMap({ actors: [] });
	const logs = captureLogs(() => map.removeActor({}));
	assert.deepEqual(logs, [["Map", "RemoveActor: actor not found?"]]);
});

test("GetItemByDialog spawns the dmhead surrogate beside the mertwyn carrier (Map.cpp:2132–2171)", () => {
	const added = [];
	const area = { addActor: (a, init) => added.push([a, init]) };
	const pc = (carries) => ({
		Pos: { x: 7, y: 9 },
		getCurrentArea: () => area,
		inventory: {
			findItem: (ref) => (carries && ref === "mertwyn" ? 3 : -1),
			getSlotItem: () => ({ ItemResRef: "MERTWYN" }),
		},
	});
	const party = [pc(false), pc(true)];
	const surrogate = {
		setPosition(p, jump) {
			this.at = [p, jump];
		},
	};
	const freed = [];
	const map = bareMap(
		{},
		{
			game: { getPartySize: () => party.length, getPC: (i) => party[i] },
			gameData: {
				getItem: () => ({ Dialog: "DMHEAD" }),
				freeItem: (_item, ref) => freed.push(ref),
				getCreature: (ref) => (ref === "dmhead" ? surrogate : null),
			},
		},
	);
	assert.equal(map.getItemByDialog("dmhead"), surrogate);
	assert.deepEqual(added, [[surrogate, true]]);
	assert.deepEqual(surrogate.at, [party[1].Pos, false]);
	assert.deepEqual(freed, ["MERTWYN"]);
	const logs = captureLogs(() => assert.equal(map.getItemByDialog("other"), null));
	assert.ok(logs.some(([, m]) => m.includes("new candidate item for GetItemByDialog? other")));
});
