// SPDX-License-Identifier: GPL-2.0-or-later
// The corrections of each game (src/games/): who takes which, and what the shared code does with them.
import assert from "node:assert/strict";
import test from "node:test";
import { Button } from "@gemrb-js/engine/core/GUI/Button.js";
import { ScrollBar } from "@gemrb-js/engine/core/GUI/ScrollBar.js";
import { TextArea } from "@gemrb-js/engine/core/GUI/TextArea.js";
import { Window } from "@gemrb-js/engine/core/GUI/Window.js";
import {
	barFrames,
	barPlace,
	captionRef,
	placePage,
} from "@gemrb-js/engine/GUIScripts/ChuMeasures.js";
import { sameLine } from "@gemrb-js/engine/GUIScripts/GUIJRNL.js";
import { loadImportWindow } from "@gemrb-js/engine/GUIScripts/ImportFile.js";
import { corrects, gameProfile, hasBG2Pages, textRef } from "@gemrb-js/engine/games/index.js";
import {
	CHU_CONTROL,
	createWindowFromChu,
} from "@gemrb-js/engine/plugins/CHUImporter/CHUImporter.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { bg2ee } from "@gemrb-js/game-profiles/bg2ee.js";
import { bgee } from "@gemrb-js/game-profiles/bgee.js";
import { textBars } from "@gemrb-js/game-profiles/ee.js";

const game = (gameType) => ({ gameType });

test("a game without a profile takes no correction, and IWD:EE selects its own art", () => {
	for (const type of ["bg1", "bg2", "iwd", "pst", "toString", undefined]) {
		const profile = gameProfile(game(type));
		assert.equal(profile.corrections.size, 0, `${type}`);
		assert.equal(profile.places, undefined, `${type}`);
		assert.equal(textRef(game(type), 34586), 34586, `${type}`);
	}
	assert.equal(gameProfile(null).corrections.size, 0);
	const ice = gameProfile(game("iwdee"));
	assert.deepEqual(ice.optionsSprite, ["GUIBUTWT", 1]);
	assert.equal(textRef(game("iwdee"), 45485), 34592);
	assert.equal(barPlace(game("iwdee"), "GUICG", 7, 40)[0], 806);
	assert.notEqual(ice.places, bg2ee.places);
	for (const id of bg2ee.corrections) {
		if (id === "OPTTITLE-1") continue; // BG2:EE-only: the campaign title on the options page
		if (id === "CGTITLE-1") continue; // the titles of the creation are in capitals in BG2:EE alone
		assert.ok(bgee.corrections.has(id), `${id} holds for BG1:EE too`);
	}
	for (const id of ["BG2PAGES-1", "RECORDROWS-1", "IMPORT-SPARE-1", "SCROLLTEXT-1"]) {
		assert.ok(
			corrects(game("bgee"), id) && !corrects(game("bg2ee"), id),
			`${id} is of BG1:EE only`,
		);
	}
	assert.ok(
		corrects(game("bg2ee"), "OPTTITLE-1") && !corrects(game("bgee"), "OPTTITLE-1"),
		"OPTTITLE-1 is of BG2:EE only",
	);
});

test("BG1:EE has the pages of BG2, and its own numbers for their texts (BGEE-TEXT-1)", () => {
	assert.deepEqual(
		["bg1", "bg2", "bg2ee", "bgee", "iwdee"].filter((type) => hasBG2Pages(game(type))),
		["bg2", "bg2ee", "bgee", "iwdee"],
	);
	assert.equal(textRef(game("bgee"), 34586), 24195);
	assert.equal(textRef(game("bgee"), 11973), 11973, "Done has the same number in both");
	assert.equal(textRef(game("bg2ee"), 34586), 34586);
	assert.equal(
		captionRef(game("bgee"), "GUICG", 22, 0x0fffffff),
		captionRef(game("bgee"), "guicg", 22, 0x0fffffff),
	);
	assert.equal(captionRef(game("bg2ee"), "GUICG", 22, 0) ?? null, null);
});

/** A window with a button, and a text with its bar inside, as the importer builds them. */
function page(ids, bars) {
	const win = new Window(new Region(80, 0, 864, 710));
	const add = (control, id, parent = win) => {
		control.controlId = id;
		parent.addSubview(control);
		return control;
	};
	const controls = new Map(ids.map((id) => [id, add(new Button(new Region(1, 2, 30, 40)), id)]));
	for (const [text, bar] of bars) {
		const area = add(new TextArea(new Region(607, 53, 252, 80), null), text);
		const strip = new ScrollBar(new Region(843, 53, 16, 80), []);
		strip.controlId = bar;
		area.setScrollbar(strip);
		controls.set(text, area).set(bar, strip);
	}
	return {
		win: Object.assign(win, { getControl: (id) => controls.get(id) ?? null }),
		at: (id) => {
			const c = controls.get(id);
			const { x, y } = c.superView.convertPointToWindow(c.frame.origin);
			return [x, y, c.frame.w, c.frame.h];
		},
	};
}

