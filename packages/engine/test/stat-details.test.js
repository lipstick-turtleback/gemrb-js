// SPDX-License-Identifier: GPL-2.0-or-later
// The four statistics boxes of the BG2:EE Inventory and Record windows (RECBOX-1), and the
// readable colour of labels that set none (LABEL-BG-1).
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { setLabelFeatureProvider } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { getACStyleBonus } from "../src/GUIScripts/GUICommon.js";
import {
	addInventoryStatsPicture,
	centreEmblems,
	INVENTORY_DETAILS,
	levelLabels,
	RECORD_DETAILS,
	statDetails,
	statHints,
	updateStatDetails,
} from "../src/GUIScripts/StatDetails.js";
import { Table } from "../src/index.js";

const style = new Table("2DA V1.0\n0\n AC_BASE AC_MISSILE\nSINGLEWEAPON-2 -2 0\n");

function fixture({ dual = false, dead = false } = {}) {
	const stats = { [IE.IE_MAXHITPOINTS]: 60, [IE.IE_ACMISSILEMOD]: -3 >>> 0 };
	const reports = [0, 1].map((hand) => ({
		Slot: hand,
		Style: dual ? 0 : 2000 + IE.IE_PROFICIENCYSINGLEWEAPON,
		AC: {
			Natural: 10,
			Armor: 0,
			Shield: -1,
			Dexterity: -4,
			Deflection: -5,
			Generic: -1,
			Wisdom: 0,
		},
		ToHitStats: {
			Total: 15 + 4 * hand,
			Base: 18,
			Ability: -1,
			Proficiency: 4 * hand,
			Weapon: -2,
			Armor: 0,
			Shield: 0,
			Generic: 0,
		},
		HitHeaderNumDice: 1,
		HitHeaderDiceSides: 8,
		HitHeaderDiceBonus: 2,
		DamageBonus: 5,
		ProfDmgBon: 2,
		WeaponStrBonus: 3,
	}));
	const names = { 12031: "Armor", 1145: "Strength", 700: "Long Sword", 701: "Long Sword +2" };
	const pc = {
		Timers: { lastConBonus: 14 },
		getStat: (id) => stats[id] ?? 0,
		getBase: () => 46,
		isDualWielding: () => dual,
		inventory: { getSlotItem: (slot) => ({ ItemResRef: "SW", Flags: slot ? 1 : 0 }) },
	};
	const svc = {
		isEE: true,
		getString: (ref) => names[ref] ?? `#${ref}`,
		GetCombatDetails: (_pc, hand) => (dead ? {} : reports[hand]),
		gameData: {
			loadTable: () => style,
			getItem: () => ({ getItemName: (identified) => (identified ? 701 : 700) }),
		},
	};
	return { pc, svc };
}

test("RECBOX-1: each box lists the parts of its value and leaves out zero parts", () => {
	const { pc, svc } = fixture();
	assert.deepEqual(statDetails(pc, svc), {
		thac0: "15",
		damage: "9-16",
		boxes: [
			"Armor: 5\n#6347: -1\n#1151: -4\n#9466: -2\n#77517: -1\n#11767: -3",
			"#17378: 60\n#1178: +14",
			"#61932: 18\nStrength: -1\nLong Sword: -2",
			"Long Sword: 1d8+2\nStrength: +3\n#8442: +2\n#77517: +1",
		],
	});
});

test("RECBOX-1: two weapons give two values, and a dead character keeps only hit points", () => {
	const two = fixture({ dual: true });
	const details = statDetails(two.pc, two.svc);
	assert.equal(details.thac0, "15\n19");
	assert.equal(details.damage, "9-16\n9-16");
	assert.match(
		details.boxes[2],
		/Long Sword: -2\n\n#61932: 18\n.*\n#8442: \+4\nLong Sword \+2: -2$/,
	);
	const dead = fixture({ dead: true });
	assert.deepEqual(statDetails(dead.pc, dead.svc).boxes, ["", "#17378: 60\n#1178: +14", "", ""]);
});

test("RECBOX-1: the window's controls are filled only in an Enhanced Edition", () => {
	const { pc, svc } = fixture();
	const text = new Map();
	const control = (id) => ({
		frame: new Region(0, 0, 54, 16),
		setFrameOrigin() {},
		setFlags() {},
		setTooltip() {},
		setText: (t) => text.set(id, t),
		setColor() {},
	});
	const window = { getControl: control };
	updateStatDetails(window, pc, { ...svc, isEE: false }, INVENTORY_DETAILS);
	assert.equal(text.size, 0);
	updateStatDetails(window, pc, svc, INVENTORY_DETAILS);
	assert.equal(text.get(0x10000055), "15");
	assert.match(text.get(78), /60/);

	const added = [];
	const layer = {
		getControl: control,
		addSubviewInFrontOfView: (v, back) => added.push([v, back]),
	};
	addInventoryStatsPicture(layer, { ...svc, gs: {}, getImage: () => null });
	assert.equal(added.length, 0, "a missing picture is logged and adds nothing");
});

