// SPDX-License-Identifier: GPL-2.0-or-later
// The four statistics boxes of the BG2:EE Inventory and Record windows (RECBOX-1), and the
// readable colour of labels that set none (LABEL-BG-1).
import assert from "node:assert/strict";
import test from "node:test";
import { setLabelFeatureProvider } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { GFFlags } from "../src/core/globals.js";
import { Region } from "../src/core/Region.js";
import { getACStyleBonus } from "../src/GUIScripts/GUICommon.js";
import {
	addInventoryStatsPicture,
	INVENTORY_DETAILS,
	levelLabels,
	statDetails,
	updateStatDetails,
} from "../src/GUIScripts/StatDetails.js";
import { IE } from "../src/includes/ie_stats.js";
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
	const control = (id) => ({ setText: (t) => text.set(id, t), setColor() {} });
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
