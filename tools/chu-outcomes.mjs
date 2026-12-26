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
} from "@gemrb-js/engine";
import { getScriptingView } from "../packages/engine/src/core/GUI/GUIScriptInterface.js";
import { getCurrentContainer, getUseContainer } from "../packages/engine/src/core/Interface.js";
import { SLOT } from "../packages/engine/src/core/Inventory.js";
import { LogLevel } from "../packages/engine/src/core/Logging/Logger.js";
import { log as Log } from "../packages/engine/src/core/Logging/Logging.js";
import { Point } from "../packages/engine/src/core/Region.js";
import { setActionLevel } from "../packages/engine/src/GUIScripts/ActionsWindow.js";
import { getStoreSession } from "../packages/engine/src/GUIScripts/GUISTORE.js";
import { DeathWindowEnd, GetContinueWindow } from "../packages/engine/src/GUIScripts/GUIWORLD.js";
import { openReformPartyWindow } from "../packages/engine/src/GUIScripts/PartyReform.js";
import { IE } from "../packages/engine/src/includes/ie_stats.js";
import {
	consolidateLoot,
	getSlotItem,
	getSlotType,
} from "../packages/engine/src/plugins/GUIScript/GUIScript.js";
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
	checkInventory();
	select();
	consolidateLoot(svc.gs);
	mage.processActions();
	engine.updateGameLoop();
	const pile = getScriptingView(pack, 8);
	assert.ok(pile, "missing loot window");
	click(pile, 62, "toggle pause twice", toggleClock);
	// Container.py:263–272 / 249–261: a slot click writes its LeftIndex/RightIndex through
	// Button::DoToggle (Button.cpp:501–505) before the handler reads it, so these rows release
	// the mouse on the button instead of calling the action directly.
	const release = (c) => c.onMouseUp(new Point(1, 1), { button: GEM_MB.ACTION, repeats: 1 });
	const taker = game.getFirstSelectedPC(false);
	const pileItems = () => getCurrentContainer()?.inventory.Slots.filter(Boolean).length ?? 0;
	const carried = () => taker.inventory.Slots.filter(Boolean).length;
	const groundButton = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
		.map((i) => pile.getControl(i))
		.find((c) => c?.supportsAction(Action.Click));
	check(pile, groundButton?.controlId ?? 0, Action.Click, "take a pile item into the pack", () => {
		assert.ok(groundButton, "no pile item to take");
		const [items, held] = [pileItems(), carried()];
		release(groundButton);
		assert.equal(pileItems(), items - 1);
		assert.equal(carried(), held + 1);
	});
	const packButton = [10, 11, 12, 13]
		.map((i) => pile.getControl(i))
		.find((c) => c?.supportsAction(Action.Click));
	check(pile, packButton?.controlId ?? 10, Action.Click, "drop a pack item on the pile", () => {
		assert.ok(packButton, "no pack item to drop");
		const [items, held] = [pileItems(), carried()];
		release(packButton);
		assert.equal(pileItems(), items + 1);
		assert.equal(carried(), held - 1);
	});
	click(pile, 51, "release container and close on update", (send) => {
		assert.ok(getCurrentContainer() && getUseContainer());
		send();
		assert.ok(!getCurrentContainer() && !getUseContainer());
		engine.updateGameLoop();
		assert.ok(!manager.isOpenWindow(pile));
	});
	/** Item moves through GUIINV's own pick-up and drop handlers (InventoryCommon.py). */
	function checkInventory() {
		const hero = game.findPC(1);
		game.selectActor(hero, true, 1);
		game.selectPCSingle(hero.InParty);
		const win = openInventoryWindow(svc);
		const gs = svc.gs;
		const slots = [];
		// GUIINV.py: the slot table names each slot's button (GetSlotType ID).
		const count = getSlotType(gs, -1).Count;
		for (let i = 0; i < count; i++) {
			const type = getSlotType(gs, i + 1, hero);
			const c = type.ID ? win.getControl(type.ID) : null;
			if (!c) continue;
			const item = hero.inventory.isSlotEmpty(type.Slot)
				? null
				: hero.inventory.getSlotItem(type.Slot);
			slots.push({ c, index: i, slot: type.Slot, type: type.Type, item });
		}
		const held = () => getSlotItem(gs, null, 0)?.ItemResRef ?? null;
		const at = (s) =>
			hero.inventory.isSlotEmpty(s.slot) ? null : hero.inventory.getSlotItem(s.slot).ItemResRef;
		const source = slots.find((s) => s.item && s.type & SLOT.WEAPON);
		const helm = slots.find((s) => !s.item && s.type === SLOT.HELM);
		const weapon = slots.find((s) => !s.item && s.type === SLOT.WEAPON && s !== source);
		const ref = source?.item?.ItemResRef;
		const row = (c, action, expect, fn) => {
			const r = { pack, window: win.windowId, id: c?.controlId, action, expect };
			rows.push(r);
			try {
				assert.ok(c, "missing slot");
				fn();
			} catch (e) {
				r.error = e.message;
			}
		};
		row(source?.c, Action.RightClick, "item information names the item", () => {
			assert.ok(source.c.performAction(Action.RightClick), "action refused");
			const info = manager.modalWindow();
			assert.ok(info && info !== win, "no item window");
			try {
				const name = engine.getString(gs.gameData.getItem(ref, true).getItemName(true));
				const texts = [...info.controls].map((c) => String(c.queryText?.() ?? ""));
				assert.ok(
					texts.some((t) => t.includes(name)),
					`no control shows ${name}`,
				);
			} finally {
				info.close();
				manager.destroyClosedWindows();
			}
		});
		row(source?.c, Action.Click, "pick up the equipped weapon", () => {
			assert.ok(source.c.performAction(Action.Click), "action refused");
			assert.equal(held(), ref);
			assert.equal(at(source), null);
		});
		// InventoryCommon.py:790 — every slot drops through IE_ACT_DRAG_DROP_DST; an empty
		// slot has no OnPress (:844).
		row(helm?.c, Action.DragDropDest, "refuse a weapon in the helmet slot", () => {
			assert.ok(helm.c.performAction(Action.DragDropDest), "action refused");
			assert.equal(at(helm), null, "helmet slot accepted a weapon");
			assert.equal(held(), ref, "the weapon left the cursor");
		});
		// GUIScript.cpp:9557–9566 — CanUseItemType applies the class bits: a fighter/druid
		// cannot wield a long sword, and the drop fails without moving the cursor item.
		row(weapon?.c, Action.DragDropDest, "refuse a weapon the class cannot use", () => {
			const it = gs.gameData.getItem(ref, true);
			assert.equal(gs.itemTypes.canUseItemType(SLOT.WEAPON, it, hero, false), 0, "fixture: usable");
			assert.ok(weapon.c.performAction(Action.DragDropDest), "action refused");
			assert.equal(at(weapon), null);
			assert.equal(held(), ref);
		});
		// Pass the item: select a fighter while it is on the cursor, then equip it there.
		const fighter = game.pcs.find((a) => a !== hero && a.getStat(IE.IE_CLASS) === 2);
		// The portrait click's path: select, then the loop's EF_SELECTION runs the inventory's
		// SelectionChangeHandler (GUICommonWindows.py:343–363).
		const refresh = (pc) => {
			partyWin.getControl(pc.InParty - 1).performAction(Action.Click);
			engine.updateGameLoop();
			assert.equal(game.getSelectedPCSingle(), pc, "portrait did not select");
		};
		const fighterAt = (entry) => {
			const t = getSlotType(gs, entry.index + 1, fighter);
			return fighter.inventory.isSlotEmpty(t.Slot)
				? null
				: fighter.inventory.getSlotItem(t.Slot).ItemResRef;
		};
		const weapons = slots.filter((x) => x.type === SLOT.WEAPON);
		const full = weapons.find((x) => fighter && fighterAt(x));
		const empty = weapons.find((x) => fighter && !fighterAt(x));
		row(empty?.c, Action.DragDropDest, "equip the held weapon on another party member", () => {
			assert.ok(fighter, "no fighter in the party");
			refresh(fighter);
			assert.equal(held(), ref, "selection change dropped the cursor item");
			assert.ok(empty.c.performAction(Action.DragDropDest), "action refused");
			assert.equal(fighterAt(empty), ref);
			assert.equal(held(), null);
		});
		// GUIScript.cpp:9589–9600 — an occupied slot swaps: the old item goes on the cursor.
		row(full?.c, Action.DragDropDest, "swap with an occupied weapon slot", () => {
			const old = fighterAt(full);
			assert.ok(empty.c.performAction(Action.Click), "pick up refused");
			assert.ok(full.c.performAction(Action.DragDropDest), "action refused");
			assert.equal(fighterAt(full), ref);
			assert.equal(held(), old);
			assert.ok(empty.c.performAction(Action.DragDropDest), "drop refused");
			assert.equal(fighterAt(empty), old);
			assert.equal(held(), null);
			// Undo the swap so the fighter keeps its own weapon in its own slot.
			assert.ok(full.c.performAction(Action.Click), "pick up refused");
			assert.ok(empty.c.performAction(Action.DragDropDest), "swap back refused");
			assert.ok(full.c.performAction(Action.DragDropDest), "drop back refused");
			assert.equal(fighterAt(full), old);
			assert.equal(fighterAt(empty), ref);
			assert.equal(held(), null);
		});
		// The CRE equipped a sword the class cannot use; the GUI will not re-equip it, so
		// the owner takes it back into the backpack, which accepts anything.
		const backpack = slots.find((x) => x.type === -1 && !x.item);
		row(backpack?.c, Action.DragDropDest, "return the weapon to its owner's backpack", () => {
			assert.ok(empty.c.performAction(Action.Click), "pick up refused");
			assert.equal(fighterAt(empty), null);
			refresh(hero);
			assert.ok(source.c.performAction(Action.DragDropDest), "action refused");
			assert.equal(at(source), null, "the class check let the sword back into the equip slot");
			assert.ok(backpack.c.performAction(Action.DragDropDest), "drop refused");
			assert.equal(at(backpack), ref);
			assert.equal(held(), null);
		});
		if (held())
			Log(LogLevel.ERROR, "chu-outcomes", "inventory check left {} on the cursor", held());
		win.close();
		manager.destroyClosedWindows();
	}

	checkRecords();
	checkDialog();
	checkDialogReply();
	/** DialogHandler.cpp:432–438: a numbered reply on the message text area chooses its transition. */
	function checkDialogReply() {
		const handler = engine.dialogHandler;
		const speaker = game.findPC(2);
		const area = speaker.getCurrentArea();
		const r = {
			pack,
			window: "MsgSys",
			id: 0,
			action: "select",
			expect: "a numbered reply is printed and chosen",
		};
		rows.push(r);
		const ta = getScriptingView("MsgSys", 0);
		let guest = null;
		try {
			assert.ok(ta, "no message text area");
			// AR0601 has no stranger whose opening has replies. The campaign template holds
			// the recruitable NPCs; place each beside the party in turn (fixture setup) and
			// talk to the first whose opening state lists replies. Bound: the template's NPCs.
			for (const npc of game.npcs.filter((a) => !a.InParty && a.getDialog(0))) {
				area.addActor(npc, true);
				npc.setPosition?.(speaker.Pos, true);
				handler.dictionary.set("DialogChoose", -1);
				if (handler.initDialog(speaker, npc, npc.getDialog(0))) {
					engine.updateGameLoop();
					engine.updateGameLoop();
					if ((ta.selectOptions?.numOpts?.() ?? 0) > 0) {
						guest = npc;
						break;
					}
					if (handler.inDialog(speaker)) handler.endDialog(true);
					engine.updateGameLoop();
				}
				area.removeActor(npc);
			}
			assert.ok(guest, "no template NPC opened on a state with replies");
			const state = handler.ds;
			const options = ta.selectOptions.numOpts();
			const text = engine.getString(state.transitions[ta.values[0]].textStrRef);
			r.detail = `${guest.creResRef} ${guest.getDialog(0)}: ${options} replies`;
			// DialogHandler.cpp:436–438 — the Select action calls DialogChoose with the value.
			ta.selectAvailableOption(0);
			engine.updateGameLoop();
			assert.ok(ta.text.includes(text), "the chosen reply was not printed");
			assert.ok(handler.ds !== state || !handler.inDialog(speaker), "the reply did not advance");
		} catch (e) {
			r.error = e.message;
		} finally {
			if (handler.inDialog?.(speaker)) handler.endDialog?.(true);
			engine.updateGameLoop();
			if (guest && area.actors.includes(guest)) area.removeActor(guest);
		}
	}
	/** DialogHandler.cpp:264–435: the message window lists the replies, and picking one moves on. */
	function checkDialog() {
		const handler = engine.dialogHandler;
		// AR0601's mephits carry no dialog; Jaheira (PC 1) does, so another PC talks to her.
		const speaker = game.findPC(2);
		const area = speaker.getCurrentArea?.() ?? game.getCurrentArea?.();
		const r = {
			pack,
			window: "MsgSys",
			id: 0,
			action: "dialog",
			expect: "dialog lists replies and a choice advances it",
		};
		rows.push(r);
		try {
			const npc = area.getAllActors().find((a) => a !== speaker && a.getDialog(0));
			assert.ok(npc, "no actor with a dialog in the area");
			r.detail = `${npc.getScriptName?.() ?? npc.getName()} ${npc.getDialog(0)}`;
			// GSUtils BeginDialog (GameScript/GSUtils.cpp): DialogChoose = -1, then InitDialog.
			// The loop's HandleGUIBehaviour runs GUIWORLD.DialogStarted and the first
			// DialogChoose (Interface.cpp:1924–1955).
			handler.dictionary.set("DialogChoose", -1);
			assert.ok(handler.initDialog(speaker, npc, npc.getDialog(0)), "initDialog refused");
			// HandleGUIBehaviour reads the dialogue flags before DialogChoose sets
			// DF_OPENCONTINUEWINDOW (Interface.cpp:1919), so that window opens a tick later.
			engine.updateGameLoop();
			engine.updateGameLoop();
			const ta = getScriptingView("MsgSys", 0);
			assert.ok(ta, "no message text area");
			assert.ok(
				ta.text.includes(engine.getString(handler.ds.StrRef)),
				"the NPC line was not printed",
			);
			const state = handler.ds;
			const options = ta.selectOptions?.numOpts?.() ?? 0;
			r.detail += ` options=${options}`;
			if (options > 0) {
				ta.selectAvailableOption(0);
			} else {
				// DialogHandler.cpp:398–416: a textless transition opens the Continue or End
				// button (GUIWORLD.py:81–105), whose press sets DialogChoose for the loop.
				const button = GetContinueWindow()?.getControl(0);
				assert.ok(button, "no continue window");
				assert.ok(button.isVisible() && !button.isDisabled(), "continue button hidden");
				const label = button.queryText?.() ?? button.text;
				assert.ok(
					[9371, 9372].some((ref) => label === engine.getString(ref).toUpperCase()),
					`button reads ${label}`,
				);
				r.detail += ` button=${label}`;
				assert.ok(button.performAction(Action.Click), "action refused");
			}
			// The press only sets DialogChoose; the next loop tick applies it.
			engine.updateGameLoop();
			if (r.detail.endsWith(engine.getString(9371).toUpperCase()))
				assert.ok(!handler.inDialog(speaker), "End did not close the dialog");
			else assert.notEqual(handler.ds, state, "the choice did not advance");
		} catch (e) {
			r.error = e.message;
		} finally {
			if (handler.inDialog?.(speaker)) handler.endDialog?.(true);
			engine.updateGameLoop();
		}
	}
	/** GUIREC.py:33–215: the sheet follows the selected PC and each button opens its page. */
	function checkRecords() {
		const [first, second] = [game.findPC(1), game.findPC(2)];
		game.selectActor(first, true, 1);
		game.selectPCSingle(first.InParty);
		const rec = windows.toggleRecords();
		const name = () => rec.getControl(0x1000000e)?.queryText();
		const overview = () => rec.getControl(45)?.queryText();
		const opened = (fn) => {
			const before = new Set(manager.windows);
			fn();
			return manager.windows.filter((w) => !before.has(w) && manager.isOpenWindow(w));
		};
		const closeNew = (list) => {
			for (const w of list) w.close();
			manager.destroyClosedWindows();
		};
		check(partyWin, 1, Action.Click, "records sheet follows the selected PC", (send) => {
			assert.equal(name(), first.getName());
			const text = overview();
			// Game::SelectActor raises EF_SELECTION; the loop's HandleEvents runs
			// GUICommonWindows.SelectionChanged and the top window's handler (GUICommonWindows.py:343–363).
			send();
			engine.updateGameLoop();
			assert.equal(name(), second.getName());
			assert.notEqual(overview(), text, "description kept the previous PC");
			partyWin.getControl(0).performAction(Action.Click);
			engine.updateGameLoop();
			assert.equal(name(), first.getName());
		});
		for (const [id, expect] of [
			[1, "information opens the party statistics"],
			[52, "kit information opens its window"],
			[50, "customize opens its window"],
		])
			check(rec, id, Action.Click, expect, (send) => {
				const added = opened(send);
				try {
					assert.ok(added.length > 0, "no window opened");
					assert.ok(manager.isOpenWindow(rec), "records closed");
				} finally {
					closeNew(added);
				}
			});
		check(rec, 51, Action.Click, "reform closes the sheet and opens the reform page", (send) => {
			const added = opened(send);
			manager.destroyClosedWindows();
			try {
				assert.ok(!manager.isOpenWindow(rec), "records stayed open");
				assert.ok(added.length > 0, "no reform window");
			} finally {
				closeNew(added);
			}
		});
		if (manager.isOpenWindow(rec)) rec.close();
		manager.destroyClosedWindows();
	}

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