test("IWDINV-1: the background contains every emblem and needs no overlay", () => {
	const { pc, svc } = fixture();
	const own = { ...svc, gameType: "iwdee", getImage: () => assert.fail("no INVSTATS lookup") };
	const labels = new Map();
	for (const id of [56, 57, 58, 85, 86])
		labels.set(0x10000000 + id, new Label(new Region(0, 0, 54, 16), null, ""));
	const win = { getControl: (id) => labels.get(id) ?? { setText() {} } };
	addInventoryStatsPicture(win, own);
	updateStatDetails(win, pc, own, INVENTORY_DETAILS);
	for (const [id, x, y] of [
		[56, 560, 106],
		[57, 559, 210],
		[58, 559, 227],
		[85, 559, 333],
		[86, 560, 445],
	]) {
		const f = labels.get(0x10000000 + id).frame;
		assert.ok(Math.abs(f.x + f.w / 2 - x) <= 1 && Math.abs(f.y + f.h / 2 - y) <= 2, String(id));
	}
});

test("EMBLEM-1: each number stands in the middle of its painted emblem", () => {
	for (const ids of [INVENTORY_DETAILS, RECORD_DETAILS]) {
		const labels = new Map();
		for (const id of [ids.ac, ...ids.hp, ids.thac0, ids.damage])
			labels.set(id, new Label(new Region(500, 70, 54, 16), null, ""));
		const window = { getControl: (id) => labels.get(id) ?? null };
		for (let i = 0; i < 2; i++) centreEmblems(window, ids); // and stays there
		const middle = (id) => {
			const { x, y, w, h } = labels.get(id).frame;
			return [x + w / 2, y + h / 2 - ids.sink];
		};
		for (const what of ["ac", "thac0", "damage"])
			for (const axis of [0, 1])
				assert.ok(Math.abs(middle(ids[what])[axis] - ids.holes[what][axis]) <= 1.5, what);
		const [now, most] = ids.hp.map((id) => middle(id)[1]);
		assert.ok(Math.abs((now + most) / 2 - ids.holes.hp[1]) <= 1.5);
		assert.ok(most - now >= 16 && most - now <= 18, "two lines, close together");
	}
});

test("STATWHY-1: a hint's lines add up to the number, and say what it means", () => {
	const { pc, svc } = fixture({ dual: true });
	const real = pc.getStat;
	pc.getStat = (id) => (id === IE.IE_ARMORCLASS ? 1 : real(id));
	const hints = statHints(pc, svc);
	const sum = (text) =>
		text
			.split("\n")
			.map((line) => /^([+-]?\d+) {2}/u.exec(line)?.[1])
			.filter(Boolean)
			.reduce((a, b) => a + Number(b), 0);
	assert.match(hints.ac, /^#17183: 1\n10 {2}without armor\n-5 {2}Armor\n/u);
	assert.equal(sum(hints.ac), 1, "a rest nobody names included");
	assert.equal(sum(hints.hp), 60);
	const [first, second] = hints.thac0.split(/\n\n(?=#9457)/u);
	assert.equal(sum(first), 15);
	assert.match(first, /Armor Class 5 takes 10 or more/u, "roll + 5 >= 15 (TIEHITS-1)");
	assert.equal(sum(second), 19);
	assert.match(hints.damage, /^Damage, Long Sword: 9-16\n1d8\+2 {2}Long Sword\n\+3 {2}Strength/u);
	assert.match(hints.damage, /12\.5 on average/u);
	const dead = fixture({ dead: true });
	assert.deepEqual(statHints(dead.pc, dead.svc).thac0, "");
});

test("STYLEAC-1: the style bonus is read from AC_BASE", () => {
	const { pc, svc } = fixture();
	assert.equal(getACStyleBonus(pc, svc.gameData, svc.GetCombatDetails), -2);
	const old = new Table("2DA V1.0\n0\n AC\nSINGLEWEAPON-2 -1\n");
	assert.equal(getACStyleBonus(pc, { loadTable: () => old }, svc.GetCombatDetails), -1);
});

test("LABEL-BG-1: a two-layer font is never printed without colours in an Enhanced Edition", (t) => {
	t.after(() => setLabelFeatureProvider(null));
	const printed = (background, ee) => {
		setLabelFeatureProvider((flag) => ee && flag === GFFlags.HAS_EE_EFFECTS);
		let colors;
		const print = (_rgn, _text, _align, c) => {
			colors = c;
		};
		const font = { background, LineHeight: 13, print };
		new Label(new Region(0, 0, 100, 20), font, "Strength").drawSelf({}, new Region(), new Region());
		return colors;
	};
	assert.equal(printed(true, true).fg.r, 206);
	assert.equal(printed(false, true), null);
	assert.equal(printed(true, false), null);
});

test("RECBOX-2, HEADLINE-1: boxes get their insets, and a label moves to its neighbour's line", () => {
	const { pc, svc } = fixture();
	const margins = new Map();
	const area = (id) => ({
		frame: new Region(0, 0, 54, 16),
		setFrameOrigin() {},
		setFlags() {},
		setTooltip() {},
		getMargins: () => ({ top: 0, right: 17, bottom: 0, left: 3 }),
		setMargins: (m) => margins.set(id, m),
		setText() {},
		setColor() {},
	});
	updateStatDetails({ getControl: area }, pc, svc, INVENTORY_DETAILS);
	assert.deepEqual(margins.get(79), { top: 8, right: 17, bottom: 0, left: 3 });

	const label = (y, h) => new Label(new Region(5, y, 50, h), null, "");
	const labels = { 1: label(168, 24), 2: label(173, 30) };
	levelLabels({ getControl: (id) => labels[id] }, 1, 2);
	assert.deepEqual([labels[1].frame.x, labels[1].frame.y], [5, 176]);
	levelLabels({ getControl: () => null }, 1, 2);
});
