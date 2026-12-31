// SPDX-License-Identifier: GPL-2.0-or-later
// PartyReform.py — the GUIFORM/GUIWORLD party-reformation windows.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getScriptingView, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ModalShadow, Window, WindowPosition } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import {
	openReformPartyWindow,
	removePlayer,
	updateReformWindow,
} from "../src/GUIScripts/PartyReform.js";
import { getPortraitButtons } from "../src/GUIScripts/PortraitWindow.js";

const SPRITE = { ref: "P1", Frame: { x: 0, y: 0, w: 10, h: 10 } };

/** Evict the static WIN_REFORM alias left by an earlier test's window. */
function clearReformAlias() {
	const group = ScriptEngine.getScriptingGroup("WIN_REFORM");
	for (const ref of group.values()) ref.getObject().removeScriptingRef(ref);
}

function makeActor(pc, { flags = 0 } = {}) {
	return {
		pc,
		dialog: null,
		stops: 0,
		actions: 0,
		stats: { [IE.IE_MC_FLAGS]: flags, [IE.IE_HITPOINTS]: 10 },
		getStat(id) {
			return this.stats[id] ?? 0;
		},
		getBase(id) {
			return this.stats[id] ?? 0;
		},
		getName() {
			return `Name${pc}`;
		},
		getScriptName() {
			return `P${pc}`;
		},
		setDialog(ref) {
			this.dialog = ref;
		},
		copyPortrait() {
			return SPRITE;
		},
		stop() {
			this.stops++;
		},
		addAction() {
			this.actions++;
		},
	};
}

function addControl(win, control, id) {
	control.controlId = id;
	win.addSubviewInFrontOfView(control);
	return control;
}

function makeReformWindow(manager) {
	const win = new Window(new Region(0, 0, 100, 100), manager);
	win.windowId = 24;
	for (let i = 0; i < 7; i++) addControl(win, new Button(new Region(0, i * 10, 10, 10)), i);
	addControl(win, new Button(), 8);
	addControl(win, new Button(), 15);
	addControl(win, new Label(), 0x1000000f);
	return win;
}

function makeConfirmWindow(manager) {
	const win = new Window(new Region(0, 0, 100, 100), manager);
	win.windowId = 25;
	addControl(win, new Label(), 0x0fffffff);
	addControl(win, new Button(), 1);
	addControl(win, new Button(), 2);
	return win;
}

function makeSvc({ actors = [], maxPartySize = 6 } = {}) {
	const manager = {
		presented: [],
		presentModalWindow(win) {
			this.presented.push(win);
			return true;
		},
		closeWindow(win) {
			this.closed = [...(this.closed ?? []), win];
		},
	};
	const reform = makeReformWindow(manager);
	const confirm = makeConfirmWindow(manager);
	const loads = [];
	const game = {
		expansion: 5,
		partySizeLimit: 0,
		setPartySize(size) {
			this.partySizeLimit = size;
		},
		controlStatus: 0,
		setControlStatus(flag, op) {
			this.controlStatus = op ? this.controlStatus | flag : this.controlStatus & ~flag;
		},
		findPC(pc) {
			return actors[pc - 1] ?? null;
		},
		getActorByGlobalID(id) {
			return actors[id - 1] ?? null;
		},
		leaveParty(actor, remove) {
			this.left = { actor, remove };
		},
	};
	const svc = {
		maxPartySize,
		game,
		isBG1: false,
		isBG2OrEE: true,
		isIWD1: false,
		isIWD2: false,
		isPST: false,
		isHOW: false,
		getPartySize: () => actors.length,
		getView: () => null,
		getString: (ref) => `str${ref}`,
		loadWindow(id) {
			loads.push(id);
			return id === 24 ? reform : confirm;
		},
	};
	svc.gs = {
		getGame: () => game,
		gameData: {
			loadTable() {
				return {
					getRowIndex: () => 0,
					queryField: (row, col) => (col === "25POST_DIALOG_FILE" ? "POSTDLG" : "X"),
				};
			},
		},
		generateAction: () => ({ action: true }),
	};
	return { svc, game, reform, confirm, loads, manager };
}