/**
 * A purchase and a sale through the shopping window's own buttons (GUISTORE.py:1066–1133):
 * Buy debits the quoted price and puts the item in the backpack; Sell credits SellSum and
 * hands the item back to the store; Done (GUISTORE:3 control 0) closes the pane.
 */
export async function checkStore(windows, manager, engine, pack, ref = "ROGER") {
	const game = engine.game;
	const rows = [];
	const row = (win, id, action, expect, fn) => {
		const r = { pack, window: win?.windowId, id, action, expect };
		rows.push(r);
		try {
			assert.ok(win, "missing window");
			fn(win.getControl(id));
		} catch (e) {
			r.error = e.message;
		}
	};
	const hero = game.findPC(1);
	game.selectActor(hero, true, 1);
	game.selectPCSingle(hero.InParty);
	game.partyGold = 50000;
	const bar = await windows.openStore(ref);
	const shop = getScriptingView("WIN_TOP", 0);
	const session = getStoreSession();
	const name = (entry) =>
		engine.getString(
			engine.gameData.getItem(entry.ItemResRef, true).getItemName(Boolean(entry.Flags & 1)),
		);
	const count = (resref) =>
		hero.inventory.Slots.filter((it) => it?.ItemResRef?.toUpperCase() === resref).length;
	const visible = (base) =>
		[0, 1, 2, 3, 4, 5]
			.map((i) => shop?.getControl(base + i))
			.filter((c) => c && c.state !== 3 /* DISABLED */ && c.tooltip);
	// The first affordable, droppable stock row the store sells (GUISTORE.py:1679 SHOP_BUY).
	const stock = visible(5).find((c) => {
		const entry = session.store.items[c.value - 1 + engine.guiScript.getVar("LeftTopIndex")];
		return entry && session.purchasePrice(entry, hero) <= game.partyGold;
	});
	let bought = null;
	let price = 0;
	row(shop, stock?.controlId ?? 5, Action.Click, "select stock and quote its price", (c) => {
		assert.ok(stock, "no selectable stock row");
		assert.ok(c.performAction(Action.Click), "action refused");
		bought = session.store.items.find((e) => name(e) === c.tooltip);
		assert.ok(bought, `no stock entry named ${c.tooltip}`);
		price = session.purchasePrice(bought, hero) || 1;
		assert.equal(shop.getControl(0x1000002b).queryText(), String(price));
	});
	const resref = bought?.ItemResRef?.toUpperCase();
	const had = resref ? count(resref) : 0;
	row(shop, 2, Action.Click, "buy debits gold and fills the backpack", (c) => {
		assert.ok(bought, "nothing selected");
		const gold = game.partyGold;
		assert.ok(c.performAction(Action.Click), "action refused");
		assert.equal(game.partyGold, gold - price);
		assert.equal(count(resref), had + 1);
		assert.equal(shop.getControl(0x1000002a).queryText(), String(game.partyGold));
		rows.at(-1).detail = `${resref} for ${price}`;
	});
	let quote = 0;
	const sale = () => visible(13).find((c) => bought && c.tooltip === name(bought));
	row(shop, sale()?.controlId ?? 13, Action.Click, "select the purchase for sale", (c) => {
		assert.ok(sale(), "the purchase is not on the sale side");
		assert.ok(c.performAction(Action.Click), "action refused");
		const slot = hero.inventory.Slots.findIndex((it) => it?.ItemResRef?.toUpperCase() === resref);
		quote = session.saleQuote(hero, hero.inventory.getSlotItem(slot));
		assert.equal(shop.getControl(0x1000002c).queryText(), String(quote));
	});
	row(shop, 3, Action.Click, "sell credits the quote and empties the slot", (c) => {
		const gold = game.partyGold;
		assert.ok(c.performAction(Action.Click), "action refused");
		assert.equal(game.partyGold, gold + quote);
		assert.equal(count(resref), had);
		rows.at(-1).detail = `${resref} for ${quote}`;
	});
	row(bar, 0, Action.Click, "done closes the store and resumes the game", (c) => {
		assert.ok(c.performAction(Action.Click), "action refused");
		manager.destroyClosedWindows();
		assert.ok(!manager.isOpenWindow(shop), "shopping window still open");
		assert.ok(!manager.isOpenWindow(bar), "service bar still open");
		assert.equal(engine.isPaused(), false);
	});
	return rows;
}