test("a place counts from the corner of the window, also for the bar inside a text (TEXTBAR-1)", () => {
	const { win, at } = page([81], [[77, 82]]);
	const svc = game("bgee");
	const { places } = gameProfile(svc);
	assert.ok(places.inventory.length > 0);
	placePage(win, svc, "journal"); // names control 2, which this window lacks: logged, and nothing moves
	assert.deepEqual(at(81), [1, 2, 30, 40]);
	placePage(win, game("bg2"), "inventory");
	assert.deepEqual(at(81), [1, 2, 30, 40], "a classic game keeps what its file says");
	placePage(win, svc, "inventory");
	const [x, y, , h] = at(82);
	assert.deepEqual([x, y, h], [827, 56, 75], "the bar's place in the window");
	assert.deepEqual(at(77).slice(0, 2), [615, 56], "the text stands clear of the frame");
	assert.equal(at(77)[0] + at(77)[2], 827 + 16, "and ends where its bar ends");
});

test("a text and its bar end at the same place", () => {
	assert.deepEqual(textBars([[1, 2, 100, 300, 75]]), [
		[1, null, null, 216],
		[2, 300, null, null, 75],
	]);
	assert.deepEqual(
		textBars([[1, 2, 100, 300, 75, 50]])[0],
		[1, 108, 50, 208, 75],
		"clear of the frame",
	);
});

test("the names of goods end before the bars of the shop (STOREBAR-1)", () => {
	for (const [name, { places }] of Object.entries({ bg2ee, bgee })) {
		for (const key of ["storeBuy", "storeSteal"]) {
			const [left, right, ...names] = places[key];
			assert.equal(names.length, 24, `${name} ${key}: 6 rows, 2 lists, a button and a label`);
			assert.equal(new Set(names.map(([id]) => id)).size, 24, `${name} ${key}: each control once`);
			const widths = new Set(names.map(([, , , w]) => w));
			assert.deepEqual(
				[...widths].sort(),
				[left[1] - 105, right[1] - 540].sort(),
				`${name} ${key}`,
			);
			assert.deepEqual(
				[left[2], right[2], left[4]],
				[150, 150, right[4]],
				`${name} ${key}: same height`,
			);
			assert.ok(150 + left[4] < 490, `${name} ${key}: the lower end is above the frame`);
		}
	}
});

test("a scroll bar without picture numbers gets those of its file (BARFRAMES-1)", () => {
	const asked = [];
	const bam = (image) => ({
		getFrame(index) {
			asked.push(`${image}:${index}`);
			return null;
		},
	});
	const build = (image, slider, svc) => {
		asked.length = 0;
		const control = {
			type: CHU_CONTROL.SCROLLBAR,
			controlId: 3,
			x: 0,
			y: 0,
			width: 16,
			height: 80,
		};
		const frames = {
			frameUpUnpressed: 0,
			frameUpPressed: 1,
			frameDownUnpressed: 2,
			frameDownPressed: 3,
			frameTrough: slider ? 5 : 0,
			frameSlider: slider,
		};
		const window = { windowId: 7, x: 0, y: 0, width: 100, height: 100, controlCount: 1 };
		const chu = {
			name: "GUIMG",
			windows: [{ ...window, firstControlIndex: 0 }],
			controls: [{ ...control, ...frames, image, cycle: 0 }],
		};
		createWindowFromChu(chu, 0, {
			getAnimationFactory: bam,
			getBarFrames: (of) => barFrames(svc, of),
		});
		return asked.map((frame) => Number(frame.split(":")[1]));
	};
	assert.deepEqual(
		build("GUISCRCW", 0, game("bgee")),
		[0, 1, 2, 3, 5, 4],
		"the file left them out",
	);
	assert.deepEqual(build("GUISCRCW", 4, game("bgee")), [0, 1, 2, 3, 5, 4], "the file has them");
	assert.deepEqual(
		build("GUISCRCW", 0, game("bg2")),
		[0, 1, 2, 3, 0, 0],
		"classic: as the file says",
	);
	assert.deepEqual(build("OTHER", 0, game("bgee")), [0, 1, 2, 3, 0, 0], "a file nobody knows");
});

test("a scroll bar on the frame gets another place, and only that one (BARPLACE-1)", () => {
	const at = (gameType, id) => {
		const control = {
			type: CHU_CONTROL.SCROLLBAR,
			controlId: id,
			x: 985,
			y: 126,
			width: 16,
			height: 575,
		};
		const chu = {
			name: "GUILOAD",
			windows: [
				{
					windowId: 0,
					x: 0,
					y: 0,
					width: 1024,
					height: 768,
					controlCount: 1,
					firstControlIndex: 0,
				},
			],
			controls: [control],
		};
		const getBarPlace = (...of) => barPlace(game(gameType), ...of);
		const { x, y, w, h } = createWindowFromChu(chu, 0, { getBarPlace }).getControl(id).frame;
		return [x, y, w, h];
	};
	assert.deepEqual(at("bg2ee", 25), [977, 161, 16, 538], "below the frame that it crossed");
	assert.deepEqual(at("bgee", 25), [977, 133, 16, 566]);
	assert.deepEqual(at("bg2ee", 26), [985, 126, 16, 575]);
	assert.deepEqual(at("bg2", 25), [985, 126, 16, 575]);
});

