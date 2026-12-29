// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * CHU live audit — open the real in-game panels through the ported GUI scripts
 * against real BG2:EE data, render them **after** their scripts filled them, and
 * then drive every control's button logic.
 *
 * `chu-gallery` answers "what does the authored record look like"; this answers
 * "what does the panel look like once GUIREC/GUIINV/GUIMG/… have run, and what
 * happens when the player clicks". That distinction matters: a window can import
 * and render its backdrop perfectly and still show the wrong data, a blank grid,
 * or a button that does nothing.
 *
 * Flow: boot the port on the real install with the SDL video driver and the game
 * fonts → build a party member with real items/spells → attach the host's HUD
 * window stack (`prepareHudWindowManager` + `openHudCanvas`, the same facade
 * `apps/game` uses) → for each panel, call the ported open function, render the
 * whole stack to PNG, then click every control on the top window and record what
 * changed (window opened/closed, control text/value/state, exception).
 *
 * Usage (always through the memory guard, rule 22):
 *   npm run chu:live
 *   npm run chu:live -- --outcomes --pack GUIW10
 *   npm run chu:live -- --extended
 *   npm run chu:live -- --layouts  (all addressable IDs through the script service)
 *   npm run mem:guard -- --limit 4G --label chu-live -- \
 *     node --max-old-space-size=1024 tools/chu-live.mjs --panel inventory
 *
 * Flags: --out DIR (default _tmp_/chu-live), --root GAME_DIR, --pack CHU
 *        (default: the one the engine picks for the size), --size WxH (default: the
 *        game's own frame), --panel NAME (repeatable), --no-clicks,
 *        --area ARE (default AR0601, the area the panels are opened over),
 *        --crop x,y,w,h (render one strip at 1:1 instead of the whole window)
 *
 * Outputs: <out>/hud.png (the bare HUD), <out>/<panel>-before.png, <out>/<panel>-after.png (post-click),
 *          <out>/report.json, <out>/summary.txt
 */

import { resolve } from "node:path";
import {
	BitOp,
	BufferFormat,
	Button,
	EventMgr,
	extToType,
	Font,
	GEM_MB,
	getGuiDictionary,
	Label,
	openInventoryWindow,
	openJournalWindow,
	openMapWindow,
	openOptionsWindow,
	openRecordsWindow,
	Point,
	Region,
	WindowFlags,
} from "@gemrb-js/engine";
import { createItemCore } from "@gemrb-js/engine/core/GameScript/GSUtils.js";
import { ControlType } from "@gemrb-js/engine/core/GUI/Control.js";
import { getScriptingView } from "@gemrb-js/engine/core/GUI/GUIScriptInterface.js";
import { CREItem } from "@gemrb-js/engine/core/Inventory.js";
import { ADIRF } from "@gemrb-js/engine/core/Map.js";
// The spellbook openers are module-level in the GUI scripts, not re-exported by the
// engine barrel; their GemRB signature is (button, svc) unlike the rest.
import { openMageWindow } from "@gemrb-js/engine/GUIScripts/GUIMG.js";
import { openPriestWindow } from "@gemrb-js/engine/GUIScripts/GUIPR.js";
import { openStoreService } from "@gemrb-js/engine/GUIScripts/GUISTORE.js";
import { getContainerItem, getSlotItem } from "@gemrb-js/engine/plugins/GUIScript/GUIScript.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { GAME_FRAME, openHudCanvas, prepareHudWindowManager } from "@gemrb-js/host";
import { createMeasure } from "@gemrb-js/test-kit/measure-windows";
import { encodePng, openHarness, parseArgs, writeOut } from "./chu-harness.mjs";
import { replayLayouts } from "./chu-layouts.mjs";
import { checkOutcomes, checkStore } from "./chu-outcomes.mjs";
import { extendedPanels } from "./chu-panels.mjs";

const measureWindow = createMeasure({ Button, Font, Label, Point });

const args = parseArgs(process.argv.slice(2), {
	out: "_tmp_/chu-live",
	size: `${GAME_FRAME.w}x${GAME_FRAME.h}`,
});
const outDir = resolve(String(args.out));
const doClicks = !args.noClicks; // parseArgs camel-cases `--no-clicks`

const [width, height] = String(args.size).split("x").map(Number);
const harness = await openHarness({ root: args.root, width, height });
const { engine, video, screenBuffer, screen } = harness;
const pack = String(args.pack ?? engine.getWindowPack());

/* ------------------------- real data on the party ------------------------- */

// Attach the HUD window manager before the area loads: Game::LoadMap starts the GUILS load
// screen (LoadScreen.py StartLoadScreen), which needs a manager, as in the web host.
const prepared = prepareHudWindowManager(engine, {
	getScreenSize: () => screen,
	gameControl: engine.control,
});
// The host sizes the game viewport to its drawing surface. Unsized, it keeps boot's 32767×32767,
// and the Save page's preview draw asked for two 4 GB stencil buffers (CHU-LIVE-MEM-1).
engine.control.setFrameSize(screen.w, screen.h);
engine.control.viewport.x = 0;
engine.control.viewport.y = 0;
await engine.loadCampaignTemplate();
// The BG2 test-zone catalogue uses AR0601 for the scripted HUD pages. The
// MapControl and the inventory ground slots both expect a running area.
const areaRef = String(args.area ?? "AR0601");
await engine.cache.prefetchArea(areaRef);
const area = engine.game.getMap(areaRef, true);
if (!area) throw new Error(`live: could not activate ${areaRef}`);
area.fillExplored(true); // Use the Explore action's engine path to show the map art in the audit.

// Use the restored campaign actor so the panels see the authored appearance and stats.
const pc =
	engine.game.npcs.find((actor) => actor.creResRef.toUpperCase() === "JAHEIR7") ??
	engine.createPartyMember({ classId: 2, level: 9, name: "FIGHTER" });
// Match JoinParty's allegiance change for an actor from the campaign template.
pc.setBase(IE.IE_EA, IE.EA_PC);
engine.game.joinParty(pc);
engine.game.selectPCSingle(pc.InParty);

// The spellbook panels need a caster with real SPL resources, so the party also
// holds a mage and a cleric; the panel list selects the right one per window.
const { CREKnownSpell, IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } = await import(
	"@gemrb-js/engine"
);
const mage = engine.createPartyMember({ classId: 1, level: 9, name: "MAGE" });
for (const ref of ["SPWI112", "SPWI123", "SPWI212", "SPWI304"])
	mage.spellbook.addKnownSpell(new CREKnownSpell(ref, Number(ref[4]) - 1, IE_SPELL_TYPE_WIZARD));
engine.game.joinParty(mage);
const cleric = engine.createPartyMember({ classId: 3, level: 9, name: "CLERIC" });
for (const ref of ["SPPR101", "SPPR205", "SPPR311"])
	cleric.spellbook.addKnownSpell(new CREKnownSpell(ref, Number(ref[4]) - 1, IE_SPELL_TYPE_PRIEST));
engine.game.joinParty(cleric);
// Character generation sets the party reputation (BGCommon.py:25–27, REPSTART; bg2/Game.py:134
// uses 100). The harness skips chargen, and JoinParty copied the first member's IE_REPUTATION
// (Game.cpp:474), which the campaign CRE leaves at 0. At 0, GUISTORE's `reputation // 10 - 1`
// reads the REPMODST default column, so every store quote came out ten times its price.
engine.game.setReputation(100);
if (args.outcomes) {
	if (args.layouts || args.extended || args.panel || !doClicks)
		throw new Error("--outcomes requires a standalone HUD");
	for (let i = 0; i < 3; i++)
		engine.game.joinParty(engine.createPartyMember({ classId: 2, level: 6, name: "Fighter" + i }));
}
let sorcerer;
let thief;
let ranger;
if (args.extended) {
	sorcerer = engine.createPartyMember({ classId: 19, level: 9, name: "SORCERER" });
	sorcerer.spellbook.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
	engine.game.joinParty(sorcerer);
	// A thief for the skills pages and a human ranger of high scores for dual-class.
	const abilities = { str: 18, dex: 18, con: 18, int: 18, wis: 18, chr: 18 };
	thief = engine.createPartyMember({ classId: 4, level: 9, name: "THIEF", abilities });
	engine.game.joinParty(thief);
	ranger = engine.createPartyMember({ classId: 12, level: 9, name: "RANGER", abilities });
	engine.game.joinParty(ranger);
}
// Game::MovePCs uses the regular area transfer path and sets each actor's map.
// Merely loading the map and joining the party leaves GetContainer without an area.
const spawn = area.getEntrance(0);
const spawnPoint = spawn?.pos ?? area.resolveEntrance(null, ADIRF.CENTER).pos;
engine.game.movePCs(areaRef, spawnPoint, -1);
const selectPartyMember = (member) => {
	engine.game.selectPCSingle(member.InParty);
	return member;
};

// Real item resources in real slots (the dolls and the ground pile draw these).
const slotTable = engine.game.slotTable;
const slotsOf = (mask) => {
	const rows = [];
	for (let row = 0; row < slotTable.slots.length; row++)
		if (slotTable.querySlotType(slotTable.querySlot(row)) & mask)
			rows.push(slotTable.querySlot(row));
	return rows;
};
const [weaponSlot] = slotsOf(0x00000100); // SLOT.WEAPON
const backpack = slotsOf(0x00008000).filter((slot) => !pc.inventory.getSlotItem(slot));
// One item per slot: AddSlotItemRes refuses a second item in an occupied slot
// ("the inventory is full"), which would silently leave the doll half-dressed.
if (weaponSlot !== undefined && !pc.inventory.getSlotItem(weaponSlot)) {
	pc.inventory.addSlotItemRes("SW1H01", weaponSlot, 0, 0, 0);
}
for (const [index, resref] of ["BOW01", "POTN05", "AMUL01", "SW1H03"].entries()) {
	const slot = backpack[index];
	if (slot !== undefined) pc.inventory.addSlotItemRes(resref, slot, 0, 0, 0);
}
const groundItem = new CREItem();
if (!createItemCore(groundItem, "AROW01", 9, 0, 0, 0, pc.inventory.svc())) {
	throw new Error("Inventory audit could not create AROW01");
}
area.addItemToLocation(pc.Pos, groundItem);

/* ---------------------------- the HUD facade ----------------------------- */

const windows = await openHudCanvas(
	engine,
	pack,
	{
		// The host's HUD facade: only these four names are read through it, and an
		// audit needs none of them to do anything (no DOM, no portrait strip).
		hud: {
			closeTop: () => windows.closeTop(),
			locatePortrait: () => {},
			giveItem: () => {},
			invoke: () => {},
			getTarget: () => null,
		},
		saves: null,
		saveOperation: null,
	},
	prepared,
);
if (!windows) throw new Error(`the ${pack} HUD did not load`);
const { events, manager } = prepared;
// The bag the GUI scripts are bound with (packages/host/src/windows.js): the host's seams over the
// engine facade. `guiHooks.windowServices` alone is the host's *hook* bag — it carries only what
// the host injects, so a binding the host no longer duplicates (r2111) is missing there and the
// panel would fail on the harness's gap (`svc.getFont is not a function`, FA-83).
const svc = { ...engine.guiScriptSvc(), ...engine.guiHooks.windowServices };
// Never let an audit click write to the install or leave the process.
console.log(`GUI script game type: ${svc.gameType}`);
const effects = [];
for (const name of [
	"saveGame",
	"deleteSaveGame",
	"playMovie",
	"loadMusicPL",
	"quit",
	"setNextScript",
	"setFullScreen",
	"saveConfig",
	"quitGame",
	"exit",
	"loadGame",
]) {
	svc[name] = () => {
		effects.push(name);
		return 0;
	};
}
svc.getSaveGames = () => [];
svc.gs = { ...svc.gs, writeCharacter: () => effects.push("writeCharacter") };

/* ------------------------------- rendering ------------------------------- */

/** Optional crop, so a reviewer can look at one strip at 1:1 (`--crop x,y,w,h`). */
const crop = args.crop
	? (() => {
			const [x, y, w, h] = String(args.crop).split(",").map(Number);
			return { x, y, w, h };
		})()
	: null;

function drawFrame() {
	screenBuffer.clear();
	video.pushDrawingBuffer(screenBuffer);
	manager.drawWindows(video);
	video.swapBuffers();
}

function render(file) {
	drawFrame();
	const area = crop ?? { x: 0, y: 0, w: screen.w, h: screen.h };
	const shot = video.getScreenshot(new Region(area.x, area.y, area.w, area.h));
	const surface = shot.getSurface();
	const { pixels, pitch } = surface;
	const rgba = new Uint8Array(area.w * area.h * 4);
	for (let y = 0; y < area.h; y++) {
		for (let x = 0; x < area.w; x++) {
			const i = y * pitch + x * 3;
			const o = (y * area.w + x) * 4;
			rgba[o] = pixels[i + 2];
			rgba[o + 1] = pixels[i + 1];
			rgba[o + 2] = pixels[i];
			rgba[o + 3] = 255;
		}
	}
	return writeOut(resolve(outDir, file), encodePng(rgba, area.w, area.h));
}

/** The front-most visible window. `windows` is stored back-to-front (drawWindows
 * walks it from the end so the front window lands last), so the FRONT is index 0. */
const topWindow = () =>
	manager.windows.find((win) => win?.isVisible?.() && win.frame.w > 0) ?? null;

const describe = (control) => {
	const state = {};
	try {
		state.text = control.queryText?.() ?? control.text ?? null;
		if (
			typeof state.text === "string" &&
			/\b(?:undefined|NaN)\b|^null$|\[object Object\]|\uFFFD/.test(state.text)
		)
			state.error = "Malformed control text";
		state.value = control.value ?? null;
		state.visible = control.isVisible?.() ?? null;
		state.disabled = control.isDisabled?.() ?? null;
		state.actions = control.actions instanceof Map ? control.actions.size : 0;
	} catch (error) {
		state.error = error.message;
	}
	return state;
};

const windowCount = () => manager.windows.length;

/** Distance of a window from the middle of the screen; null when centred (to a pixel). Every
 * window but the panels pinned to the edges belongs there (WindowPosition.Center). */
const offCentre = (win) => {
	const dx = Math.round(win.frame.x + win.frame.w / 2 - screen.w / 2);
	const dy = Math.round(win.frame.y + win.frame.h / 2 - screen.h / 2);
	return Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? null : { dx, dy };
};

/** Where every scroll bar of a window stands on the screen, also the hidden ones, which appear with a longer text. */
function scrollBarsOf(view, x = 0, y = 0, shown = true, size = null) {
	const at = { x: x + view.frame.x, y: y + view.frame.y };
	const visible = shown && view.isVisible();
	if (view.ControlType === ControlType.SCROLLBAR) {
		// A bar with nothing to scroll has no size; the text keeps it (ScrollView.cpp:142–166).
		const w = view.frame.w || (size?.w ?? 0);
		const h = view.frame.h || (size?.h ?? 0);
		return [{ id: view.controlId, ...at, w, h, visible }];
	}
	return view.subViews.flatMap((child) =>
		scrollBarsOf(child, at.x, at.y, visible, view.savedSBSize),
	);
}

/** Whole-window fingerprint: a click that repages or refills a window changes
 * controls other than the one pressed, so an effect is only visible across all. */
const fingerprint = (win) => {
	const parts = [];
	for (const control of win.controls ?? []) {
		parts.push(
			[
				control.frame.x,
				control.frame.y,
				control.value ?? "",
				control.queryText?.() ?? control.text ?? "",
				control.isVisible?.() ? 1 : 0,
				control.isDisabled?.() ? 1 : 0,
			].join("/"),
		);
	}
	return parts.join("|");
};

function clickAt(point) {
	events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
	events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
	events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
}

function verifyInventoryGroundSlot(win) {
	const button = win.getControl(68); // GUIINV.py ground slot 0
	const check = (item) => item?.ItemResRef === "AROW01" && item.Usages0 === 9;
	const first = getContainerItem(svc.gs, pc, 0);
	if (!button || !check(first)) {
		throw new Error(
			`Inventory expected nine arrows in the first ground slot, got ${first?.ItemResRef ?? "empty"} ×${first?.Usages0 ?? 0}`,
		);
	}
	const point = button.convertPointToScreen(
		new Point(Math.floor(button.frame.w / 2), Math.floor(button.frame.h / 2)),
	);
	clickAt(point);
	if (!check(getSlotItem(svc.gs, null, 0)) || getContainerItem(svc.gs, pc, 0)) {
		throw new Error("Inventory ground slot click did not pick up the arrow stack");
	}
	clickAt(point);
	if (getSlotItem(svc.gs, null, 0) || !check(getContainerItem(svc.gs, pc, 0))) {
		throw new Error("Inventory ground slot click did not drop the arrow stack");
	}
	return true;
}

/** Click every control of `win`, recording what each click changed. */
async function clickSweep(firstWin, panel, reopen = null) {
	let win = firstWin;
	const rows = [];
	const shown = new Set();
	// Window.controls is a Set<Control> (Window.h); keep the authored order. The sweep walks
	// positions in that order so that, when a click closes the panel (Done, Return), the
	// panel can be reopened and the sweep resumes at the same position in the new copy.
	const ordered = (w) =>
		[...(w.controls ?? [])].sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x);
	const total = ordered(win).length;
	let reopens = 0;
	for (let position = 0; position < total; position++) {
		const control = ordered(win)[position];
		if (!control) {
			console.error(`live: ${panel}: the reopened panel has no control at position ${position}`);
			break;
		}
		// Window.cpp:544–548 hit-tests after converting from screen coordinates.
		const centre = control.convertPointToScreen(
			new Point(Math.floor(control.frame.w / 2), Math.floor(control.frame.h / 2)),
		);
		if (args.verbose) {
			const target = win.subviewAt?.(win.convertPointFromWindow?.(centre) ?? centre, false, true);
			console.error(
				`  ctl ${control.controlId} -> hit ${target?.controlId ?? "-"}${target === control ? " (itself)" : ""}`,
			);
		}
		effects.length = 0;
		const before = describe(control);
		const winsBefore = windowCount();
		const openBefore = new Set(manager.windows);
		const windowBefore = fingerprint(win);
		const row = { id: control.controlId ?? control.id ?? null, type: control.ControlType, before };
		try {
			clickAt(centre);
			await Promise.resolve();
		} catch (error) {
			row.error = error.message;
			console.error(`live: ${panel} control ${row.id}: ${error.message}`);
		}
		row.after = describe(control);
		if (effects.length) row.effects = effects.slice();
		if (before.error || row.after.error) row.error = before.error ?? row.after.error;
		row.windowsOpened = windowCount() - winsBefore;
		const windowAfter = topWindow() === win ? fingerprint(win) : windowBefore;
		row.windowChanged = windowBefore !== windowAfter;
		row.changed =
			JSON.stringify(row.before) !== JSON.stringify(row.after) ||
			effects.length > 0 ||
			row.windowsOpened !== 0 ||
			row.windowChanged;
		rows.push(row);
		// A click that opened a sub-window (Options → Sound, …) is recorded, then the new
		// windows are closed so the rest of the panel is still swept. Stopping here left
		// every later control untested (the options panel reached 6 of its 12).
		const opened = manager.windows.filter((w) => !openBefore.has(w));
		if (opened.length)
			row.opened = opened.map((w) => ({
				id: w.windowId,
				pack: w.firstScriptingRef?.()?.scriptingGroup?.(),
				w: w.frame.w,
				h: w.frame.h,
				offCentre: offCentre(w),
			}));
		// Each sub-window is pictured and measured once, the first time a click opens it.
		for (const w of opened) {
			const name = `${panel}-opens-${w.windowId}`;
			if (shown.has(name) || !w.isVisible?.()) continue;
			shown.add(name);
			row.issues = measureWindow(w, drawFrame).map((issue) => ({ ...issue, in: name }));
			await render(`${name}.png`);
		}
		for (const w of opened) w.close?.();
		manager.destroyClosedWindows?.();
		if (manager.windows.some((w) => !openBefore.has(w))) {
			console.error(`live: ${panel} control ${row.id}: a sub-window would not close; sweep stops`);
			break;
		}
		if (!manager.windows.includes(win)) {
			row.closedPanel = true;
			// bound: at most one reopen per control position, so `total` caps the reopens.
			const again = reopen && reopens < total ? await reopen() : null;
			if (!again?.frame) {
				console.error(`live: ${panel} control ${row.id} closed the panel; it did not reopen`);
				break;
			}
			reopens++;
			win = again;
		}
	}
	return {
		panel,
		controls: rows.length,
		expected: total,
		reopens,
		changed: rows.filter((row) => row.changed).length,
		rows,
	};
}