test.beforeEach(() => {
	setGuiDictionary(new Map());
	clearReformAlias();
});

test("openReformPartyWindow wires window 24, portraits, done and the modal", () => {
	setGuiDictionary(new Map());
	const actors = [makeActor(1), makeActor(2, { flags: IE.MC_EXPORTABLE }), makeActor(3)];
	const { svc, reform, loads, manager } = makeSvc({ actors, maxPartySize: 4 });
	openReformPartyWindow(svc);

	assert.deepEqual(loads, [24]);
	// Alias WIN_REFORM registered for the remove confirmation's close.
	assert.equal(getScriptingView("WIN_REFORM", 0), reform);
	assert.equal(manager.presented.at(-1), reform);
	assert.equal(reform.modalShadow, ModalShadow.Gray);

	// Done button (1403 PST / 11973 else), escape hotkey.
	const done = reform.getControl(8);
	assert.equal(done.text, "str11973");
	assert.equal(done.hotKey?.key, GEM_KEY.ESCAPE);

	// Portrait buttons: picture + bottom/left alignment, green border, and a
	// click that re-runs UpdateReformWindow with the button Value.
	const first = reform.getControl(0);
	assert.ok(first.flags & ButtonFlags.PICTURE);
	assert.ok(first.flags & ButtonFlags.ALIGN_BOTTOM);
	assert.ok(first.flags & ButtonFlags.ALIGN_LEFT);
	assert.ok(first.borders[0]?.color);
	assert.equal(first.getValue(), 1);
	assert.equal(first.performAction(ControlAction.Click), true);
	assert.equal(first.state, ButtonState.UNPRESSED);
	done.performAction(ControlAction.Click);
	assert.ok(manager.closed.includes(reform));
	assert.equal(svc.game.partySizeLimit, 4);
});

test("updateReformWindow: label, done state, remove gating and portrait states", () => {
	const actors = [makeActor(1), makeActor(2, { flags: IE.MC_EXPORTABLE })];
	const { svc, reform } = makeSvc({ actors });
	openReformPartyWindow(svc); // sets the portrait flags/borders like upstream
	updateReformWindow(reform, 1, svc);

	assert.equal(reform.getControl(0x1000000f).text, "", "nobody has to leave (REFORMSLOT-1)");
	assert.equal(reform.getControl(8).state, ButtonState.UNPRESSED); // enabled
	assert.equal(reform.getControl(15).text, "str17507");
	assert.equal(reform.getControl(15).supportsAction(ControlAction.Click), true);

	// pc 1 (selected, not exportable) enabled + green border; pc 2 exportable →
	// LOCKED with the image removed.
	const b1 = reform.getControl(0);
	const b2 = reform.getControl(1);
	assert.equal(b1.state, ButtonState.UNPRESSED);
	assert.equal(b1.borders[0].enabled, true);
	assert.equal(b2.state, ButtonState.LOCKED);
	assert.ok(b2.flags & ButtonFlags.NO_IMAGE);

	// every slot past the party size hides; upstream stops after the first (REFORMSLOT-1).
	for (const id of [2, 3, 4, 5]) assert.equal(reform.getControl(id).isVisible(), false);

	// selecting the exportable pc 2 re-enables buttons (upstream keeps ENABLED for
	// a truthy select) but drops the selection border from the others.
	updateReformWindow(reform, 2, svc);
	assert.equal(b1.state, ButtonState.UNPRESSED);
	assert.equal(b1.borders[0].enabled, false);
	assert.equal(reform.getControl(15).isDisabled(), true);
	assert.equal(reform.getControl(15).supportsAction(ControlAction.Click), false);
});

