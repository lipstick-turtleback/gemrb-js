// SPDX-License-Identifier: GPL-2.0-or-later
// r1890 — the inventory tail: readItemWindow's PST/TOB refs (INV-22, INV-23), the
// abilities window's radio group and BG2-only frame (INV-24, INV-25, INV-26) and the
// encumbrance label's zero-maximum guard (INV-27).
// Oracle: InventoryCommon.py:897–945, 1032–1071, 1154–1194.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { TLKImporter } from "@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import {
	EventFlags,
	getAudioPlayback,
	getAudioSettings,
	getEventFlag,
	getStrrefHandle,
	setAudioPlayback,
	setEventFlagValue,
	setStrrefHandle,
} from "../src/core/Interface.js";
import {
	LSR_FAILED,
	LSR_FULL,
	LSR_KNOWN,
	LSR_LEVEL,
	LSR_OK,
	LSR_STAT,
} from "../src/core/Spellbook.js";
import {
	getPSTPersonalizedRef,
	identifySound,
	openAbilitiesWindow,
	readItemWindow,
	scrollFailureRef,
	setEncumbranceLabels,
} from "../src/GUIScripts/InventoryCommon.js";

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "GUIScript") lines.push(msg.message);
	},
	flush() {},
});
toggleLogging(true);
function withDebug(run) {
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.DEBUG);
	try {
		return run();
	} finally {
		setMainLogLevel(previous);
	}
}
const taken = () => lines.splice(0, lines.length);

/** The sprite shape the GUI seams accept: a frame rectangle plus an AnimationFactory-ish. */
function sprite(ref) {
	if (!ref) return null;
	const frame = { x: 0, y: 0, w: 8, h: 8 };
	return { ref, Frame: frame, frames: [frame], getFrame: () => frame, getAnimation: () => null };
}

/** A control that records text, state, flags, actions, picture and dictionary binding. */
function fakeControl() {
	return {
		text: "",
		state: null,
		flags: 0,
		action: null,
		assoc: null,
		picture: undefined,
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(f) {
			this.flags |= f;
		},
		setAction(type, fn) {
			if (type === ControlAction.Click) this.action = fn;
		},
		setActionInterval() {},
		setPicture(picture) {
			this.picture = picture;
		},
		setImage(image) {
			this.image = image;
		},
		stackPicture(picture) {
			this.picture = picture;
		},
		setColor() {},
		setFont(font) {
			this.font = font;
		},
		markDirty() {},
		makeDefault() {
			return this;
		},
		makeEscape() {
			return this;
		},
		bindDictVariable(name, value) {
			this.assoc = [name, value];
		},
		updateState() {},
		getPosition: () => 0,
	};
}

/**
 * `svc`/`pc` for the three handlers. `worlds` answers GameCheck's HasResource probe (the
 * HasTOB/IsBG2EE checks), `specific` is the PST SPECIFIC stat and `maxEncumb` the
 * encumbrance denominator.
 */
