// r1663 (w10-SCR-1) — pin the `svc().gameDifficulty` seam. Upstream reads CFGCache's
// static directly at every difficulty branch (Actor.cpp:4291 CanGetChunked, :5803
// CheckOnDeath disintegration, :6425 LearnSpell, :8175 AddExperience, all fed by
// UpdateActorConfig at :1623). The port's Actor svc() literal carried the difficulty-mod
// trio but not the difficulty level itself, so the three sites that read
// `svc().gameDifficulty` silently fell back to the `?? 3` default and the configured
// Game Difficulty never reached combat, death or XP. This pins the live key plus its
// three consumers reading the real CFGCache (the pre-existing r1553 test stubs svc(),
// which is exactly how the missing key stayed invisible).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { CFGCache, Difficulty, updateActorConfig } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { DAMAGE } from "../src/includes/damages.js";
import { Actor, IE } from "../src/index.js";

// difflvls.2da: rows are the mod kinds, columns the difficulty level
// (GameData::GetDifficultyMod, GameData.cpp:1003–1017; 1 = XP bonus).
function mkGameData(xpMods = {}) {
	const calls = [];
	return {
		calls,
		getDifficultyMod(mod, difficulty) {
			calls.push([mod, difficulty]);
			if (mod !== 1) return 0;
			return xpMods[difficulty] ?? 0;
		},
	};
}

function mkConfig(levels = {}, extra = {}) {
	// getDictionaryValue/Set mirror boot's Interface dictionary projection
	// (boot.js refreshActorConfig → "Difficulty Level" ↔ game.difficulty).
	const dict = new Map(Object.entries(levels));
	return {
		dict,
		services: {
			getDictionaryValue: (name, def) => dict.get(name) ?? def,
			setDictionaryValue: (name, val) => dict.set(name, val),
			gameData: mkGameData(extra.xpMods),
			game: null,
			applySpell: null,
		},
	};
}

function mkActor(services = {}) {
	const game = {
		gameTime: 100,
		protagonistMode: 0,
		getPC: () => ({ getScriptName: () => "TNO" }),
		time: { day_size: 21600, defaultTicksPerSec: 15, round_size: 6 },
		locals: { updateOrCreate() {}, incrementOrCreate() {} },
		kaputz: { updateOrCreate() {}, incrementOrCreate() {} },
	};
	const a = new Actor({ game, hasFeature: () => false, loadSymbol: () => -1, ...services });
	a.InternalFlags = 0;
	a.LastDamageType = 0;
	a.CurrentAction = null;
	a.getNextAction = () => null;
	a.AppearanceFlags = 0;
	a.getScriptName = () => "MOB01";
	a.Timers = { removalTime: 0 };
	a.clearCurrentStanceAnims = () => {};
	a.clearActions = () => {};
	return a;
}

const savedDifficulty = CFGCache.gameDifficulty;

test("r1663: svc().gameDifficulty is the live CFGCache level, not a built-time snapshot (Actor.cpp:1623, :4291)", () => {
	const a = mkActor();
	CFGCache.gameDifficulty = Difficulty.Normal;
	const svc = a.svc();
	assert.equal(svc.gameDifficulty, Difficulty.Normal, "Normal (2) reaches the svc seam");
	// UpdateActorConfig rewrites the static after the memoised layer exists — upstream
	// reads CFGCache directly, so the seam has to stay live (a getter, not a spread copy).
	CFGCache.gameDifficulty = Difficulty.Hard;
	assert.equal(a.svc(), svc, "same memoised layer (services unchanged)");
	assert.equal(svc.gameDifficulty, Difficulty.Hard, "Hard (4) is visible after the change");
	CFGCache.gameDifficulty = savedDifficulty;
});

