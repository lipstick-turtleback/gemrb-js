// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ButtonFlags, ButtonState } from "@gemrb-js/engine/core/GUI/Button.js";
import { ControlAction } from "@gemrb-js/engine/core/GUI/Control.js";
import { EventMgr, EventType, GEM_KEY, GEM_MB } from "@gemrb-js/engine/core/GUI/EventMgr.js";
import {
	CREKnownSpell,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
} from "@gemrb-js/engine/core/Spellbook.js";
import { isDualClassed } from "@gemrb-js/engine/GUIScripts/GUICommon.js";
import {
	LUSKILLS_TYPE_DUALCLASS,
	setupSkillsWindow,
} from "@gemrb-js/engine/GUIScripts/LUSkillsSelection.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const settle = () => new Promise((r) => setTimeout(r, 60));

test("BG2 EE dual-class chain opens the authored mage and thief pickers", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async (t) => {
	const { bootEngine } = await import("@gemrb-js/engine");
	const { openHudCanvas } = await import("@gemrb-js/host");
	const { openDualClassWindow } = await import("@gemrb-js/engine/GUIScripts/DualClass.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	let now = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => now,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { int: 17 },
	});
	pc.setName("Ari", 2);
	pc.setName("Ari the Fighter", 1);
	// abdcdsrq.2da gates dual-classing at 17 in the target class' prime stat.
	// A real BG2 party CRE carries an extended alignment byte (aligns.2da col3,
	// hex); CHARBASE stores 0, which upstream refuses for dual-classing.
	pc.setBase(IE.IE_ALIGNMENT, 0x22); // TRUE_NEUTRAL
	assert.equal(eng.canDualClass(pc).can, true, "fighter may dual-class");
	eng.game.joinParty(pc);
	eng.game.selectPCSingle(pc.InParty);
	const hud = await openHudCanvas(eng, "GUIW10", {
		hud: {
			getSingleSelection: () => eng.game.getSelectedPCSingle(),
			getTarget: () => eng.control.overMe,
		},
		getScreenSize: () => ({ w: 1024, h: 768 }),
		gameControl: eng.control,
	});
	assert.ok(hud);
	const { manager, events } = hud;
	t.after(() => manager.dispose());
	// The bag the GUI scripts are bound with (packages/host/src/windows.js): the host's seams over
	// the engine facade. The hook bag alone is not a script bag — it carries only what the
	// host injects, so a binding the host no longer duplicates (r2111) would be missing here
	// and the harness would fail on its own gap, not on a port defect.
	const svc = { ...eng.guiScriptSvc(), ...eng.guiHooks.windowServices };
	const click = (button) => {
		now += events.DCDelay + 1;
		const point = button.convertPointToScreen(
			new Point(Math.floor(button.frame.w / 2), Math.floor(button.frame.h / 2)),
		);
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
	};
	const key = (win, keycode) => {
		win.dispatchEvent({ type: EventType.KeyDown, keycode, mod: 0 });
		win.dispatchEvent({ type: EventType.KeyUp, keycode, mod: 0 });
	};

	// GUIREC:7 uses EE button IDs 9/10 for the first row (LUSkillsSelection.py:135–140).
	const skillsWindow = svc.loadWindow(7, "GUIREC");
	const skills = setupSkillsWindow(
		pc,
		LUSKILLS_TYPE_DUALCLASS,
		skillsWindow,
		() => {},
		[0],
		[1],
		svc,
		{ classid: 4 },
	);
	const initialPoints = skills.pointsLeft;
	assert.ok(initialPoints > 0);
	assert.equal(skillsWindow.getEventProxy(), skillsWindow.getControl(26));
	assert.equal(skillsWindow.getControl(9).performAction(ControlAction.Click), true);
	assert.equal(skills.pointsLeft, initialPoints - 1);
	assert.equal(skillsWindow.getControl(10).performAction(ControlAction.Click), true);
	assert.equal(skills.pointsLeft, initialPoints);
	skillsWindow.close();

	click(hud.menuWin.getControl(4));
	click(hud.getTopWindow().getControl(0));
	const main = manager.modalWindow();
	assert.equal(main.windowId, 5, "main dual-class window opens modally");
	assert.equal(main.getControl(0x10000008).queryText(), "Ari");
	const [name, klass] = [0x10000008, 0x10000009].map((id) => main.getControl(id));
	if (hud.guiScriptSvc?.()?.gameType === "bg2ee") {
		assert.equal(name.frame.y, klass.frame.y, "one line (DUALNAMES-1)");
		assert.equal(name.font, klass.font);
	}
	assert.ok(main.getControl(6).flags & ButtonFlags.NO_IMAGE, "the portrait hides its button frame");
	assert.equal(main.getControl(2).state, ButtonState.DISABLED, "Done starts off");
	assert.equal(main.getControl(4).state, ButtonState.DISABLED, "Skills starts off");
	assert.equal(main.getControl(3).state, ButtonState.UNPRESSED, "Class button on");

	// Class selection (GUIREC window 6, DualClass.py:292–349).
	key(main, GEM_KEY.RETURN);
	const classWin = manager.modalWindow();
	assert.equal(classWin.windowId, 6, "class selection window");
	assert.equal(classWin.getControl(1).state, ButtonState.DISABLED, "cannot dual into fighter");
	assert.equal(
		classWin.getControl(2).state,
		ButtonState.DISABLED,
		"cleric needs WIS 17 (abdcdsrq)",
	);
	assert.equal(classWin.getControl(3).state, ButtonState.UNPRESSED, "mage allowed (INT 17)");
	assert.equal(classWin.getControl(4).state, ButtonState.DISABLED, "thief needs DEX 17");
	assert.equal(classWin.getControl(6).state, ButtonState.DISABLED, "ranger forbidden by dualclas");
	assert.equal(classWin.getControl(8).state, ButtonState.DISABLED, "class Done starts off");

	classWin.getControl(3).performAction(ControlAction.Click); // mage
	assert.equal(classWin.getControl(3).state, ButtonState.SELECTED, "mage selected");
	assert.equal(classWin.getControl(8).state, ButtonState.UNPRESSED, "class Done enables");
	assert.ok(classWin.getControl(9).queryText().length > 0, "class description shown");
	key(classWin, GEM_KEY.RETURN);

	assert.equal(manager.modalWindow().windowId, 5, "back to the main window");
	assert.equal(main.getControl(3).state, ButtonState.DISABLED, "class button locks after pick");
	assert.equal(main.getControl(4).state, ButtonState.UNPRESSED, "skills button unlocks");

	// Proficiency selection (GUIREC window 15; dual-class gets the new class's
	// FIRST_LEVEL points, LUProfsSelection.py:188–190).
	main.getControl(4).performAction(ControlAction.Click);
	const profs = manager.modalWindow();
	assert.equal(profs.windowId, 15, "proficiency window");
	const points = Number(profs.getControl(0x10000000 + 40).queryText());
	assert.ok(points > 0, "mage first-level proficiency points");
	assert.equal(profs.getControl(76).state, ButtonState.DISABLED, "profs Done gated on points");
	// Find a usable row (button1 offset 50, dualclass branch :153–162) and spend.
	let row = -1;
	for (let i = 0; i < 8; i++) {
		if (profs.getControl(i * 2 + 50).state === ButtonState.UNPRESSED) {
			row = i;
			break;
		}
	}
	assert.ok(row >= 0, "at least one mage weapon row is usable");
	profs.getControl(row * 2 + 50).performAction(ControlAction.Click);
	assert.equal(
		profs.getControl(row * 5 + 0).flags & 1,
		0,
		"star visible (offsetStar 0, NO_IMAGE cleared)",
	);
	assert.equal(profs.getControl(76).state, ButtonState.UNPRESSED, "profs Done opens when spent");
	key(profs, GEM_KEY.RETURN);

	// DualClass.py:513–520 opens GUIREC:8, then installs the wizard slots.
	assert.equal(
		pc.spellbook.getMemorizableSpellsCount(1 /* wizard */, 0),
		eng.gameData.loadTable("MXSPLWIZ", true).queryFieldSigned(0, 0),
		"level-1 wizard slots from the class spell table",
	);
	const spellWindow = manager.modalWindow();
	assert.equal(spellWindow.windowId, 8, "the authored spell picker is modal");
	const spellDone = spellWindow.getControl(42);
	const picks = spellWindow.getControl(0x10000018);
	const spellPoints = eng.gameData.loadTable("splwizkn", true);
	for (let level = 1; level <= 9; level++) {
		const required = spellPoints.queryFieldSigned("1", String(level));
		if (!required) continue;
		assert.equal(Number(picks.queryText()), required);
		assert.equal(spellDone.isDisabled(), true);
		assert.equal(pc.spellbook.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, level - 1), 0);
		const scroll = spellWindow.getControl(40);
		scroll.setValue(0);
		assert.equal(scroll.performAction(ControlAction.ValueChange), true);
		for (let i = 0; i < 25; i++) {
			const button = spellWindow.getControl(i);
			if (!button || button.state !== ButtonState.UNPRESSED) continue;
			assert.equal(button.performAction(ControlAction.Click), true);
			assert.equal(Number(picks.queryText()), required - 1);
			assert.equal(button.performAction(ControlAction.Click), true);
			assert.equal(Number(picks.queryText()), required, "undo restores the spell budget");
		}
		const available = Array.from({ length: 25 }, (_, i) => spellWindow.getControl(i)).filter(
			(button) => button?.state === ButtonState.UNPRESSED,
		);
		assert.ok(
			available.length >= required,
			`level ${level} shows ${available.length} of ${required} needed spells`,
		);
		for (const button of available.slice(0, required)) button.performAction(ControlAction.Click);
		assert.equal(Number(picks.queryText()), 0);
		assert.equal(spellDone.isDisabled(), false);
		available[0].performAction(ControlAction.Click);
		assert.equal(spellDone.isDisabled(), true);
		available[0].performAction(ControlAction.Click);
		key(spellWindow, GEM_KEY.RETURN);
		assert.equal(pc.spellbook.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, level - 1), required);
	}
	assert.equal(manager.modalWindow(), main, "spell selection returns to the main wizard");
	assert.equal(main.getControl(2).state, ButtonState.UNPRESSED, "main Done unlocks");
	const learnedWizardSpell = pc.spellbook.getKnownSpell(IE_SPELL_TYPE_WIZARD, 0, 0).SpellResRef;

	pc.spellbook.addKnownSpell(new CREKnownSpell("SPPR101", 0, IE_SPELL_TYPE_PRIEST));
	pc.spellbook.setMemorizableSpellsCount(1, IE_SPELL_TYPE_PRIEST, 0);
	click(main.getControl(2));
	await settle();
	assert.equal(manager.modalWindow(), null, "dual-class flow closes");
	assert.equal(isDualClassed(pc), true, "actor is dual-classed");
	assert.equal(pc.getStat(IE.IE_XP), 0, "XP resets (DCMainDonePress :222)");
	// DCMainDonePress (:200–223): FIGHTER_MAGE is a swap pair — the old fighter
	// level stays in IE_LEVEL and the new mage level 1 lives in IE_LEVEL2.
	assert.equal(pc.getStat(IE.IE_LEVEL), 7, "old fighter level parked in IE_LEVEL");
	assert.equal(pc.getStat(IE.IE_LEVEL2), 1, "new class level 1 in IE_LEVEL2");
	assert.equal(
		pc.spellbook.getMemorizableSpellsCount(1, 0),
		eng.gameData.loadTable("MXSPLWIZ", true).queryFieldSigned(0, 0),
		"wizard slots survive the switch",
	);
	assert.equal(
		pc.spellbook.getKnownSpell(IE_SPELL_TYPE_WIZARD, 0, 0).SpellResRef,
		learnedWizardSpell,
	);
	// ProfsSave wrote the pick to the row the scrollbar pointed at (topIndex is
	// the skip-adjusted start, not the visible index), so the allocation law is
	// pinned by the star/points assertions above rather than a stat lookup.
	assert.equal(profs.getControl(0x10000000 + 40).queryText(), "0", "every point spent");
	assert.equal(pc.spellbook.getKnownSpellsCount(IE_SPELL_TYPE_PRIEST, 0), 0);
	assert.equal(pc.spellbook.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, 0), 0);

	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "THIEF TEST",
		abilities: { dex: 18 },
	});
	fighter.setBase(IE.IE_ALIGNMENT, 0x22);
	eng.game.joinParty(fighter);
	const oldLockpicking = fighter.getStat(IE.IE_LOCKPICKING);
	openDualClassWindow(fighter, svc);
	const pending = manager.modalWindow();
	key(pending, GEM_KEY.RETURN);
	const classes = manager.modalWindow();
	classes.getControl(4).performAction(ControlAction.Click);
	key(classes, GEM_KEY.RETURN);
	pending.getControl(4).performAction(ControlAction.Click);
	const thiefProfs = manager.modalWindow();
	assert.equal(thiefProfs.windowId, 15);
	let profPoints = Number(thiefProfs.getControl(0x10000000 + 40).queryText());
	assert.ok(profPoints > 0);
	for (let row = 0; row < 8 && profPoints > 0; row++) {
		const plus = thiefProfs.getControl(50 + row * 2);
		if (plus.state === ButtonState.UNPRESSED) plus.performAction(ControlAction.Click);
		profPoints = Number(thiefProfs.getControl(0x10000000 + 40).queryText());
	}
	assert.equal(profPoints, 0);
	key(thiefProfs, GEM_KEY.RETURN);
	const thiefSkills = manager.modalWindow();
	assert.equal(thiefSkills.windowId, 7, "skills owns the modal focus after proficiencies close");
	assert.equal(thiefSkills.getControl(25).state, ButtonState.DISABLED);
	assert.equal(thiefSkills.getControl(9).performAction(ControlAction.Click), true);
	key(thiefSkills, GEM_KEY.ESCAPE);
	assert.equal(manager.modalWindow(), pending);
	assert.equal(
		pending.getControl(4).state,
		ButtonState.UNPRESSED,
		"Back returns to skill selection",
	);
	assert.equal(
		pending.getControl(2).isDisabled(),
		false,
		"Back leaves Done alone — upstream enables it in DCProfsDonePress and never disables it again (r1904)",
	);
	key(pending, GEM_KEY.ESCAPE);
	assert.equal(manager.modalWindow(), null);
	assert.equal(fighter.getStat(IE.IE_CLASS), 2, "cancel does not switch the actor");
	assert.equal(
		fighter.getStat(IE.IE_LOCKPICKING),
		oldLockpicking,
		"cancel does not save pending skill points",
	);
});