/* -------------------------------- panels --------------------------------- */

const panels = [
	{ name: "inventory", open: (s) => openInventoryWindow(s) },
	{ name: "records", open: (s) => openRecordsWindow(s) },
	{ name: "journal", open: (s) => openJournalWindow(s) },
	{ name: "mage", select: () => selectPartyMember(mage), open: (s) => openMageWindow(null, s) },
	{
		name: "priest",
		select: () => selectPartyMember(cleric),
		open: (s) => openPriestWindow(null, s),
	},
	{ name: "map", open: (s) => openMapWindow(s) },
	{ name: "options", open: (s) => openOptionsWindow(s) },
];
if (args.extended)
	panels.push(...extendedPanels({ pc, mage, cleric, sorcerer, thief, ranger }, selectPartyMember));
/** A shop, a temple and an inn of each game. */
const shops =
	engine.gameType === "bgee"
		? { fence: "INN2616", temple: "TEM2304", inn: "INN2616" }
		: { fence: "ROGER", temple: "BHELM", inn: "BINNKEEP" };
/** One store page: `ref` is opened as the game does, then its footer tab is pressed. */
const storePage = (name, ref, tab, before) => ({
	name,
	open: async (s) => {
		engine.game.partyGold = 50000;
		before?.(s);
		await windows.openStore(ref);
		// The store remembers its last page; an unknown tab would keep the wrong one on screen.
		if (tab && !openStoreService(tab, s)) throw new Error(`${ref} has no page '${tab}'`);
		return getScriptingView("WIN_TOP", 0);
	},
});
if (args.extended && !args.layouts && !args.outcomes)
	panels.push(
		storePage("storeBuy", shops.fence, "buy"),
		storePage("storeSteal", shops.fence, "steal"),
		storePage("storeIdentify", shops.fence, "identify"),
		storePage("storeCures", shops.temple, "cures"),
		storePage("storeDonate", shops.temple, "donate"),
		storePage("storeDrinks", shops.inn, "drinks"),
		storePage("storeRooms", shops.inn, "rooms"),
		storePage("storeBag", "BAG02", null, (s) => openInventoryWindow(s)),
	);
