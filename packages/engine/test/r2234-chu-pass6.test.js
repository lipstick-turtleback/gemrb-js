// SPDX-License-Identifier: GPL-2.0-or-later
// r2234 — CHU pass 6 (PST walk). CHU-55..57 are pinned in r2029/r2023/r2024; this file
// pins CHU-58: LevelUp.py:180/194/199 `Label.SetTooltip (17183)` is GemRB_View_SetTooltip,
// which resolves an int as a strref — the port stored the digits on BG1/IWD1.

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ModalShadow, Window, WindowFlags } from "../src/core/GUI/Window.js";
import { StoreActionFlags } from "../src/core/Store.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { openMovieWindow } from "../src/GUIScripts/GUIOPT.js";
import { optCheckbox, optRadio } from "../src/GUIScripts/GUIOPTControls.js";
import { revertBiographyRef } from "../src/GUIScripts/GUIRECCommon.js";
import {
	bindStoreFooter,
	bindStoreSession,
	storeStrrefs,
	storeWindowIDs,
} from "../src/GUIScripts/GUISTORE.js";
import { identifySound } from "../src/GUIScripts/InventoryCommon.js";
import { LEVELS, setupSavingThrows } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { openLevelUpWindow } from "../src/GUIScripts/LevelUp.js";
import { onLoad as startOnLoad } from "../src/GUIScripts/Start.js";

test("BG1/IWD1 level-up AC/HP labels carry resolved strref tooltips (LevelUp.py:176–190, CHU-58)", async (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const window = new Window(new Region(0, 0, 640, 480));
	const done = new Button(new Region(0, 0, 40, 15));
	done.controlId = 0;
	window.addSubview(done);
	const labels = [0x10000057, 0x10000058, 0x10000059].map((id) => {
		const label = new Label(new Region(0, 0, 40, 15), new Font(), "");
		label.controlId = id;
		window.addSubview(label);
		return label;
	});
	const empty = new Table("2DA V1.0\n*\nA\nX 0");
	await openLevelUpWindow(
		{ getStat: () => 7, getBase: () => 0, getShortName: () => "PC" },
		{
			gameType: "bg1",
			gameData: { loadTable: () => empty },
			getString: (ref) => `STR${ref}`,
			loadWindow: () => window,
			prepareLevelUp: () => ({ ok: true, commit() {}, classes: [] }),
		},
	);
	assert.deepEqual(
		labels.map((label) => label.tooltipText()),
		["STR17183", "STR17184", "STR17378"],
	);
});

test("IWD2 SetupSavingThrows adds the class rows as numbers, not text (IDLUCommon.py:83–86, CHU-65)", (t) => {
	// Real 2DA tables answer QueryField as text; GetValue upstream answers ints. Reading the
	// raw text made `base + classBonus - oldClassBonus` concatenate ("1" + "4" → "14").
	const tables = {
		SAVERACE: new Table("2DA V1.0\n0\n0 1 2\nHUMAN 1 2 3"),
		SAVFTR: new Table("2DA V1.0\n0\n0 1 2\n0 2 0 0\n1 4 1 1"),
	};
	// The real CommonTables module state (IWD2: ClassText is Classes, Races is racetext).
	const common = {
		racetext: new Table("2DA V1.0\n0\nID\nHUMAN 1"),
		classes: new Table("2DA V1.0\n0\nID CLASSID SAVE\nFIGHTER 5 5 SAVFTR"),
	};
	resetCommonTables();
	t.after(resetCommonTables);
	loadCommonTables({
		gameType: "iwd2",
		loadTable: (name) => common[String(name).toLowerCase()] ?? null,
		hasResource: (name) => Boolean(common[String(name).toLowerCase()]),
	});
	const stats = new Map([
		[LEVELS[4], 2],
		[IE.IE_RACE, 1],
	]);
	const writes = [];
	const svc = {
		getVar: () => 0,
		LoadTable: (name) => tables[name] ?? null,
		GetPlayerStat: (_pc, stat) => stats.get(stat) ?? 0,
		SetPlayerStat: (_pc, stat, value) => {
			writes.push([stat, value]);
			stats.set(stat, value);
		},
	};
	setupSavingThrows(svc, 1, 5, true);
	const fortitude = writes.filter(([stat]) => stat === IE.IE_SAVEFORTITUDE).at(-1)?.[1];
	assert.equal(typeof fortitude, "number", "a number, not concatenated text");
	assert.equal(fortitude, 5, "race 1 and the whole of row 1 (4): a new hero has no old level");
	// SAVEROW-1: from level 1 to 2 the hero gains row 1 less row 0. Upstream takes nothing away here
	// (:84 reads the row before), so a fighter went from 2 + 1 to 7.
	stats.set(LEVELS[4], 1).set(IE.IE_SAVEFORTITUDE, 1 + 2);
	svc.getVar = (name) => (name === "LevelDiff" ? 1 : 0);
	setupSavingThrows(svc, 1, 5);
	assert.equal(stats.get(IE.IE_SAVEFORTITUDE), 1 + 4);
	// and a class that is new to the hero gives its whole first row
	stats.set(LEVELS[4], 0).set(IE.IE_SAVEFORTITUDE, 1);
	setupSavingThrows(svc, 1, 5);
	assert.equal(stats.get(IE.IE_SAVEFORTITUDE), 1 + 2);
});

