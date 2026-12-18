// SPDX-License-Identifier: GPL-2.0-or-later
// Check state that lives outside the control that received the event.
import assert from "node:assert/strict";
import {
	ACT,
	ControlAction as Action,
	CREKnownSpell,
	GEM_MB,
	IE_SPELL_TYPE_WIZARD,
	openInventoryWindow,
} from "@grb/engine";
import { getScriptingView } from "../packages/engine/src/core/GUI/GUIScriptInterface.js";
import { getCurrentContainer, getUseContainer } from "../packages/engine/src/core/Interface.js";

import { setActionLevel } from "../packages/engine/src/GUIScripts/ActionsWindow.js";
import { DeathWindowEnd } from "../packages/engine/src/GUIScripts/GUIWORLD.js";
import { openReformPartyWindow } from "../packages/engine/src/GUIScripts/PartyReform.js";
import { consolidateLoot } from "../packages/engine/src/plugins/GUIScript/GUIScript.js";
export function checkOutcomes(harness, windows, manager, svc, pack, mage) {
	const { engine, video, screenBuffer } = harness;
	const game = engine.game;
	const { partyWin, menuWin, actWin, msgWin } = windows;
	const rows = [];
	function check(w, id, action, expect, verify) {
		const button = w.getControl(id);
		const row = { pack, window: w.windowId, id, action, expect };
		rows.push(row);
		try {
			assert.ok(button, "missing button");
			assert.ok(manager.isOpenWindow(w), "window closed");
			const send = () => assert.ok(button.performAction(action), "action refused");
			verify(send, button);
			screenBuffer.clear();
			video.pushDrawingBuffer(screenBuffer);
			manager.drawWindows(video);
			video.swapBuffers();
			row.reads = 0;
			for (const control of w.controls) {
				const text = control.queryText?.() ?? control.text;
				if (!text) continue;
				assert.doesNotMatch(String(text), /\b(?:NaN|undefined)\b|\[object Object\]|^null$|\uFFFD/);
				row.reads++;
			}
		} catch (e) {
			row.error = e.message;
		}
	}
	windows.refresh();
	for (let i = 0; i < 6; i++) {
		const actor = game.findPC(i + 1);
		const peer = partyWin.getControl(i ? 0 : 1);
		const other = game.findPC(i ? 1 : 2);
		const button = partyWin.getControl(i);
		if (!button?.supportsAction(Action.HoverBegin)) continue;
		for (const action of [Action.Click, Action.ShiftClick, Action.ControlClick]) {
			const toggle = action !== Action.Click;
			check(
				partyWin,
				i,
				action,
				toggle ? "add and remove party selection" : "replace party selection",
				(send) => {
					game.selectActor(other, true, 1);
					send();
					assert.ok(actor.isSelected());
					assert.equal(other.isSelected(), toggle);
					assert.equal(game.selected.length, toggle ? 2 : 1);
					if (toggle) {
						send();
						assert.ok(!actor.isSelected() && other.isSelected());
					}
				},
			);
		}
		check(partyWin, i, Action.HoverBegin, "locate party actor", (send) => {
			send();
			assert.equal(engine.guiScript.gameControl.lastActorID, actor.getGlobalID());
		});
		check(partyWin, i, Action.HoverEnd, "clear located actor", (send) => {
			send();
			assert.equal(engine.guiScript.gameControl.lastActorID, 0);
		});
		for (const action of [Action.DragDropSource, Action.DragDropDest]) {
			check(partyWin, i, action, "exchange party order and restore", (send) => {
				const slot = other.InParty;
				if (action === Action.DragDropSource) {
					send();
					peer.performAction(Action.DragDropDest);
				} else {
					peer.performAction(Action.DragDropSource);
					send();
				}
				assert.equal(actor.InParty, slot);
				assert.equal(other.InParty, i + 1);
				peer.performAction(Action.DragDropSource);
				button.performAction(Action.DragDropDest);
				assert.equal(actor.InParty, i + 1);
				assert.equal(other.InParty, slot);
			});
		}
	}
	const click = (w, i, expect, fn) => {
		if (w?.getControl(i)?.supportsAction(Action.Click)) check(w, i, Action.Click, expect, fn);
	};
	const toggleClock = (send) => {
		const before = engine.isPaused();
		send();
		assert.notEqual(engine.isPaused(), before);
		send();
		assert.equal(engine.isPaused(), before);
	};
	click(menuWin, 9, "toggle pause twice", toggleClock);
	click(actWin, 62, "toggle pause twice", toggleClock);
	for (const [w, id, other] of [
		[menuWin, 10, 60],
		[partyWin, 8, 61],
	]) {
		click(w, id, "minimize side pane", (send) => {
			const h = w.frame.h,
				flags = game.controlStatus;
			send();
			assert.ok(w.frame.h === 5 || game.controlStatus !== flags);
			if (w.frame.h === 5) {
				send();
				assert.equal(w.frame.h, h);
			}
		});
		click(actWin, other, "toggle side pane height", (send) => {
			const h = w.frame.h;
			send();
			assert.notEqual(w.frame.h, h);
			send();
			assert.equal(w.frame.h, h);
		});
	}
	click(msgWin, 3, "contract expanded message log", (send) => {
		msgWin.getControl(0).performAction(Action.Click);
		const h = msgWin.frame.h;
		send();
		assert.ok(msgWin.frame.h < h, "message height did not decrease");
	});
	click(partyWin, 6, "toggle party AI", (send) => {
		const before = game.controlStatus;
		send();
		assert.notEqual(before, game.controlStatus);
		send();
		assert.equal(game.controlStatus, before);
	});
	click(partyWin, 7, "select all six party members", (send) => {
		send();
		assert.equal(game.selected.length, 6);
	});
	click(partyWin, 9, "toggle reveal details", (send) => {
		const gc = engine.guiScript.gameControl;
		const before = gc.revealDetails;
		send();
		assert.notEqual(gc.revealDetails, before);
		send();
	});
	click(menuWin, 11, "schedule party rest", (send) => {
		send();
		assert.equal(game.eventTimer, 2);
		assert.equal(typeof game.eventHandler, "function");
	});
	const book = mage.spellbook,
		type = IE_SPELL_TYPE_WIZARD;
	book.setMemorizableSpellsCount(12, type, 0);
	for (let i = 1; i <= 12; i++) {
		// Identify (110) is inventory-only and BG2:EE has no SPWI109. Populate all twelve slots with field spells.
		const ref = "SPWI" + (i === 9 ? 116 : i === 10 ? 115 : 100 + i);
		if (!book.knowSpell(ref)) book.addKnownSpell(new CREKnownSpell(ref, 0, type));
		engine.memorizeSpell(mage, type, 0, ref);
	}
	book.chargeAllSpells();
	const idx = mage.getActionButtonRow(new Array(12)).indexOf(ACT.CAST);
	const select = () => {
		setActionLevel(0);
		game.selectActor(mage, true, 1);
		game.selectPCSingle(mage.InParty);
		windows.refresh();
	};
	const casts = [];
	const original = engine.spellCast;
	engine.spellCast = (actor, t, i, ...args) => {
		casts.push([t, i]);
		return original(actor, t, i, ...args);
	};
	try {
		for (let i = 0; i < 12; i++) {
			for (const action of [Action.RightClick, Action.Click]) {
				select();
				actWin.getControl(idx).performAction(Action.Click);
				const info = action === Action.RightClick;
				check(
					actWin,
					i,
					action,
					info ? "spell description matches tooltip" : "cast wizard slot and reset spell list",
					(send, c) => {
						casts.length = 0;
						send();
						if (info) {
							const dialog = manager.modalWindow();
							assert.equal(dialog?.windowId, 3);
							try {
								assert.equal(dialog.getControl(0x0fffffff).queryText(), c.tooltip);
								assert.ok(dialog.getControl(3).queryText().length > 0);
								assert.equal(casts.length, 0);
							} finally {
								dialog.close();
								manager.destroyClosedWindows();
							}
						} else {
							assert.deepEqual(casts, [
								[1 << type, i],
								[-1, 0],
							]);
							engine.control.onMouseUp({ x: 0, y: 0, button: GEM_MB.MENU }, 0);
						}
					},
				);
			}
		}
	} finally {
		engine.spellCast = original;
	}
	select();
	const inventory = openInventoryWindow(svc);
	click(menuWin, 0, "close focused inventory", (send) => {
		send();
		assert.ok(!manager.isOpenWindow(inventory));
	});
	if (manager.isOpenWindow(inventory)) inventory.close();
	manager.destroyClosedWindows();
	select();
	consolidateLoot(svc.gs);
	mage.processActions();
	engine.updateGameLoop();
	const pile = getScriptingView(pack, 8);
	assert.ok(pile, "missing loot window");
	click(pile, 62, "toggle pause twice", toggleClock);
	click(pile, 51, "release container and close on update", (send) => {
		assert.ok(getCurrentContainer() && getUseContainer());
		send();
		assert.ok(!getCurrentContainer() && !getUseContainer());
		engine.updateGameLoop();
		assert.ok(!manager.isOpenWindow(pile));
	});
	const exit = [];
	const local = {
		...svc,
		windowManager: manager,
		getWindowPack: () => pack,
		windowPack: () => pack,
		quitGame: () => exit.push("quit"),
		setNextScript: (name) => exit.push(name),
		playMovie: () => 0,
	};
	const reform = openReformPartyWindow(local);
	for (let i = 2; i <= 5; i++)
		click(reform, i, "select protected party member", (send, c) => {
			send();
			assert.equal(c.value, i + 1);
			assert.ok(reform.getControl(15).isDisabled(), "remove enabled");
		});
	reform.close();
	manager.destroyClosedWindows();
	const death = DeathWindowEnd(local);
	click(death, 2, "leave session and queue Start", (send, c) => {
		assert.equal(c.queryText(), svc.getString(15417).toUpperCase());
		send();
		assert.deepEqual(exit, ["quit", "Start"]);
	});
	return rows;
}