const only = args.panel ? [].concat(args.panel) : null;

if (only)
	for (const name of only)
		if (!panels.some((panel) => panel.name === name))
			throw new Error(`Unknown panel ${name}. Use --extended for additional panels.`);
// The hidden options panel toggles Strref On and other global settings.
// Keep button interactions within a scenario, then restore the boot values
// in place so controls retain the dictionary they were bound to.
// The bare HUD (portraits, actions, messages) before any panel covers it.
// EndLoadScreen closes LOADWIN through a 500 ms SetTimer (bg2/LoadScreen.py), and the
// harness clock does not run, so close it here as the timer would.
if (!args.layouts) {
	getScriptingView("LOADWIN", 0)?.close();
	manager.destroyClosedWindows?.();
	await render("hud.png");
}
const dictionary = getGuiDictionary();
const initialVars = new Map(dictionary);
const report = [];
const summary = [];
if (args.outcomes) {
	report.push(...checkOutcomes(harness, windows, manager, svc, pack, mage));
	report.push(...(await checkStore(windows, manager, engine, pack)));
	for (const r of report) summary.push(`${r.window}.${r.id} ${r.expect} ${r.error ?? "passed"}`);
} else if (args.layouts) {
	if (only || args.extended || !doClicks)
		throw new Error("--layouts runs independently of panel options");
	report.push(...(await replayLayouts(harness, svc, manager, events)));
	for (const row of report) {
		const status = row.error ?? (row.duplicate ? "duplicate ID" : "reopened");
		summary.push(`${row.pack}[${row.index}] id=${row.windowId} ${status}`);
	}
}
for (const panel of args.layouts || args.outcomes ? [] : panels) {
	if (only && !only.includes(panel.name)) continue;
	for (const win of [...manager.windows]) win.close?.();
	manager.destroyClosedWindows?.();
	dictionary.clear();
	for (const [key, value] of initialVars) dictionary.set(key, value);
	const entry = { panel: panel.name };
	try {
		if (panel.select) panel.select();
		// The openers return the window they created (CreateTopWinLoader's result).
		// Fall back to the front-most visible window only when one does not.
		const opened = await panel.open(svc);
		const win = opened?.frame ? opened : topWindow();
		if (!win) throw new Error("no window opened");
		entry.window = {
			id: win.windowId,
			pack: win.firstScriptingRef?.()?.scriptingGroup?.(),
			w: win.frame.w,
			h: win.frame.h,
			offCentre: offCentre(win),
			controls: win.controls?.size ?? 0,
			bars: scrollBarsOf(win),
		};
		entry.issues = measureWindow(win, drawFrame);
		await render(`${panel.name}-before.png`);
		if (doClicks) {
			if (panel.name === "inventory") entry.groundPickupAndDrop = verifyInventoryGroundSlot(win);
			const sweep = await clickSweep(win, panel.name, async () => {
				for (const w of [...manager.windows]) w.close?.();
				manager.destroyClosedWindows?.();
				if (panel.select) panel.select();
				const again = await panel.open(svc);
				return again?.frame ? again : topWindow();
			});
			entry.clicks = sweep;
			if (sweep.controls !== sweep.expected)
				throw new Error(`Incomplete sweep of ${panel.name}: ${sweep.controls}/${sweep.expected}`);
			await render(`${panel.name}-after.png`);
		}
		summary.push(
			`${panel.name.padEnd(10)} ${win.frame.w}x${win.frame.h} ctl=${entry.window.controls}` +
				(entry.clicks ? `  clicked=${entry.clicks.controls} changed=${entry.clicks.changed}` : ""),
		);
	} catch (error) {
		entry.error = error.message;
		summary.push(`${panel.name.padEnd(10)} FAILED: ${error.message}`);
	}
	report.push(entry);
}

