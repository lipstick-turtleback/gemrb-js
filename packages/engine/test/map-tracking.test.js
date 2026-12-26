// Map::DisplayTrackString (Map.cpp:3406–3431): the tracking roll and its three feedback lines,
// through the engine DisplayMessage and the token dictionary.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { AreaMap } from "../src/core/Map.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { HCStrings } from "../src/includes/strrefs.js";

function scene(rollValue) {
	const out = [];
	const tokens = new Map();
	const displaymsg = {
		displayConstantStringName: (idx, color, who) => out.push(["const", idx, color, who]),
		displayStringNameRef: (ref, color, who) => out.push(["ref", ref, color, who]),
	};
	const map = new AreaMap("AR9999", null, {
		displaymsg,
		roll: () => rollValue,
		getTokenDictionary: () => tokens,
		getString: (ref) => `tlk${ref}`,
	});
	const ranger = new Actor({});
	ranger.Modified[IE.IE_TRACKING] = 10;
	return { map, ranger, out, tokens };
}

test("a failed roll shows TrackingFailed", () => {
	const { map, ranger, out } = scene(1);
	map.tracking = { text: 500, enabled: 1, difficulty: 0 };
	assert.equal(map.displayTrackString(ranger), true);
	assert.deepEqual(out, [["const", HCStrings.TrackingFailed, GUIColors.LIGHTGREY, ranger]]);
});

test("enabled tracking sets <CREATURE> and shows Tracking; otherwise the raw strref", () => {
	const { map, ranger, out, tokens } = scene(100);
	map.tracking = { text: 500, enabled: 1, difficulty: 0 };
	assert.equal(map.displayTrackString(ranger), false);
	assert.equal(tokens.get("CREATURE"), "tlk500");
	assert.deepEqual(out.at(-1), ["const", HCStrings.Tracking, GUIColors.LIGHTGREY, ranger]);
	map.tracking.enabled = 0;
	map.displayTrackString(ranger);
	assert.deepEqual(out.at(-1), ["ref", 500, GUIColors.LIGHTGREY, ranger]);
});