// Corrected in r2233 (CHU-51): the r2231 pin said a None sprite falls back to NOPORTSM, but
// Button_SetPicture clears on None before any default is tried (GUIScript.cpp:3381–3383).
test("updateReformWindow: a portrait-less PC's None sprite clears the button (CHU-32, CHU-51)", () => {
	setGuiDictionary(new Map());
	const bare = makeActor(1);
	bare.copyPortrait = () => null;
	const actors = [bare, makeActor(2)];
	const { svc, reform } = makeSvc({ actors });
	// Button.SetPicture (portrait["Sprite"], "NOPORTSM") (PartyReform.py:56–58): an empty
	// portrait holder is None (PythonConversions.h:53–60), and None clears the picture.
	const looked = [];
	const NOPORT = { ref: "NOPORTSM", Frame: { x: 0, y: 0, w: 10, h: 10 } };
	svc.getImage = (ref) => {
		looked.push(ref);
		return ref === "NOPORTSM" ? NOPORT : null;
	};
	updateReformWindow(reform, 1, svc);
	assert.equal(reform.getControl(0).picture, null, "None clears; NOPORTSM is not consulted");
	assert.equal(
		reform.getControl(1).picture,
		SPRITE,
		"a real portrait sprite passes straight through",
	);
	assert.deepEqual(looked, [], "no image lookup at all");
});

test("updateReformWindow overflow: countdown label and disabled Done", () => {
	setGuiDictionary(new Map());
	const actors = [makeActor(1), makeActor(2), makeActor(3)];
	const { svc, reform } = makeSvc({ actors, maxPartySize: 1 });
	updateReformWindow(reform, 1, svc);
	assert.equal(reform.getControl(0x1000000f).text, "2");
	assert.equal(reform.getControl(8).state, ButtonState.DISABLED);
});

test("updateReformWindow closes when nobody can be removed", () => {
	setGuiDictionary(new Map());
	const actors = [
		makeActor(1, { flags: IE.MC_EXPORTABLE }),
		makeActor(2, { flags: IE.MC_EXPORTABLE }),
	];
	const { svc, reform, manager } = makeSvc({ actors });
	updateReformWindow(reform, 1, svc);
	assert.deepEqual(manager.closed, [reform]);
	// nobody removable → the remove button keeps no handler.
	assert.equal(reform.getControl(15).supportsAction(ControlAction.Click), false);
});

test("removePlayer opens the confirm window and leaves the party", () => {
	setGuiDictionary(new Map());
	const actors = [makeActor(1), makeActor(2)];
	const { svc, game, reform, confirm, loads, manager } = makeSvc({ actors });
	openReformPartyWindow(svc);
	assert.equal(getScriptingView("WIN_REFORM", 0), reform);

	assert.equal(
		reform.getControl(1).tooltip,
		"Name2",
		"a name, not the slot's number (REFORMASK-1)",
	);
	removePlayer(svc, 1);
	assert.deepEqual(loads, [24, 25]);
	// The question lies on the page, whose own Remove button must rest meanwhile.
	assert.equal(manager.presented.at(-1), confirm, "asked as a modal window (REFORMASK-1)");
	assert.equal(confirm.getControl(0x0fffffff).text, "str17518");
	assert.equal(confirm.getControl(1).text, "str17507");
	assert.equal(confirm.getControl(1).hotKey?.key, GEM_KEY.RETURN);
	assert.equal(confirm.getControl(2).text, "str13727");
	assert.equal(confirm.getControl(2).hotKey?.key, GEM_KEY.ESCAPE);

	// cancel just closes the confirmation window.
	confirm.getControl(2).performAction(ControlAction.Click);
	assert.ok(manager.closed.includes(confirm));
	assert.equal(game.partySizeLimit, 0);
	assert.equal(game.left, undefined);

	// A slot that changed while the prompt was up must never dismiss its new occupant.
	removePlayer(svc, 1);
	actors.reverse();
	confirm.getControl(1).performAction(ControlAction.Click);
	assert.equal(game.left, undefined);
	assert.ok(!manager.closed.includes(reform));
	assert.equal(game.partySizeLimit, 0);
	actors.reverse();

	// confirm: BG2OrEE → LeaveParty(2) lands the pdialog POST row on the actor,
	// stops it, queues the dialogue action, removes it from the party and closes
	// both the confirmation and the aliased reform window.
	removePlayer(svc, 1);
	confirm.getControl(1).performAction(ControlAction.Click);
	const actor = actors[0];
	assert.equal(actor.dialog, "POSTDLG");
	assert.equal(actor.stops, 1);
	assert.equal(actor.actions, 1);
	assert.equal(game.left.actor, actor);
	assert.equal(game.left.remove, false);
	assert.equal(game.partySizeLimit, 6);
	assert.ok(manager.closed.includes(reform));
	assert.equal(getScriptingView("WIN_REFORM", 0), null);
});