function harness({
	gameType = "bg2ee",
	worlds = ["worldm25"],
	specific = 2,
	maxEncumb = 200,
	item = {},
} = {}) {
	const windows = [];
	const controls = new Map();
	const sounds = [];
	const vars = new Map();
	const requested = [];
	const svc = {
		gameType,
		// GameCheck's family probes read GameCheck.py's GemRB.HasResource directly on the
		// service object (boot's svc carries it at the top level).
		hasResource: (ref) => worlds.includes(ref),
		GameGetSelectedPCSingle: () => pc,
		getString: (ref) => (typeof ref === "number" ? `S${ref}` : String(ref)),
		getFont: (ref) => ({ ref }),
		refresh: () => {},
		playSound: (ref) => sounds.push(ref),
		setVar: (k, v) => vars.set(k, v),
		loadWindow: () => {
			const win = {
				closed: false,
				getControl(id) {
					if (!controls.has(id)) controls.set(id, fakeControl());
					return controls.get(id);
				},
				setEventProxy() {},
				displayModal() {},
				setFocused() {},
				close() {
					win.closed = true;
				},
			};
			windows.push(win);
			return win;
		},
		gs: {
			hasResource: (ref) => worlds.includes(ref),
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getItem: () => ({
					ItemResRef: "SCR01",
					ItemIcon: "ISCR01",
					extHeaders: [{ Tooltip: 5001 }, { Tooltip: 5002 }],
					getExtHeader: () => ({ UseIcon: "ISCR01" }),
					getItemName: () => "scroll",
					getItemDesc: () => 4000,
					...item,
				}),
				exists: () => false,
				getAnySprite: (ref) => {
					requested.push(ref);
					return sprite(ref);
				},
				getFactoryResource: (ref) => {
					requested.push(ref);
					return sprite(ref);
				},
			},
			game: {
				slotTable: { slots: Array.from({ length: 54 }, () => ({})), querySlot: (i) => i },
			},
			getGame() {
				return this.game;
			},
			setVar: (k, v) => vars.set(k, v),
			itemTypes: { checkItemType: () => false, canUseItemType: () => 0xffff },
		},
	};
	const pc = {
		InParty: 1,
		getStat: (stat) => (stat === IE.IE_SPECIFIC ? specific : 5),
		getMaxEncumbrance: () => maxEncumb,
		setupQuickSlot: () => {},
		refreshEffects: () => {},
		reinitQuickSlots: () => {},
		inventory: {
			getSlotItem: () => null,
			getEquipped: () => null,
			getEquippedSlot: () => 0,
			getEquippedQuickSlot: () => 0,
			cacheAllWeaponInfo: () => {},
			reinitQuickSlots: () => {},
			getQuickSlot: () => 0xffff,
			setEquipped: () => {},
			setEquippedSlot: () => {},
			addSlotItem: () => 2,
			removeItem: () => null,
		},
	};
	return { svc, pc, windows, controls, sounds, vars, requested };
}

test("INV-23: the soft-failure refs follow HasTOB, not the BG2 family", () => {
	const tob = harness({ worlds: ["worldm25"] });
	assert.equal(scrollFailureRef(tob.svc, LSR_KNOWN), 72873, "TOB: known spell");
	assert.equal(scrollFailureRef(tob.svc, LSR_STAT), 72874, "TOB: school");
	assert.equal(scrollFailureRef(tob.svc, LSR_LEVEL), 48806, "TOB: intelligence");
	assert.equal(scrollFailureRef(tob.svc, LSR_FULL), 32097, "BG2/EE full book");

	// A classic BG2 install without Throne of Bhaal: the TOB refs do not apply.
	const noTob = harness({ worlds: [], gameType: "bg2" });
	assert.equal(scrollFailureRef(noTob.svc, LSR_KNOWN), 10831, "no TOB: generic");
	assert.equal(scrollFailureRef(noTob.svc, LSR_STAT), 10831);
	assert.equal(scrollFailureRef(noTob.svc, LSR_LEVEL), 10831);
});

test("INV-22: PST's refs and the generic 4250 fallback", () => {
	const pst = harness({ gameType: "pst", worlds: [] });
	assert.equal(scrollFailureRef(pst.svc, LSR_KNOWN), 50394);
	assert.equal(scrollFailureRef(pst.svc, LSR_FULL), 50395);
	assert.equal(scrollFailureRef(pst.svc, LSR_LEVEL), 4250, "PST generic");
});

test("INV-22: GetPSTPersonalizedRef shifts by SPECIFIC and holds an odd value", () => {
	const base = 35645;
	for (const [specific, expected] of [
		[2, 0],
		[3, 7],
		[4, 5],
		[9, 1],
	]) {
		const h = harness({ gameType: "pst", specific });
		assert.equal(getPSTPersonalizedRef(h.pc, base), base + expected, `SPECIFIC ${specific}`);
	}
	// Python's negative indexing still resolves (SPECIFIC 0 → offset 2).
	const zero = harness({ gameType: "pst", specific: 0 });
	assert.equal(getPSTPersonalizedRef(zero.pc, base), base + 2);
	// Past the table it would raise upstream: the base ref and a WARNING (rule 12).
	const far = harness({ gameType: "pst", specific: 42 });
	taken();
	assert.equal(getPSTPersonalizedRef(far.pc, base), base);
	assert.match(taken().join("\n"), /GetPSTPersonalizedRef: SPECIFIC 42 has no offset/);
});