test("IWD2's in-game Movies opens GUIMOVIE window 2 as a gray SUB_WIN modal (GUIOPT.py:422–443, CHU-70)", () => {
	const window = new Window(new Region(0, 0, 300, 200));
	for (const id of [2, 3, 4]) {
		const b = new Button(new Region(0, id * 20, 60, 20));
		b.controlId = id;
		window.addSubview(b);
	}
	const loads = [];
	const played = [];
	const vars = { MovieIndex: 1, BG4LOGO: 1, INTRO: 1, CREDITS: 0 };
	const svc = {
		loadWindow: (id, pack) => {
			loads.push([id, pack]);
			return window;
		},
		loadTable: () => new Table("2DA V1.0\n0\nDESC\nBG4LOGO 1000\nINTRO 1001\nCREDITS 1002"),
		getVar: (name) => vars[name] ?? 0,
		getString: (ref) => `STR${ref}`,
		playMovie: (...args) => played.push(args),
	};
	assert.equal(openMovieWindow(svc), window);
	assert.deepEqual(loads, [[2, "GUIMOVIE"]], "window 2, not GUIMOVIE.OnLoad's window 0");
	assert.equal(getScriptingView("SUB_WIN", 0), window, "AddAlias(SUB_WIN, 0)");
	assert.ok(window.flags & WindowFlags.Borderless, "WF_BORDERLESS");
	assert.equal(window.modalShadow, ModalShadow.Gray, "ShowModal(MODAL_SHADOW_GRAY)");
	assert.equal(window.getControl(2).queryText?.() ?? window.getControl(2).text, "STR17318");
	// MoviePlayPress reads the MOVIDESC row at MovieIndex directly (kept quirk).
	window.getControl(2).performAction(ControlAction.Click);
	window.getControl(3).performAction(ControlAction.Click);
	assert.deepEqual(played, [["INTRO", 1], ["CREDITS"]]);
	window.close();
});

test("GUISTORE's window ids and strrefs follow the game (GUISTORE.py:74–93, CHU-71)", () => {
	assert.equal(storeWindowIDs({ gameType: "bg2" }).shop, 2);
	assert.equal(storeWindowIDs({ gameType: "pst" }).shop, 4, "PST's CHU numbers differ");
	assert.equal(storeWindowIDs({ gameType: "pst" }).error, 11);
	assert.equal(storeWindowIDs({ gameType: "pst" }).cureinfo, 13, "PST shares iteminfo's window");
	assert.equal(storeStrrefs({ gameType: "bg2" }).done, 11973);
	assert.equal(storeStrrefs({ gameType: "pst" }).done, 1403);
	assert.equal(storeStrrefs({ gameType: "pst" }).rumors, 0, "upstream's own 0, kept");
	assert.equal(storeStrrefs({ gameType: "bg1" }).heal, 13703, "BG1's heal button says buy");
	assert.equal(storeStrrefs({ gameType: "bg2" }).heal, 8786);
});