test("Cancel and the scroll bar stand alike on the pages for saving and loading (SAVECANCEL-1)", () => {
	const cancelAt = (gameType) => {
		const win = new Window(new Region(0, 0, 1024, 768), null);
		const cancel = new Button(new Region(670, 709, 299, 45));
		win.addSubview(cancel);
		const page = { getControl: (id) => (id === 34 ? cancel : null) };
		placePage(page, game(gameType), "save");
		return [cancel.frame.x, cancel.frame.y];
	};
	const [x, y] = cancelAt("bg2ee");
	// the opening of the painted frame is 303 by 43 pixels at 666, 713
	assert.ok(Math.abs(x + 299 / 2 - (666 + 303 / 2)) <= 1, "in the middle of its frame");
	assert.ok(Math.abs(y + 45 / 2 - (713 + 43 / 2)) <= 2);
	assert.deepEqual([x, y], [668, 714], "where the file has it on the page for loading");
	assert.deepEqual(cancelAt("bgee"), [670, 710], "the same, in the file of BG1:EE");
	for (const { bars } of [bg2ee, bgee]) assert.deepEqual(bars.GUISAVE, bars.GUILOAD);
});

test("two captions of the journal share a line only when they would overprint", () => {
	const chapter = new Region(300, 100, 260, 30);
	assert.equal(
		sameLine(chapter, new Region(300, 100, 260, 30)),
		true,
		"BG2:EE: the same rectangle",
	);
	assert.equal(
		sameLine(chapter, new Region(290, 106, 280, 30)),
		true,
		"BG1:EE: a few pixels apart",
	);
	assert.equal(sameLine(chapter, new Region(300, 122, 260, 30)), false, "the next line");
	assert.equal(sameLine(chapter, new Region(600, 100, 260, 30)), false, "beside it");
});

test("the import page of BG1:EE loses the button that nothing uses (IMPORT-SPARE-1)", () => {
	const left = (gameType) => {
		const win = new Window(new Region(0, 0, 1024, 768));
		for (const id of [0, 1, 2, 4, 6]) {
			const control = new Button(new Region(id * 40, 0, 30, 30));
			control.controlId = id;
			win.addSubview(control);
		}
		const svc = { gameType, loadWindow: () => win, getString: (ref) => `#${ref}` };
		const { done } = loadImportWindow(svc, "test", 10963);
		return [Boolean(win.getControl(6)), done.queryText()];
	};
	assert.deepEqual(left("bgee"), [false, "#24196"]);
	assert.deepEqual(left("bg2ee"), [true, "#2610"], "BG2:EE's file has no such button to remove");
});

test("IWD2 substitutes only missing legacy bars and the mislabeled script title", () => {
	const make = (gameType, font, image, available) => {
		const controls = [
			{
				type: CHU_CONTROL.LABEL,
				controlId: 0x0fffffff,
				x: 23,
				y: 23,
				width: 265,
				height: 20,
				font,
			},
			{
				type: CHU_CONTROL.SCROLLBAR,
				controlId: 1,
				x: 10,
				y: 50,
				width: 11,
				height: 100,
				image,
				cycle: 0,
				frameUpUnpressed: 0,
				frameUpPressed: 1,
				frameDownUnpressed: 2,
				frameDownPressed: 3,
				frameTrough: 6,
				frameSlider: 7,
			},
		];
		const window = {
			windowId: 11,
			x: 0,
			y: 0,
			width: 309,
			height: 486,
			firstControlIndex: 0,
			controlCount: controls.length,
		};
		const frames = Array.from({ length: 6 }, (_, i) => ({ Frame: new Region(0, 0, 12, 12), i }));
		const win = createWindowFromChu({ name: "guirec", windows: [window], controls }, 0, {
			gameType,
			getString: () => "Pick Script",
			getFont: () => ({ LineHeight: 13 }),
			scrollbarTemplate: new ScrollBar(new Region(), frames),
			getAnimationFactory: () =>
				available ? { getFrame: (i) => ({ Frame: new Region(0, 0, 11, 12), i }) } : null,
		});
		const title = win.getControl(0x0fffffff);
		const bar = win.getControl(1);
		const result = [title.fontResRef, title.queryText(), bar?.frames.map((f) => f.i) ?? null];
		win.close();
		return result;
	};
	for (const image of ["GUIWSBR", "GUISTSCR"])
		assert.deepEqual(make("iwd2", "GBTNSTD", image, false), [
			"NORMAL",
			"Pick Script",
			[0, 1, 2, 3, 4, 5],
		]);
	assert.deepEqual(make("iwd2", "MODFONT", "GUIWSBR", true), [
		"MODFONT",
		"Pick Script",
		[0, 1, 2, 3, 6, 7],
	]);
	assert.deepEqual(make("bg2", "GBTNSTD", "GUIWSBR", false), ["GBTNSTD", "Pick Script", null]);
	assert.deepEqual(make("iwd2", "NORMAL", "OTHER", false), ["NORMAL", "Pick Script", null]);
});
