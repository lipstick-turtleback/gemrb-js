// SPDX-License-Identifier: GPL-2.0-or-later
// RunFunction argument law (CHU-93/94/95): which GUI-script functions get the facade, the
// call's arguments, or both — and the IWD2 ApplyFeats body that depends on it.
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { getGuiScriptEngine } from "../src/core/Interface.js";
import { resetFeatSpellCache } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { applyFeats } from "../src/GUIScripts/LUCommon.js";
import { dispatchGuiScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

/** A facade that records every member the script reads; calls return 0. */
function recordingSvc(gameType) {
	const reads = [];
	const svc = new Proxy(
		{ gameType },
		{
			get(target, key) {
				if (key in target) return target[key];
				if (typeof key === "string") reads.push(key);
				return () => 0;
			},
		},
	);
	return { svc, reads };
}

test("CHU-94: ApplyFeats is a no-op outside IWD2 (LUCommon.py:461–462)", () => {
	const { svc, reads } = recordingSvc("bg2");
	assert.equal(applyFeats(svc, 10001), undefined);
	assert.deepEqual(reads, [], "nothing on the facade is touched");
});

test("CHU-94: on IWD2 ApplyFeats runs LearnFeatInnates (LUCommon.py:464–465)", () => {
	resetFeatSpellCache();
	const { svc, reads } = recordingSvc("iwd2");
	// a global id (>= 1000) is not a party member, so the fixed feat spells are set (:195–206)
	applyFeats(svc, 10001);
	assert.ok(reads.includes("HasFeat"), `SetSpell checked the feats — read ${reads.join(",")}`);
	assert.ok(reads.includes("HasResource"), "the payload cache was filled (:216–220)");
	resetFeatSpellCache();
});

test("CHU-93/94: the dispatch law hands LUCommon the facade and the id", () => {
	resetFeatSpellCache();
	const { svc, reads } = recordingSvc("iwd2");
	dispatchGuiScriptFunction("LUCommon", "ApplyFeats", "iwd2", svc, 10001);
	assert.ok(reads.length > 0, "the facade arrived; before, the id took its place");
	resetFeatSpellCache();
});

test("CHU-95: DeathWindowPlot with no arguments gets the facade, and a stray argument cannot replace it", () => {
	const calls = [];
	const svc = {
		gameType: "iwd2",
		dictionary: { set: (k, v) => calls.push([k, v]) },
		loadMusicPL() {},
		setTimedEvent() {},
	};
	dispatchGuiScriptFunction("GUIWORLD", "DeathWindowPlot", "iwd2", svc);
	assert.deepEqual(calls, [["QuitGame1", 32848]], "GUIWORLD.py:80–84 ran on the facade");
	// upstream's report_error `false` used to take the facade's place, so the window never recorded
	// its reason; GUIWORLD now always gets the facade first (r2200, GameOver's own text)
	dispatchGuiScriptFunction("GUIWORLD", "DeathWindowPlot", "iwd2", svc, false);
	assert.equal(calls.length, 2, "the facade arrived beside the argument");
});

test("CHU-93: the engine's RunFunction follows the dispatch law", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const engine = getGuiScriptEngine();
	assert.ok(engine, "boot installs core->GetGUIScriptEngine()");
	// LUCommon.ApplyFeats(svc, id): with the id as its argument it must still get a facade
	// carrying the game type; before CHU-93 `svc` was the number and isIWD2 read off it.
	assert.doesNotThrow(() => engine.runFunction("LUCommon", "ApplyFeats", [10001], true));
	// a non-list (Actor.cpp:5787's report flag alone) means no arguments
	assert.doesNotThrow(() => engine.runFunction("Game", "GameExpansion", false));
	assert.ok(eng.game, "the booted game is intact");
});