test("PST scrolls refresh actions on success, consume only on attempted learning and speak once", (t) => {
	const oldFlags = getEventFlag();
	const previous = getAudioPlayback();
	const handle = getStrrefHandle();
	t.after(() => {
		setEventFlagValue(oldFlags);
		setAudioPlayback(previous);
		setStrrefHandle(handle);
	});
	const played = [];
	setAudioPlayback({
		play: (name) => {
			played.push(name);
			return null;
		},
	});
	const tlk = new TLKImporter({
		getEntry: (ref) => ({ text: "s" + ref, flags: 3, soundRef: "V" + ref }),
		audio: { getAudioSettings, getAudioPlayback, setStrrefHandle },
	});
	for (const [result, ref] of [
		[LSR_OK, 35652],
		[LSR_FAILED, 35636],
		[LSR_KNOWN, 50394],
	]) {
		const h = harness({ gameType: "pst", specific: 3, worlds: [] });
		h.svc.gs.getString = (id, flags) => tlk.getString(id, flags);
		h.svc.getString = (id) => tlk.getString(id);
		h.svc.getSpell = () => ({ SpellLevel: 1 });
		h.svc.GetAbilityBonus = () => 12;
		h.pc.spellbook = {
			getKnownSpellsCount: () => Number(result === LSR_KNOWN),
			getKnownSpell: () => ({ SpellResRef: "SPWI112" }),
		};
		const actions = [];
		h.pc.learnSpell = () => {
			actions.push("learn");
			return result;
		};
		h.pc.inventory.unEquipItem = (slot, force) => actions.push(["unequip", slot, force]);
		h.pc.inventory.removeItem = (slot, count) => actions.push(["remove", slot, count]);
		h.svc.gs.getGame = () => ({ slotTable: { querySlot: (slot) => slot + 10 } });
		delete h.svc.gs.game;
		setEventFlagValue(EventFlags.PORTRAIT);
		withDebug(() => readItemWindow(h.svc, h.pc, { ItemResRef: "SCR01" }, 4, "SPWI112"));
		assert.equal(getEventFlag(), EventFlags.PORTRAIT | (result === LSR_OK ? EventFlags.ACTION : 0));
		assert.deepEqual(
			actions,
			result === LSR_KNOWN ? [] : ["learn", ["unequip", 14, false], ["remove", 14, 1]],
		);
		assert.equal(h.controls.get(3).text, "s" + ref);
		assert.equal(h.controls.get(0).text, "S1403");
		h.controls.get(0).action();
		assert.ok(h.windows.at(-1).closed);
		assert.deepEqual(h.sounds, [result === LSR_OK ? "GAM_44" : "EFF_M10"]);
		assert.deepEqual(played.splice(0), result === LSR_KNOWN ? [] : ["V" + ref]);
		identifySound(h.svc, h.pc);
		assert.deepEqual(played.splice(0), ["V35692"]);
	}
});

