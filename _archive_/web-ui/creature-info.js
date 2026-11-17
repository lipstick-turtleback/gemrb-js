// Creature inspector snapshot builder: turns one sim actor (plus the parsed
// CRE attached by area-boot) into title/subtitle + labeled sections for the
// #inspect window. The whole point is diagnostic legibility — every row shows
// a value that the engine actually stored, so a mismatch is immediately a
// get/parse/store question, not a view bug. Raw numbers stay visible next to
// any resolved IDS symbol.
//
// GemRB has no equivalent screen; its closest tool is the debug overlay. This
// is a web-host diagnostic (documented deviation, decisions.md 2026-11-08).
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseIds, TYPE_BY_EXT } from "@grb/core";

/** Ids files we can name-resolve from the install; missing files degrade to
 * raw numbers rather than erroring. */
const IDS_FILES = ["class", "race", "sex", "alignment", "ea", "type"];

/** CRE paperdoll slot names (cre_v1.txt / IESDP slot list, slots 0–37). */
const CRE_SLOT_NAMES = [
	"head",
	"belt",
	"armor",
	"shield",
	"boots",
	"ring1",
	"ring2",
	"neck1",
	"misc1",
	"weaponA",
	"quiver1",
	"quiver2",
	"quiver3",
	"weaponB",
	"weaponC",
	"weaponD",
	"belt1",
	"breast",
	"cloak",
	"offhand",
	"belt2",
	"belt3",
	"belt4",
	"belt5",
	"belt6",
	"belt7",
	"belt8",
	"belt9",
	"belt10",
	"belt11",
	"weaponE",
	"weaponF",
	"inv1",
	"inv2",
	"inv3",
	"inv4",
	"inventory",
	"in-hand",
];

/** Load the inspector's IDS tables once per scheduler, tolerating absent
 * files (BG2 demo ships them BIF-packed; the scheduler resolves either way).
 * @param {{ scheduler: { getText: (name: string, type: string) => Promise<string> } }} game
 * @returns {Promise<Map<string, {symbolOf: (v: number) => string|undefined}>>}
 */
export async function loadIdsTables(game) {
	const tables = new Map();
	await Promise.all(
		IDS_FILES.map(async (file) => {
			try {
				const text = await game.scheduler.getText(file, TYPE_BY_EXT.ids);
				if (text) tables.set(file, parseIds(text, `${file}.ids`));
			} catch {
				/* file not in the install → raw numbers for this kind */
			}
		}),
	);
	return tables;
}

/** IDS symbol for a numeric field, falling back to the raw number. */
function idsName(tables, kind, value) {
	const sym = tables?.get(kind)?.symbolOf(value);
	return sym ? `${value} ${sym}` : `${value}`;
}

/**
 * Compact identity for the dialog window header ("who is talking"):
 * TLK name + race/creature-type IDS symbols, host-resolved law as usual.
 * @param {any} actor sim Scriptable (with .cre when the CRE parsed)
 * @param {{ tlk?: (id: number|null) => string|null, ids?: Map<string, any> }} opts
 */
export function creatureIdentity(actor, { tlk = () => null, ids } = {}) {
	const cre = actor.cre ?? null;
	const name =
		(tlk(actor.longNameStrRef ?? -1) ?? "").trim() ||
		actor.shortName ||
		actor.scriptName ||
		`#${actor.globalId}`;
	return {
		name,
		race: cre ? idsName(ids, "race", cre.race) : null,
		type: cre ? idsName(ids, "type", cre.type) : null,
	};
}

const hex4 = (n) => `0x${(n >>> 0).toString(16).padStart(4, "0").toUpperCase()}`;

/**
 * Attacks-per-round display. The CRE stores attacks minus a half-adjustment;
 * GemRB doubles the byte and folds past the half-step:
 * `tmpWord = tmpByte * 2; if (tmpWord > 10) tmpWord -= 11;`
 * (CREImporter.cpp:1303–1305). IE convention renders this as N/2.
 */
export function aprDisplay(storedAttacks) {
	let apr = storedAttacks * 2;
	if (apr > 10) apr -= 11;
	return `${apr}/2`;
}

/** @typedef {{ heading: string, rows: Array<[string, string]> }} SnapshotSection */
/** @typedef {{ title: string, subtitle: string, sections: SnapshotSection[], gone?: boolean }} CreatureSnapshot */

/**
 * Build the diagnostic snapshot for one actor.
 * @param {any} actor sim Scriptable (with .cre when the CRE parsed)
 * @param {{ tlk?: (id: number|null) => string|null, ids?: Map<string, any>, alive?: boolean }} opts
 *   tlk resolves long-name strrefs; ids comes from loadIdsTables().
 * @returns {CreatureSnapshot}
 */