test("the store footer is per game: PST's seven SSB buttons, IWD2's missing steal (GUISTORE.py:236–262, CHU-71)", (t) => {
	const F = StoreActionFlags;
	const footer = () => {
		const win = new Window(new Region(0, 0, 600, 60));
		for (let id = 0; id <= 7; id++) {
			const b = new Button(new Region(id * 60, 0, 50, 50));
			b.controlId = id;
			win.addSubview(b);
		}
		return win;
	};
	const sprites = [];
	const svcFor = (gameType) => ({
		gameType,
		getString: (ref) => `S${ref}`,
		gs: {
			getString: (ref) => `S${ref}`,
			gameData: {
				getFactoryResource: (resref) => ({
					getFrame: (frame, cycle) => {
						sprites.push([gameType, resref, cycle, frame]);
						return { resref, frame, cycle };
					},
				}),
			},
		},
	});
	t.after(() => bindStoreSession(null));
	// A store (type 0) that buys/sells, identifies, steals and drinks.
	bindStoreSession({ store: { Type: 0, Flags: F.Buy | F.Sell | F.ID | F.Steal | F.Drink } });

	const pst = footer();
	bindStoreFooter(pst, svcFor("pst"), () => {});
	const pstBams = sprites.filter(([g]) => g === "pst").map(([, r]) => r);
	assert.ok(pstBams.includes("SSBBS"), "PST buttons use their own BAMs");
	assert.ok(!pstBams.includes("GUISTBBC"));
	assert.equal(pst.getControl(1).tooltip, "S44970", "PST's own storetips");

	const iwd2 = footer();
	bindStoreFooter(iwd2, svcFor("iwd2"), () => {});
	const steal = iwd2.getControl(3);
	assert.equal(steal.state, 3 /* DISABLED */, "IWD2 has no steal window (:246–247)");
	assert.ok(!sprites.some(([g, r]) => g === "iwd2" && r === "STORSTOR"), "no store icon on IWD2");
	assert.ok(
		sprites.some(([g, r, , f]) => g === "iwd2" && r === "GUISTBBC" && f === 1),
		"IWD frames 1,2,0,0",
	);

	const bg2 = footer();
	bindStoreFooter(bg2, svcFor("bg2"), () => {});
	assert.ok(
		sprites.some(([g, r]) => g === "bg2" && r === "STORSTOR"),
		"the store icon",
	);
	assert.equal(bg2.getControl(1).tooltip, "S14288");
});

test("identifying speaks PST's personalised line instead of DEF_IDENTIFY (InventoryCommon.py:975–979, CHU-72)", () => {
	const played = [];
	const pc = { getStat: () => 2 }; // SPECIFIC 2: the Nameless One, offset 0
	identifySound({ gameType: "bg2", PlaySound: (i) => played.push(i) }, pc);
	assert.deepEqual(played, [30], "DEF_IDENTIFY on the rest");
	identifySound(
		{
			gameType: "pst",
			gs: { getString: (ref, flags) => played.push([ref, flags]) },
			PlaySound: (i) => played.push(i),
		},
		pc,
	);
	assert.deepEqual(
		played,
		[30, [35685, 2]],
		"PST plays the strref's own sound, not the default one",
	);
});

test("BG:EE gets its own start window, before the ToB check (Start.py:78–111, :132–134, CHU-73)", () => {
	const win = new Window(new Region(0, 0, 1024, 768));
	for (const id of [0, 1, 2, 3, 4, 5, 6, 9, 11]) {
		const b = new Button(new Region(id * 10, 0, 10, 10));
		b.controlId = id;
		win.addSubview(b);
	}
	const loaded = [];
	const pictures = [];
	const svc = {
		gameType: "bgee",
		getVar: (name) => (name === "SkipIntroVideos" ? 1 : 0),
		getString: (ref) => `S${ref}`,
		loadWindow: (id, pack) => {
			loaded.push([id, pack]);
			return win;
		},
		gs: {
			getString: (ref) => `S${ref}`,
			gameData: {
				getFactoryResource: (ref) => {
					pictures.push(ref);
					return { getFrame: () => ({}) };
				},
				getAnySprite: (ref) => {
					pictures.push(ref);
					return {};
				},
			},
		},
		quit: () => {},
		loadMusicPL: () => {},
		hasTOB: true,
	};
	assert.equal(startOnLoad(svc), win, "BG:EE is no longer refused");
	assert.deepEqual(loaded, [[7, "START"]]);
	assert.equal(win.getControl(2).text, "S16509", "main menu");
	assert.equal(win.getControl(4).text, "S13731", "exit");
	assert.equal(win.getControl(6).text, "S24338");
	assert.equal(win.getControl(0).text, "S24346");
	for (const id of [9, 11]) assert.equal(win.getControl(id).state, 4 /* LOCKED */, `${id}`);
	for (const id of [3, 6]) assert.notEqual(win.getControl(id).state, 4, `${id} works (TUTORIAL-1)`);
	assert.ok(win.getControl(0x0fff0000), "the version label");
});

