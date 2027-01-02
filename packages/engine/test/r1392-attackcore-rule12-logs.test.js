// r1392 — rule-12: AttackCore's upstream guard logs restored (GSUtils.cpp:1542–1633,
// GSUtils.js attackCore). Upstream logs at four bail-outs the port was silent on:
//  - :1528 DEBUG "Tried attacking with an illusionary copy: {}!" (puppet < 3)
//  - :1535 WARNING "Tried attacking itself: {}!"
//  - :1550 WARNING "Tried attacking invisible/dead actor: {}!"
//  - :1564 WARNING "Weapon unusable: {}!" (no weapon header; equip-best fallback runs)
// SPDX-License-Identifier: GPL-2.0-or-later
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
import { attackCore } from "../src/core/GameScript/GSUtils.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

const mkActor = (name) => {
	const a = new Actor({});
	a.setScriptName?.(name);
	return a;
};

const rt = () => ({
	log: () => {},
	gameControl: null,
	hasFeature: () => false,
	matching: { game: { gameTime: 0, services: {} } },
});

test("r1392 attackCore: self-attack logs 'Tried attacking itself' (GSUtils.cpp:1565)", () => {
	const a = mkActor("SELF");
	let released = 0;
	a.releaseCurrentAction = () => released++;
	const { lines } = capture(() => attackCore(a, a, 0, rt()));
	assert.equal(released, 1, "action released upstream (:1534)");
	assert.ok(
		lines.some(
			(l) => l.startsWith("WARNING [AttackCore]") && l.includes("Tried attacking itself:"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1392 attackCore: puppet < 3 logs 'illusionary copy' at DEBUG (GSUtils.cpp:1558)", () => {
	const a = mkActor("PUPPET");
	a.setBase(IE.IE_PUPPETMASTERTYPE, 1);
	let released = 0;
	a.releaseCurrentAction = () => released++;
	const t = mkActor("T");
	const { lines } = capture(() => attackCore(a, t, 0, rt()));
	assert.equal(released, 0, "upstream returns without releasing (:1529)");
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("DEBUG [AttackCore]") &&
				l.includes("Tried attacking with an illusionary copy:"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1392 attackCore: dead target logs 'invisible/dead actor' (GSUtils.cpp:1580)", () => {
	const a = mkActor("ATK");
	const t = mkActor("DEAD");
	t.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	t.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	let stopped = 0;
	a.stopAttack = () => stopped++;
	const { lines } = capture(() => attackCore(a, t, 0, rt()));
	assert.equal(stopped, 1);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("WARNING [AttackCore]") && l.includes("Tried attacking invisible/dead actor:"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1392 attackCore: no weapon logs 'Weapon unusable' (GSUtils.cpp:1594)", () => {
	const a = mkActor("UNARMED");
	const t = mkActor("LIVE");
	t.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	// fresh actor has no weapon header -> the getWeapon(false) guard fires
	let equipped = 0;
	a.inventory.equipBestWeapon = () => equipped++;
	let released = 0;
	a.releaseCurrentAction = () => released++;
	const { lines } = capture(() => attackCore(a, t, 0, rt()));
	assert.equal(equipped, 1, "EquipBestWeapon(EQUIP_MELEE) fallback (:1560)");
	assert.equal(released, 1);
	assert.ok(
		lines.some((l) => l.startsWith("WARNING [AttackCore]") && l.includes("Weapon unusable:")),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("ATTACKLOG-1: who cannot reach the target names it once, not with every try", () => {
	const a = mkActor("CAT");
	a.getWeapon = () => ({});
	a.getWeaponRange = () => 2;
	a.playWarCry = () => {};
	a.releaseCurrentAction = () => {};
	a.moveNearerTo = () => {};
	const fenced = (x) => {
		const t = mkActor("HERO");
		t.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
		t.Pos.x = x;
		return t;
	};
	const [first, second] = [fenced(900), fenced(1200)];
	first.globalID = 11;
	second.globalID = 12;
	const named = [];
	const runtime = {
		...rt(),
		displaymsg: { displayConstantStringAction: (_id, _color, _who, t) => named.push(t) },
	};
	for (const target of [first, first, first, second, second, first])
		attackCore(a, target, 0, runtime);
	assert.deepEqual(
		named.map((t) => t.Pos.x),
		[900, 1200, 900],
	);
});