export function creatureSnapshot(actor, { tlk = () => null, ids, alive = true } = {}) {
	const cre = actor.cre ?? null;
	const name = (tlk(actor.longNameStrRef ?? -1) ?? "").trim();
	const subtitleParts = [
		actor.scriptName || null,
		actor.creResRef ? `cre:${actor.creResRef}` : null,
		actor.animId !== undefined ? `anim ${hex4(actor.animId)}` : null,
	];
	const sections = [];

	if (!cre) {
		// Actor with no parsed CRE (embedded load failed or PC placeholder):
		// the inspector must still report what the sim does have.
		sections.push({
			heading: "sim state (no CRE parsed)",
			rows: [
				["globalId", `${actor.globalId}`],
				["pos", `${actor.pos?.x | 0},${actor.pos?.y | 0}`],
				["facing", `${actor.facing ?? "?"}`],
				["hp", actor.hp !== undefined ? `${actor.hp}/${actor.hpMax}` : "(none)"],
			],
		});
		return {
			title: name || actor.scriptName || "(nameless)",
			subtitle: subtitleParts.join(" · "),
			sections,
		};
	}

	// --- vitals: exactly what CREImporter stored (hp signed, CREImporter.cpp:1285–1289) ---
	sections.push({
		heading: "vitals",
		rows: [
			["HP", `${actor.hp ?? cre.hp}/${actor.hpMax ?? cre.maxHp}`],
			["gold", `${cre.gold}`],
			["xp", `${cre.xp}`],
			["xp value", `${cre.xpValue}`],
			["reputation", `${cre.reputation}`],
		],
	});

	// --- combat ---
	sections.push({
		heading: "combat",
		rows: [
			["AC", `${cre.effectiveAc} effective / ${cre.naturalAc} natural`],
			["THAC0", `${cre.thac0}`],
			["APR", `${aprDisplay(cre.numAttacks)} (stored ${cre.numAttacks})`],
			["weapon", actor.weapon?.resRef || "fists"],
			[
				"saves",
				`death ${cre.saves[0]} / wand ${cre.saves[1]} / poly ${cre.saves[2]} / breath ${cre.saves[3]} / spell ${cre.saves[4]}`,
			],
		],
	});

	// --- character ---
	const levels = [cre.level, cre.level2, cre.level3];
	sections.push({
		heading: "character",
		rows: [
			["class", idsName(ids, "class", cre.class)],
			["kit", `${cre.kit >>> 0}`],
			["race", idsName(ids, "race", cre.race)],
			["sex", idsName(ids, "sex", cre.sex)],
			["alignment", idsName(ids, "alignment", cre.alignment)],
			["ea", idsName(ids, "ea", cre.ea)],
			["levels", levels.join("/")],
			["state", `${hex4(cre.state)} (STATE.IDS bitmask)`],
		],
	});

	// --- abilities ---
	sections.push({
		heading: "abilities",
		rows: [
			[
				"STR/INT/WIS",
				`${cre.strength}${cre.strengthExtra ? `/${cre.strengthExtra}` : ""} / ${cre.intelligence} / ${cre.wisdom}`,
			],
			["DEX/CON/CHA", `${cre.dexterity} / ${cre.constitution} / ${cre.charisma}`],
			[
				"morale",
				`${cre.morale}/${cre.moraleBreak} (recover ${cre.moraleRecovery}, enemy ${cre.racialEnemy})`,
			],
		],
	});

	// --- animation + appearance ---
	sections.push({
		heading: "animation",
		rows: [
			["animId", `${hex4(cre.animId)}`],
			["colors", cre.colors.join(",")],
		],
	});

	// --- inventory ---
	const equipped = cre.itemSlots[38]; // equipped item index (cre_v1.txt "Equipped Item")
	const invRows = [];
	if (cre.items.length === 0) invRows.push(["items", "none"]);
	for (let i = 0; i < cre.items.length && i < 24; i++) {
		const it = cre.items[i];
		const slots = [];
		for (let s = 0; s < CRE_SLOT_NAMES.length; s++)
			if (cre.itemSlots[s] === i) slots.push(CRE_SLOT_NAMES[s]);
		invRows.push([
			`#${i}`,
			`${String(it.resRef).trim() || "(blank)"}${slots.length ? ` @${slots.join("+")}` : ""}${i === equipped ? " ★" : ""}`,
		]);
	}
	if (cre.items.length > 24) invRows.push(["…", `${cre.items.length - 24} more`]);
	sections.push({ heading: `inventory (${cre.items.length})`, rows: invRows });

	// --- spells ---
	sections.push({
		heading: "spells",
		rows: [
			["known", `${cre.knownSpells.length}`],
			["memorized", `${cre.memorizedSpells.length}`],
		],
	});

	// --- scripts (CRE block, ARE overrides applied at boot are on the actor) ---
	const scriptKinds = ["override", "class", "race", "general", "default"];
	sections.push({
		heading: "scripts",
		rows: scriptKinds.map((kind, i) => [kind, String(cre.scripts[i] ?? "").trim() || "(none)"]),
	});

	// --- live sim state: proves the inspector updates, not just parses ---
	sections.push({
		heading: "live",
		rows: [
			["globalId", `${actor.globalId}`],
			["pos", `${actor.pos?.x | 0},${actor.pos?.y | 0}`],
			["facing", `${actor.facing ?? "?"}`],
			["action queue", `${actor.actionQueue?.length ?? 0}`],
			["effects", `${actor.fxqueue?.effects?.length ?? 0}`],
			["alive", alive ? "yes" : "GONE (left the map)"],
		],
	});

	return {
		title: name || actor.scriptName || (actor.creResRef ? `(${actor.creResRef})` : "(nameless)"),
		subtitle: subtitleParts.join(" · "),
		sections,
	};
}
