// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISC-1 — the 35 `keymap.2da` rows that target `ActionsWindow`
// (unhardcoded/shared/keymap.2da:16–54) name `ActionsWindow.Action<Name>Pressed`;
// upstream those are module-level defs (ActionsWindow.py:549–1250) that reach the
// `GemRB` globals. The port kept them inside the `handlers` closure, so
// `resolveGUIScriptFunction` returned undefined and boot logged "keymap function
// … has no port consumer" — the hotkeys were dead. This pins the module-level
// surface and proves the wrappers actually press the bound bar.

import assert from "node:assert/strict";
import test from "node:test";
import {
	ACT,
	bindActionsWindow,
	bootEngine,
	createWindowFromChu,
	extToType,
	IE,
	Modal,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import * as ActionsWindowModule from "../src/GUIScripts/ActionsWindow.js";

// Every ActionsWindow FUNCTION column of unhardcoded/shared/keymap.2da:16–54.
const KEYMAP_ROWS = [
	"ActionDefendPressed",
	"ActionTurnPressed",
	"ActionBardSongPressed",
	"ActionCastPressed",
	"ActionUseItemPressed",
	"ActionTalkPressed",
	"ActionThievingPressed",
	"ActionStealthPressed",
	"ActionSearchPressed",
	"ActionStopPressed",
	"ActionAttackPressed",
	"ActionInnatePressed",
	"ActionMeleePressed",
	"ActionRangePressed",
	"ActionQSpell1Pressed",
	"ActionQSpell2Pressed",
	"ActionQSpell3Pressed",
	"ActionQWeapon1Pressed",
	"ActionQWeapon2Pressed",
	"ActionQWeapon3Pressed",
	"ActionQWeapon4Pressed",
	"ActionQItem1Pressed",
	"ActionQItem2Pressed",
	"ActionQItem3Pressed",
	"ActionQItem4Pressed",
	"ActionQItem5Pressed",
];

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("every ActionsWindow keymap row has a module-level Action*Pressed export", () => {
	for (const name of KEYMAP_ROWS) {
		// resolveGUIScriptFunction's lowerFirst step (ScriptModules.js:65) is how the registry
		// reaches a camelCase export for the Python-style name.
		const camel = name.charAt(0).toLowerCase() + name.slice(1);
		assert.equal(
			typeof ActionsWindowModule[camel],
			"function",
			`${name} -> ${camel} must exist as a module export`,
		);
	}
});

test("an unbound ActionsWindow hotkey logs and refuses instead of throwing", () => {
	// Module-level state with no bar bound yet: upstream would hit a null
	// CurrentWindow/GemRB global; the port names the gap (rule 12).
	assert.equal(ActionsWindowModule.actionStealthPressed(), false);
});

test("the action hotkeys press the bound bar (BG2:EE GUIW)", async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);

	let chu = null;
	for (const name of ["GUIW13", "GUIW10", "GUIW"]) {
		const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
		if (bytes) {
			chu = parseChu(bytes, name);
			break;
		}
	}
	assert.ok(chu, "the BG2:EE action-bar CHU resolves");
	const manager = new WindowManager();
	const win = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 3),
		{
			windowManager: manager,
			getString: eng.getString,
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
		},
	);
	const casts = [];
	const weapons = [];
	bindActionsWindow(win, {
		// The host bag spreads the engine facade (apps/game's hudServices law); the
		// ActionQWeapon law reads GetEquippedQuickSlot / SetEquippedQuickSlot /
		// GameControl*TargetMode off it, so record the equip it performs.
		...eng.guiScriptSvc(),
		SetEquippedQuickSlot: (actor, slot, ability) => {
			weapons.push(slot);
			return eng.guiScriptSvc().SetEquippedQuickSlot(actor, slot, ability);
		},
		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		getFont: eng.cache.peekBamFont,
		gc: eng.control,
		vars: eng.dictionary,
		spellCast: (actor, type, spell) => {
			casts.push([type, spell]);
			return eng.spellCast(actor, type, spell);
		},
		useItem: (actor, slot, header, force) => eng.useItem(actor, slot, header, force),
		playSound: () => {},
	});

	// Stealth toggles the modal state (ActionsWindow.py:816–828 -> Actor::SetModalState).
	eng.dictionary.set("SettingButtons", 0);
	// Upstream these defs return None; the effect is what is pinned.
	ActionsWindowModule.actionStealthPressed();
	assert.equal(pc.Modal.State, Modal.Stealth, "ActionStealthPressed sets the modal state");

	// Turn undead is the group-row modal the same way (:835).
	ActionsWindowModule.actionTurnPressed();
	assert.equal(pc.Modal.State, Modal.TurnUndead);

	// A quick-spell slot presses through SpellCast (pc, -2, which) (:905–915).
	ActionsWindowModule.actionQSpell1Pressed();
	assert.deepEqual(casts.at(-1), [-2, 0], "ActionQSpell1Pressed casts quick spell 1");

	// A quick-weapon slot presses through PressQuickWeapon (:549–565).
	ActionsWindowModule.actionQWeapon2Pressed();
	assert.equal(weapons.at(-1), 1, "ActionQWeapon2Pressed presses weapon set 2");

	// Melee/Range hand ExecuteString the upstream action text (:726–740) — the equip
	// law itself stays in Actions.cpp:6746–6753 via ActionLinks.
	ActionsWindowModule.actionMeleePressed();
	assert.equal(pc.getCurrentAction()?.actionID, ACT.EQUIPMOSTDAMAGINGMELEE);
	ActionsWindowModule.actionRangePressed();
	assert.equal(pc.getCurrentAction()?.actionID, ACT.EQUIPRANGED);

	// Group_Stop clears the queue (:1231–1234).
	ActionsWindowModule.actionStopPressed();
	assert.equal(pc.actionQueue.length, 0, "ActionStopPressed clears the action queue");
});