test("INV-24/25/26: the abilities window is a BG2 radio group and clears an empty header", () => {
	const h = harness({ gameType: "bg2ee" });
	const entry = { ItemResRef: "SCR01", Header: 1 };
	openAbilitiesWindow(h.svc, h.pc, entry, [{ Tooltip: 5001 }, { Tooltip: 5002 }], 4);
	const win = h.windows.at(-1);
	for (let i = 0; i < 3; i++) {
		const button = h.controls.get(i + 1);
		assert.ok(button.flags & ButtonFlags.RADIOBUTTON, `button ${i + 1} is a radio button`);
	}
	assert.deepEqual(h.controls.get(1).assoc, ["Ability", 0]);
	assert.deepEqual(h.controls.get(2).assoc, ["Ability", 1]);
	assert.equal(h.vars.get("Ability"), 1, "SetVar(Ability, Header)");
	assert.equal(h.controls.get(0x10000005).text, "", "the third header's text is cleared");
	assert.equal(h.controls.get(3).state, ButtonState.DISABLED);
	assert.equal(h.controls.get(3).picture, null, "SetItemIcon('', 3) clears the icon");
	assert.equal(h.controls.get(8).text, "S11322");
	assert.equal(h.controls.get(7).text, "S11973");
	assert.equal(h.controls.get(10).text, "S13727");
	h.controls.get(1).action();
	h.controls.get(7).action();
	assert.equal(win.closed, true, "Done closes the window");
});

test("INV-24: a non-BG2 family draws no GUIBTBUT frames", () => {
	const h = harness({ gameType: "iwd2" });
	openAbilitiesWindow(h.svc, h.pc, { ItemResRef: "SCR01", Header: 0 }, [{ Tooltip: 5001 }], 4);
	assert.equal(h.requested.filter((ref) => ref === "GUIBTBUT").length, 0, "no GUIBTBUT for IWD2");
	// The BG2 family does ask for it (the converse).
	const bg = harness({ gameType: "bg2ee" });
	openAbilitiesWindow(bg.svc, bg.pc, { ItemResRef: "SCR01", Header: 0 }, [{ Tooltip: 5001 }], 4);
	assert.ok(bg.requested.includes("GUIBTBUT"), "BG2 asks for the frame");
});

test("INV-27: SetEncumbranceLabels holds the lowest state when the maximum is 0", () => {
	const h = harness({ maxEncumb: 0, gameType: "iwd2" });
	const controls = new Map();
	const window = {
		getControl(id) {
			if (!controls.has(id)) controls.set(id, fakeControl());
			return controls.get(id);
		},
	};
	const colors = [];
	taken();
	// NOT under withDebug: logMsg shows `level >= LL`, so LL = DEBUG hides a WARNING.
	setEncumbranceLabels(window, 0, 1, h.pc, h.svc.getFont, {
		isIWD2: true,
		getString: h.svc.getString,
		setColor: (control, color) => colors.push([control, color]),
	});
	assert.match(taken().join("\n"), /SetEncumbranceLabels: maxEncumbrance is 0/);
	// A zero maximum must not pick a font from a NaN ratio: the colour branch runs and the
	// ratio holds the lowest state (white).
	assert.equal(controls.get(0).font, undefined, "no font in the colour branch");
	assert.deepEqual(
		[colors[0][1].r, colors[0][1].g, colors[0][1].b],
		[255, 255, 255],
		"a held ratio takes the white branch, not NaN",
	);
});

test("INV-27: the PST two-control form colours both labels", () => {
	const h = harness({ gameType: "pst", maxEncumb: 100 });
	const colors = [];
	const controls = new Map();
	const window = {
		getControl(id) {
			if (!controls.has(id)) controls.set(id, fakeControl());
			return controls.get(id);
		},
	};
	// encumbrance 5 of 100 → the white branch; the limit is plain whatever the load (MAXWEIGHT-1).
	setEncumbranceLabels(window, 0, 1, h.pc, h.svc.getFont, {
		isPST: true,
		getString: h.svc.getString,
		setColor: (control, color) => colors.push([control, color]),
	});
	assert.equal(controls.get(0).text, "5:\n\n100:");
	// Upstream's PST arm sets only the FIRST label's text and then colours both — the
	// second label keeps whatever the CHU gave it.
	assert.equal(controls.get(1).text, "", "PST sets no text on the second label");
	assert.equal(colors.length, 2, "both labels recoloured");
	assert.deepEqual([colors[1][1].r, colors[1][1].g, colors[1][1].b], [255, 255, 255], "the limit");
});