test("option checkboxes and radios use each family's BAM (GUIOPTControls.py:59–86, CHU-74)", () => {
	const drawn = [];
	const svcFor = (gameType) => ({
		gameType,
		getString: (r) => `S${r}`,
		getOption: () => 0,
		setOption: () => {},
		gs: {
			gameData: {
				getAnySprite: (ref, cycle, frame) => {
					drawn.push([gameType, ref, cycle, frame]);
					return null;
				},
				getFactoryResource: (ref) => ({
					getFrame: (frame, cycle) => {
						drawn.push([gameType, ref, cycle, frame]);
						return {};
					},
				}),
			},
		},
	});
	const win = () => {
		const w = new Window(new Region(0, 0, 100, 100));
		for (const id of [1, 2]) {
			const b = new Button(new Region(id * 10, 0, 10, 10));
			b.controlId = id;
			w.addSubview(b);
		}
		return w;
	};
	const bams = (g) => [...new Set(drawn.filter(([x]) => x === g).map(([, r]) => r))];
	for (const [g, bam] of [
		["bg2ee", "ROUNDBUT"],
		["pst", "GPERBUT4"],
		["iwd2", "GBTNOPT4"],
		["iwd", "GMPPARBC"],
	]) {
		optCheckbox(win(), svcFor(g), { id: 1, label: 2, variable: "X" });
		// GUIOPTControls.py:149–153 — PST also loads the buddy hotspot.
		assert.deepEqual(bams(g), g === "pst" ? [bam, "GPERBU10"] : [bam], `${g} checkbox`);
	}
	drawn.length = 0;
	optRadio(win(), svcFor("iwd"), { id: 1, label: 2, variable: "Y", value: 1 });
	assert.deepEqual(bams("iwd"), ["TOGGLE"], "IWD1 radio");
	optRadio(win(), svcFor("bg2ee"), { id: 1, label: 2, variable: "Y", value: 1 });
	// GUIOPT.CHU gives "selected" the unlit frame, so BG2 lights it as a checkbox (RADIO-1).
	assert.deepEqual(bams("bg2ee"), ["ROUNDBUT"], "BG2 radio");
});

test("IWD2's biography Revert reads the class's BIO from bios.2da (GUIRECCommon.py:308–321, CHU-75)", (t) => {
	const common = {
		racetext: new Table("2DA V1.0\n0\nID\nHUMAN 1"),
		classes: new Table("2DA V1.0\n0\nID CLASSID SAVE\nFIGHTER 5 5 SAVFTR"),
	};
	resetCommonTables();
	t.after(resetCommonTables);
	loadCommonTables({
		gameType: "iwd2",
		loadTable: (name) => common[String(name).toLowerCase()] ?? null,
		hasResource: (name) => Boolean(common[String(name).toLowerCase()]),
	});
	const bios = new Table("2DA V1.0\n0\nBIO\nFIGHTER 27862");
	const actor = { getStat: (stat) => (stat === IE.IE_CLASS ? 5 : 0) };
	const services = (gameType) => ({
		gameType,
		gs: { gameData: { loadTable: (name) => (name === "bios" ? bios : null) } },
	});
	assert.equal(revertBiographyRef(actor, services("iwd2")), 27862);
	assert.equal(revertBiographyRef(actor, services("bg2ee")), 33347, "the rest keep 33347");
});