test("removePlayer: who leaves in BG1:EE takes the parting dialogue (LEAVEDLG-1)", () => {
	const actor = makeActor(1);
	const { svc, game, confirm } = makeSvc({ actors: [actor] });
	game.expansion = 0;
	svc.gs.gameData.loadTable = () => ({
		getRowIndex: () => 0,
		queryField: (_, column) => (column === "POST_DIALOG_FILE" ? "KHALIP" : "X"),
	});
	Object.assign(svc, { isBG1: true, isBG2OrEE: false, gameType: "bgee" });
	removePlayer(svc, 1);
	confirm.getControl(1).performAction(ControlAction.Click);
	assert.equal(actor.dialog, "KHALIP");
});

test("removePlayer: HOW window 0, PST window 26 + texts", () => {
	setGuiDictionary(new Map());
	const actors = [makeActor(1)];
	const pst = makeSvc({ actors });
	pst.svc.isPST = true;
	removePlayer(pst.svc, 1);
	assert.deepEqual(pst.loads, [26]);
	assert.equal(pst.confirm.getControl(0x0fffffff).text, "str28071");
	assert.equal(pst.confirm.getControl(1).text, "str42514");
	assert.equal(pst.confirm.getControl(2).text, "str4196");

	const how = makeSvc({ actors });
	how.svc.isHOW = true;
	removePlayer(how.svc, 1);
	assert.deepEqual(how.loads, [0]);
});

test("openReformPartyWindow restores the hide flag and opens in the middle of the screen", () => {
	setGuiDictionary(new Map());
	const actors = [makeActor(1)];
	const { svc, game } = makeSvc({ actors });
	game.controlStatus = 64; // GS_HIDEGUI already set
	const positions = [];
	svc.loadWindow = (id, pack, pos) => {
		positions.push(pos);
		return makeReformWindow(null);
	};
	openReformPartyWindow(svc);
	assert.deepEqual(positions, [WindowPosition.Centered]);
	assert.equal(game.controlStatus & 64, 64);
});

test("getPortraitButtons extraSlots widens the authored slots", () => {
	setGuiDictionary(new Map());
	const win = makeReformWindow(null);
	const three = makeSvc({ actors: [makeActor(1), makeActor(2), makeActor(3)] });
	const list = getPortraitButtons(win, three.svc, 1);
	assert.equal(list.length, 7);
	assert.deepEqual(
		list.map((b) => b.getValue()),
		[1, 2, 3, 4, 5, 6, 7],
	);
	// PartySize > MaxPartySize (GemRB.GetVar) returns the authored slots; a party that fits under
	// a raised MaxPartySize instead reaches the generation loop (pinned in r1874-portrait-buttons).
	const many = makeSvc({ actors: Array.from({ length: 8 }, (_, i) => makeActor(i + 1)) });
	assert.equal(getPortraitButtons(win, many.svc, 1).length, 7);
});

test("IWD:EE uses the same reform controls without a BG parting dialogue", () => {
	const actor = makeActor(1);
	const { svc, game, confirm } = makeSvc({ actors: [actor] });
	Object.assign(svc, { gameType: "iwdee", isBG2OrEE: false });
	removePlayer(svc, 1);
	confirm.getControl(1).performAction(ControlAction.Click);
	assert.equal(game.left.actor, actor);
	assert.equal(actor.actions, 0);
	assert.equal(actor.stops, 0);
	assert.equal(game.partySizeLimit, 6);
});
