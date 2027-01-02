// SPDX-License-Identifier: GPL-2.0-or-later
// r2126 — round-34 pins from two open ledger rows, both on the action bar.
//
// LC-F3: `ActionsWindow.py` guards most `Action*Pressed` handlers with `GetVar("SettingButtons")`
// so a configure-mode click saves the action; `ActionDancePressed` (:877–882) and
// `ActionQSpellPressed` (:596–601) are **not** guarded — a left click still dances/casts there and
// only a quick spell's right press opens the configuration (:603–611). The port wrapped all of
// them, so in configure mode Dance and the three quick-spell slots saved instead of performing.
//
// LC-F4: `CanUseActionButton` (:1405–1432) branches on `GameCheck.IsIWD2()`. IWD2 tests the
// *skills* (`IE_STEALTH + IE_HIDEINSHADOWS`, `IE_LOCKPICKING + IE_PICKPOCKET`, and SEARCH = 1 for
// everyone, `:1408–1414`); the other games test class **levels**, so an inactive dual class keeps
// its buttons. The port used levels for IWD2 too, so an untrained IWD2 thief showed a live Stealth
// button and a trained non-thief a dead one.
import assert from "node:assert/strict";
import test from "node:test";
import * as Links from "../src/core/GameScript/ActionLinks.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";
import { ACT } from "../src/core/Scriptable/PCStatStruct.js";
import {
	CONFIGURABLE_ACTION_HANDLERS,
	canUseActionButton,
} from "../src/GUIScripts/ActionsWindow.js";
import { Actor, IE } from "../src/index.js";

/** A pc whose class levels and skills can be set independently, as the two arms need. */
function mkPc({ levels = {}, skills = {} } = {}) {
	const stats = new Map(Object.entries(skills).map(([k, v]) => [Number(k), v]));
	return {
		getClassLevel: (cls) => levels[cls] ?? 0,
		getStat: (stat) => stats.get(stat) ?? 0,
	};
}

const IWD2 = { gameType: "iwd2" }; // GameCheck.gameType/`isIWD2`
const BG2 = { gameType: "bg2ee" };

test("LC-F4: IWD2 gates the stealing buttons on skills, the other games on levels", () => {
	// A level-5 IWD2 thief who never trained the skills: upstream answers false for stealth.
	// IS.THIEF is 2 in the bar's own table (`IS` of actions/common.js)
	const untrained = mkPc({ levels: { 2: 5 }, skills: {} });
	assert.equal(canUseActionButton(untrained, ACT.STEALTH, IWD2), false, "no skill points");
	assert.equal(canUseActionButton(untrained, ACT.THIEVING, IWD2), false, "no skill points");
	// The same character on BG2:EE keeps both buttons, because levels are the test there.
	assert.equal(canUseActionButton(untrained, ACT.STEALTH, BG2), true, "class level 5");
	assert.equal(canUseActionButton(untrained, ACT.THIEVING, BG2), true, "class level 5");

	// A trained IWD2 non-thief: upstream enables the buttons the level test would refuse.
	const trained = mkPc({
		levels: {},
		skills: { [IE.IE_STEALTH]: 10, [IE.IE_HIDEINSHADOWS]: 5, [IE.IE_LOCKPICKING]: 1 },
	});
	assert.equal(canUseActionButton(trained, ACT.STEALTH, IWD2), true, "10 + 5 stealth");
	assert.equal(canUseActionButton(trained, ACT.THIEVING, IWD2), true, "1 + 0 lockpicking");
	assert.equal(canUseActionButton(trained, ACT.STEALTH, BG2), false, "no levels on BG2");

	// Searching is every IWD2 character's business (:1413–1414).
	assert.equal(canUseActionButton(mkPc(), ACT.SEARCH, IWD2), true);
	assert.equal(canUseActionButton(mkPc(), ACT.SEARCH, BG2), false);

	// A non-thief on BG2:EE: the three button types stay dead, and an unknown type is dead too.
	const fighter = mkPc({ levels: { 0: 9 } }); // IS.FIGHTER
	for (const type of [ACT.STEALTH, ACT.THIEVING, ACT.SEARCH, 999]) {
		assert.equal(canUseActionButton(fighter, type, BG2), false, `type ${type}`);
	}
	// IWD2's own level-based classes are irrelevant to the skill test: a level-9 fighter there can
	// still not sneak without points, and its SEARCH answers 1 regardless.
	assert.equal(canUseActionButton(fighter, ACT.STEALTH, IWD2), false);
	assert.equal(canUseActionButton(fighter, ACT.SEARCH, IWD2), true);
});

test("LC-F3: Dance and the quick-spell slots are not configurable actions", () => {
	// The wrap's table is the law: it must hold exactly the handlers upstream guards.
	assert.deepEqual(Object.keys(CONFIGURABLE_ACTION_HANDLERS).sort(), [
		"BardSongPressed",
		"CastPressed",
		"InnatePressed",
		"SearchPressed",
		"SkillsPressed",
		"StealthPressed",
		"TamingPressed",
		"ThievingPressed",
		"UseItemPressed",
		"WildernessPressed",
	]);
	for (const handler of ["DancePressed", "QSpell1Pressed", "QSpell2Pressed", "QSpell3Pressed"]) {
		assert.equal(handler in CONFIGURABLE_ACTION_HANDLERS, false, `${handler} stays unguarded`);
	}
	// The quick-spell and dance actions are real actions, so a configure-mode click performs them.
	assert.equal(CONFIGURABLE_ACTION_HANDLERS.QSpell1Pressed, undefined);
	assert.equal(CONFIGURABLE_ACTION_HANDLERS.DancePressed, undefined);
});

test("PARTY-AI-ACTIONS-2: the unbound EE names fall through to the dispatcher's unknown arm", () => {
	// GameScript.cpp:2318–2323 — an id with no action installs `NoAction`, logs
	// `Unknown Action: <id> <name>` once and releases the current action. The port bound these
	// three as silent no-ops, so no log line ever appeared (rule 12).
	const names = new Set(
		Object.values(Links)
			.filter(Array.isArray)
			.flat()
			.filter((e) => Array.isArray(e) && typeof e[0] === "string")
			.map(([name]) => name),
	);
	for (const name of ["continuegame", "disableai", "waitforvoicechannel"]) {
		assert.equal(names.has(name), false, `${name} stays unbound, as in the oracle table`);
	}
	// The dispatcher keeps its arm: an unknown id logs once and then answers from NoAction.
	const logs = [];
	const rt = new ScriptRuntime({ log: (level, message) => logs.push([level, message]) });
	rt.actions = [null];
	rt.getActionName = () => "ContinueGame()";
	const sender = new Actor({});
	let released = 0;
	sender.releaseCurrentAction = () => released++;
	rt.executeAction(sender, { actionID: 0, objects: [] });
	rt.executeAction(sender, { actionID: 0, objects: [] });
	// The first use releases inside the unknown arm (GameScript.cpp:2322); the second runs the
	// installed NoAction and then the dispatcher's own release (:2296–2304) — twice, as upstream.
	assert.equal(released, 2, "each dispatch releases, once from each arm");
	assert.equal(
		logs.filter(([, m]) => /Unknown Action: 0 ContinueGame/.test(m)).length,
		1,
		"one line, not one per use",
	);
});