test("r1663: UpdateActorConfig maps the Difficulty slider onto CFGCache, and svc() follows (Actor.cpp:1595–1623)", () => {
	const cases = [
		[{ "Difficulty Level": 0 }, Difficulty.Easy], // slider 0 → Easy (1)
		[{ "Difficulty Level": 2 }, Difficulty.Core], // slider 2 → Core (3)
		[{ "Difficulty Level": 4 }, Difficulty.Insane], // slider 4 → Insane (5)
		// Nightmare Mode / HoF pins Insane regardless of the slider (:1590–1600)
		[{ "Difficulty Level": 1, "Nightmare Mode": 1 }, Difficulty.Insane],
		// Story Mode pins Easy (:1602–1608)
		[{ "Difficulty Level": 3, "Story Mode": 1 }, Difficulty.Easy],
	];
	const a = mkActor();
	for (const [levels, expected] of cases) {
		const { services } = mkConfig(levels);
		// Story Mode is latched in CFGCache.storyMode; reset it between cases so the
		// "newMode !== storyMode" arm runs for each expectation.
		CFGCache.storyMode = 0;
		updateActorConfig(services);
		assert.equal(CFGCache.gameDifficulty, expected, `${JSON.stringify(levels)} → ${expected}`);
		assert.equal(a.svc().gameDifficulty, expected, "svc() reflects the update");
	}
	CFGCache.storyMode = 0;
	CFGCache.gameDifficulty = savedDifficulty;
});

test("r1663: CanGetChunked lets PCs chunk only above Normal (Actor.cpp:4291)", () => {
	const a = mkActor();
	a.InParty = true;
	for (const [level, expected] of [
		[Difficulty.Easy, false],
		[Difficulty.Normal, false],
		[Difficulty.Core, true],
		[Difficulty.Hard, true],
		[Difficulty.Insane, true],
	]) {
		CFGCache.gameDifficulty = level;
		assert.equal(a.canGetChunked(), expected, `InParty at difficulty ${level}`);
	}
	// non-party members always chunk (the difficulty gate is PC-only, :4290)
	a.InParty = false;
	CFGCache.gameDifficulty = Difficulty.Easy;
	assert.equal(a.canGetChunked(), true, "non-PC ignores the difficulty gate");
	CFGCache.gameDifficulty = savedDifficulty;
});

test("r1663: CheckOnDeath destroys DESTRUCTIBLE gear only above Core (Actor.cpp:5803)", () => {
	for (const [level, destroyed] of [
		[Difficulty.Core, 0],
		[Difficulty.Hard, 1],
		[Difficulty.Insane, 1],
	]) {
		const a = mkActor();
		const calls = [];
		a.internalDrops = calls;
		a.inventory = { destroyItem: (...args) => calls.push(args) };
		a.InternalFlags = IF.JUSTDIED;
		a.LastDamageType = DAMAGE.DAMAGE_DISINTEGRATE;
		a.dropItem = () => {};
		CFGCache.gameDifficulty = level;
		assert.equal(a.checkOnDeath(), false);
		assert.equal(calls.length, destroyed, `difficulty ${level}`);
		if (destroyed) {
			assert.deepEqual(calls[0], ["", IE_INV_ITEM.DESTRUCTIBLE, ~0]);
		}
	}
	CFGCache.gameDifficulty = savedDifficulty;
});

test("r1663: AddExperience passes the live difficulty to GetDifficultyMod (Actor.cpp:8175)", () => {
	const gameData = mkGameData({ [Difficulty.Hard]: 50 });
	const a = mkActor({ gameData, getWisdomBonus: () => 0, xpCap: [], classcount: 0 });
	a.BaseStats[IE.IE_XP] = 0;
	a.Modified[IE.IE_XP] = 0;
	CFGCache.gameDifficulty = Difficulty.Hard;
	CFGCache.noExtraDifficultyDmg = 0;
	a.addExperience(1000, true);
	assert.deepEqual(gameData.calls, [[1, Difficulty.Hard]], "mod kind 1 at the live level");
	assert.equal(a.BaseStats[IE.IE_XP], 1500, "hard +50 % XP mod is applied, not skipped");

	// Core has no XP mod in this table → the call still carries the live level and
	// yields no bonus (a dead key would have read `undefined`/3 blindly).
	gameData.calls.length = 0;
	CFGCache.gameDifficulty = Difficulty.Core;
	a.BaseStats[IE.IE_XP] = 0;
	a.addExperience(1000, true);
	assert.deepEqual(gameData.calls, [[1, Difficulty.Core]]);
	assert.equal(a.BaseStats[IE.IE_XP], 1000);
	CFGCache.gameDifficulty = savedDifficulty;
});