for (const entry of report) {
	const seen = [entry.window, ...(entry.clicks?.rows ?? []).flatMap((row) => row.opened ?? [])];
	for (const win of seen)
		if (win?.offCentre)
			summary.push(
				`off centre: ${entry.panel} ${win.pack ?? "?"}:${win.id} ${win.w}x${win.h} by ${win.offCentre.dx},${win.offCentre.dy}`,
			);
}

for (const { panel, issues = [], clicks } of report)
	for (const { kind, id, type, in: where = panel, frame, ...rest } of [
		...issues,
		...(clicks?.rows ?? []).flatMap((row) => row.issues ?? []),
	])
		summary.push(
			`${kind}: ${where} ${type} ${id} at ${Object.values(frame)} ${JSON.stringify(rest)}`,
		);

await writeOut(resolve(outDir, "report.json"), JSON.stringify(report, null, 2));
await writeOut(resolve(outDir, "summary.txt"), `${summary.join("\n")}\n`);
console.log(summary.join("\n"));
console.log(`\n-> ${outDir}`);
if (
	!report.length ||
	report.some((entry) => entry.error || entry.clicks?.rows.some((row) => row.error))
)
	process.exitCode = 1;

/* ------------------------------- diagnostics ----------------------------- */

const problems = harness.diagnostics.filter((entry) => entry.level <= 2);
if (problems.length > 0) {
	console.log(`\n${problems.length} engine warning/error line(s):`);
	for (const entry of problems.slice(0, 40)) console.log(`  ${entry.owner}: ${entry.message}`);
}
void BitOp;
void BufferFormat;
void WindowFlags;
void extToType;
