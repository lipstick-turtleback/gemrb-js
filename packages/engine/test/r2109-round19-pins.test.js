// SPDX-License-Identifier: GPL-2.0-or-later
// r2109 — round 19 pins (audit: docs/engine/archive/audits/audit-round19-doors-combat-sheets-2026-12-16.md).
//
//   D19-F1    a door with no `linkedInfo` must still mark a blank-named region as a door
//             (`Door.cpp:96` looks the name up unconditionally).
//   D19-F3    `importArea` without a `hasFeature` seam must log and answer false, not throw.
//   char19-F1 `Label.SetColor` sets `Label::UseColor` too, or nothing draws (`GUIScript.cpp:1241`).
//   char19-F5 the base-to-hit row (61932) is unconditional on BG2/EE (`GUIREC.py:425–426`).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { Door } from "../src/core/Scriptable/Door.js";
import { InfoPoint } from "../src/core/Scriptable/InfoPoint.js";
import { INFO_DOOR } from "../src/core/Scriptable/Scriptable.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";

function blankRegion() {
	const info = new InfoPoint({ hasFeature: () => false, game: {}, tileProps: null });
	info.Flags = 0;
	info.setScriptName?.("");
	return info;
}

test("D19-F1: a door without linkedInfo still flags a blank-named region as a door", () => {
	const info = blankRegion();
	const area = { tileMap: { getInfoPoint: (name) => (name === "" ? info : null) } };
	const door = new Door({ hasFeature: () => false, game: {} });
	door.LinkedInfo = undefined;
	door.doorTrigger = { setState() {} };
	door.impedeBlocks = () => {};
	door.getCurrentArea = () => area;
	door.Flags = 0; // closed
	door.updateDoor();
	assert.equal(info.Flags & INFO_DOOR, INFO_DOOR, "closed door marks the region (Door.cpp:96)");
	door.Flags |= 1; // DOOR_OPEN
	door.updateDoor();
	assert.equal(info.Flags & INFO_DOOR, 0, "open door clears it");
});

test("D19-F3: importArea without a hasFeature seam logs and answers false, never throws", () => {
	const record = {
		name: "ARRGN",
		header: { areaType: 0, name: "ARRGN" },
		entities: {},
	};
	const map = importArea(record, { game: null, gameData: null });
	assert.ok(map, "the area still imports");
	// The default reaches the map's services, so the region path (InfoPoint.js's
	// `services.hasFeature`) cannot throw the way it used to (D19-F3).
	assert.equal(typeof map.services.hasFeature, "function", "a seam, not undefined");
	assert.equal(map.services.hasFeature(1), false, "every feature test answers false");
});

test("char19-F1/F5: the record sheet's colour and base-to-hit laws", () => {
	const src = readFileSync(new URL("../src/GUIScripts/GUIREC.js", import.meta.url), "utf8");
	// GemRB_Control_SetColor: a LABEL takes the pair AND UseColor (GUIScript.cpp:1238–1241).
	assert.match(src, /setFlags\(LabelFlags\.UseColor, BitOp\.OR\)/);
	assert.match(src, /label\.ControlType === ControlType\.LABEL/);
	// GUIREC.py:425–426 — unconditional on BG2/EE, no `getString(61932)` gate.
	assert.match(
		src,
		/if \(isBG2OrEE\(svc\) \|\| corrects\(svc, "RECORDROWS-1"\)\) \{\n\t\tstats\.push\(\[textRef\(svc, 61932\)/,
	);
	assert.equal(/separateBase/.test(src), false, "the string-presence branch is gone");
	// char19-F4: the three "new in bg2" skill rows are gated on BG2/EE or IWD1 only.
	assert.equal(/isBG2OrEE\(svc\) \|\| isIWD1\(svc\) \|\| splitEE/.test(src), false);
	// char19-F2: the unlocalised Auto-equip tooltip is not upstream (GUIINV.py:63–66).
	const inv = readFileSync(new URL("../src/GUIScripts/GUIINV.js", import.meta.url), "utf8");
	assert.equal(/setTooltip\("Auto-equip"\)/.test(inv), false);
});
