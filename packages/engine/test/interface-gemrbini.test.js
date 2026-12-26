// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the scalar half of Interface::LoadGemRBINI (Interface.cpp:1529–1603).

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import {
	getDictionary,
	loadGemRBFeatures,
	loadGemRBINIScalars,
	setGroundCircle,
} from "../src/core/Interface.js";
import { CFGCache } from "../src/core/Scriptable/Actor.js";
import { Scriptable } from "../src/core/Scriptable/Scriptable.js";
import { UNHARDCODED_BG2 } from "../src/data/unhardcoded/index.js";

const fakeIni = (values) => ({
	getKeyAsInt: (_tag, key, def) => (key in values ? values[key] : def),
	getKeyAsString: (_tag, key, def = "") => (key in values ? values[key] : def),
});

function gameDataSpy() {
	const set = {};
	return {
		set,
		setStepTime: (n) => {
			set.stepTime = n;
		},
		setTextSpeed: (n) => {
			set.textSpeed = n;
		},
	};
}

function withSavedGlobals(fn) {
	const fist = CFGCache.fistStat;
	const voodoo = Scriptable.VOODOO_VISUAL_RANGE;
	const maxOp = getDictionary().get("MaxFXOpcode");
	try {
		fn();
	} finally {
		CFGCache.fistStat = fist;
		Scriptable.VOODOO_VISUAL_RANGE = voodoo;
		if (maxOp === undefined) getDictionary().delete("MaxFXOpcode");
		else getDictionary().set("MaxFXOpcode", maxOp);
		for (let i = 0; i < 3; i++) setGroundCircle(i, null, 0);
	}
}

test("LoadGemRBINI scalars: BG2 gemrb.ini values reach their stores", () => {
	withSavedGlobals(() => {
		const ini = parseIni(UNHARDCODED_BG2["gemrb.ini"]);
		const features = loadGemRBFeatures(ini);
		const gd = gameDataSpy();
		const config = {};
		loadGemRBINIScalars(ini, { gameData: gd, features, config });
		assert.equal(gd.set.stepTime, 566);
		assert.equal(gd.set.textSpeed, 175, "TextScreenSpeed (was left at 0 before)");
		assert.equal(CFGCache.fistStat, IE.IE_CLASS, "FistStat = 232");
		assert.equal(getDictionary().get("MaxFXOpcode"), 317);
		assert.deepEqual(config, { Width: 640, Height: 480 }, "MinWidth/MinHeight floor");
		assert.equal(Scriptable.VOODOO_VISUAL_RANGE, 28, "not PST: default range kept");
	});
});

test("LoadGemRBINI scalars: upstream defaults, PST range and the larger configured size", () => {
	withSavedGlobals(() => {
		const gd = gameDataSpy();
		const config = { Width: 1024, Height: 400 };
		loadGemRBINIScalars(fakeIni({}), {
			gameData: gd,
			features: new Set([GFFlags.PST_STATE_FLAGS]),
			config,
		});
		assert.equal(gd.set.stepTime, 566, ":1558 default");
		assert.equal(gd.set.textSpeed, 100, ":1581 default");
		assert.equal(getDictionary().get("MaxFXOpcode"), 999999, ":1598 default");
		assert.deepEqual(
			config,
			{ Width: 1024, Height: 600 },
			"max(config, Min*) with 800x600 defaults",
		);
		assert.equal(Scriptable.VOODOO_VISUAL_RANGE, 34, "PST_STATE_FLAGS → 34 (:1593–1596)");
	});
});

test("LoadGemRBINI scalars: GroundCircleBAM 'ref/scale' feeds LoadSprites (:1560–1574, :1226–1243)", async () => {
	const { getGroundCircle, loadSprites } = await import("../src/core/Interface.js");
	withSavedGlobals(() => {
		loadGemRBINIScalars(fakeIni({ GroundCircleBAM1: "wmpickl/3", GroundCircleBAM2: "circle2" }), {
			gameData: gameDataSpy(),
			features: new Set(),
		});
		const requested = [];
		const anim = (name, cycles) => ({
			getCycleCount: () => cycles,
			getFrame: (_f, cycle) => `${name}:${cycle}`,
		});
		loadSprites({
			cursorResref: "CURSORS",
			bamFactory: (ref) => {
				requested.push(ref);
				return ref === "CURSORS" ? anim(ref, 50) : anim(ref, 6);
			},
		});
		assert.deepEqual(
			requested,
			["CURSORS", "wmpickl", "circle2"],
			"the '/3' suffix is the scale, not the ref",
		);
		assert.equal(getGroundCircle(0, 5), "wmpickl:5");
		assert.equal(getGroundCircle(1, 0), "circle2:0");
		assert.equal(getGroundCircle(2, 0), null, "no third key: slot stays empty");
	});
});
