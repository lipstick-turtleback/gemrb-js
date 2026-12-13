// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { DF_POSTPONE_SCRIPTS } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { GFFlags, Scriptable, ScriptableType } from "../../../packages/engine/src/index.js";

test("the classic BG1 cutscene exception permits area and proximity slots only", () => {
	const { ST_AREA, ST_PROXIMITY, ST_DOOR, ST_GLOBAL, ST_TRIGGER } = ScriptableType;
	for (const enabled of [false, true]) {
		for (const cutscene of [false, true]) {
			for (const postpone of [false, true]) {
				const visited = [];
				const services = {
					hasFeature: (f) => enabled && f === GFFlags.CUTSCENE_AREASCRIPTS,
					gameControl: {
						inCutscene: () => cutscene,
						getDialogueFlags: () => (postpone ? DF_POSTPONE_SCRIPTS : 0),
					},
				};
				const types = [ST_AREA, ST_PROXIMITY, ST_DOOR, ST_GLOBAL, ST_TRIGGER];
				for (const type of types) {
					assert.ok(Number.isInteger(type));
					const owner = new Scriptable(type, services);
					owner.Scripts[0] = {
						update: () => {
							visited.push(type);
							return false;
						},
					};
					owner.executeScript();
				}
				let expected = types;
				if (cutscene) expected = enabled ? [ST_AREA, ST_PROXIMITY] : [];
				else if (postpone && !enabled) expected = types.slice(1);
				assert.deepEqual(visited, expected, JSON.stringify({ enabled, cutscene, postpone }));
			}
		}
	}
});
