// Script harness — decodes every compiled BCS an area references (area
// script, ARE actor overrides, CRE script slots) and prints each response
// block with every trigger/action id resolved through TRIGGER.ids /
// ACTION.ids, unknown ids highlighted. Dev tool only (AGENTS.md rule 5):
// it reads and renders engine state, decides nothing.
//
// Why it exists: the BCS evaluator (packages/sim script-runner) implements
// a growing allowlist; this page answers "what does the demo's scripting
// actually use, and which ids are not ported yet?" per area without writing
// throwaway Node probes.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	createGameSources,
	mainLogger,
	parseAre,
	parseAreEntities,
	parseBcs,
	parseCre,
	parseIds,
	TYPE_BY_EXT,
} from "@grb/core";
import { webCompression } from "@grb/platform-web/compression";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";

const params = new URLSearchParams(location.search);
const GAME = params.get("game") ?? "/game";
const DEFAULT_AREA = params.get("area") ?? "AR0601";

/** CRE script-slot order as read by parseCre (0x248, CREImporter order). */
const CRE_SLOTS = ["override", "class", "race", "general", "default"];

const statusEl = document.getElementById("status");
const areasEl = /** @type {HTMLSelectElement} */ (document.getElementById("areas"));
const outEl = document.getElementById("out");
const summaryEl = document.getElementById("summary");

/** @type {{ ready:boolean, area:string, totals:object, scripts:object[] }} */
const harness = {
	ready: false,
	area: "",
	totals: {},
	scripts: [],
};
window.__grbScriptsHarness = harness;

function say(msg) {
	statusEl.textContent = msg;
	mainLogger.debug("ScriptsHarness", "{}", msg);
}

const el = (tag, cls, text) => {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
};

const hdr = (table, ...cols) => {
	const tr = document.createElement("tr");
	for (const c of cols) tr.append(el("th", undefined, c));
	table.append(tr);
};

/**
 * ResRef fields are empty/"0"/"NONE" for "no script" — same law as
 * area-boot's NO_SCRIPT and Scriptable::SetScript (Scriptable.cpp:120–136:
 * "NONE is an 'invalid' script name, seldom used to reset the slot").
 */
function isRealResRef(s) {
	return typeof s === "string" && s.length > 0 && !["", "0", "NONE"].includes(s.toUpperCase());
}

function paramString(x) {
	const nums = [x.int0, x.x, x.y, x.int1, x.int2].filter((v) => typeof v === "number" && v !== 0);
	const strs = [x.str0, x.str1].filter((s) => typeof s === "string" && s.length > 0 && s !== "0");
	const obj = x.object && !x.object.isNull() ? `@${x.object.name || "obj"}` : "";
	const parts = [...(nums.length ? [nums.join(",")] : []), ...strs.map((s) => `"${s}"`), obj];
	return parts.length ? `[${parts.join(" ")}]` : "";
}

/** One compiled trigger (condition side) row; unknown ids get .unk. */
function triggerRow(c, triggerIds, stats, unknown) {
	// TRIGGER.ids stores condition triggers WITH the 0x4000 TF_CONDITION
	// flag baked into the value (see the ids dump in decisions.md), while
	// parseBcs masks it off (ParseBCS.cpp:127). Resolve rawId first, then
	// the masked id — exactly the table GemRB's evaluator indexes.
	const name = triggerIds?.symbolOf(c.rawId) ?? triggerIds?.symbolOf(c.id);
	stats.triggers++;
	const tr = document.createElement("tr");
	tr.append(
		el("td", undefined, String(c.id)),
		el("td", name ? undefined : "unk", name ?? `UNKNOWN_TRIGGER_${c.id}`),
		el("td", "params", paramString(c)),
		el("td", "dim", c.isCondition ? "cond" : ""),
	);
	if (name) stats.triggersKnown++;
	else unknown.set(c.id, (unknown.get(c.id) ?? 0) + 1);
	return tr;
}

/** One compiled action row; the weight is the response's random weight. */
function actionRow(a, actionIds, stats, unknown) {
	const name = actionIds?.symbolOf(a.id);
	stats.actions++;
	const tr = document.createElement("tr");
	tr.append(
		el("td", undefined, String(a.id)),
		el("td", name ? undefined : "unk", name ?? `UNKNOWN_ACTION_${a.id}`),
		el("td", "params", paramString(a)),
	);
	if (name) stats.actionsKnown++;
	else unknown.set(a.id, (unknown.get(a.id) ?? 0) + 1);
	return tr;
}

function renderScript(bcs, { triggerIds, actionIds }, stats, unknownTriggers, unknownActions) {
	const det = el("details");
	det.append(
		el(
			"summary",
			"script-title",
			`${bcs.name}.bcs — ${bcs.blocks.length} blocks · ${bcs.blocks.reduce((n, b) => n + b.responses.reduce((m, r) => m + r.actions.length, 0), 0)} actions`,
		),
	);
	for (const [bi, block] of bcs.blocks.entries()) {
		det.append(el("h4", "dim", `block #${bi}`));
		const t = el("table");
		hdr(t, "id", "trigger", "params", "flag");
		for (const cond of block.conditions)
			for (const c of cond.triggers) t.append(triggerRow(c, triggerIds, stats, unknownTriggers));
		det.append(el("div", "if", "IF"), t);
		for (const [ri, resp] of block.responses.entries()) {
			const at = el("table");
			hdr(at, "id", "action", "params");
			for (const a of resp.actions) at.append(actionRow(a, actionIds, stats, unknownActions));
			det.append(el("div", "then", `THEN #${ri}`), at);
		}
	}
	return det;
}

async function main() {
	const { scheduler, key } = await createGameSources(
		new HttpFilesystem(GAME),
		{},
		{ compression: webCompression },
	);
	say("key parsed");

	const areas = [];
	for (const [mapKey] of key.resources) {
		const [name, type] = mapKey.split(":");
		if (Number(type) === TYPE_BY_EXT.are) areas.push(name);
	}
	areas.sort();
	for (const a of areas) areasEl.append(el("option", undefined, a));
	areasEl.value = areas.includes(DEFAULT_AREA) ? DEFAULT_AREA : (areas[0] ?? "");

	const [triggerIdsText, actionIdsText] = await Promise.all([
		scheduler.getText("TRIGGER", TYPE_BY_EXT.ids).catch(() => ""),
		scheduler.getText("ACTION", TYPE_BY_EXT.ids).catch(() => ""),
	]);
	const triggerIds = triggerIdsText ? parseIds(triggerIdsText, "TRIGGER.ids") : null;
	const actionIds = actionIdsText ? parseIds(actionIdsText, "ACTION.ids") : null;

	async function scan() {
		const area = areasEl.value;
		if (!area) return;
		harness.area = area;
		outEl.replaceChildren();
		summaryEl.textContent = "";
		say(`scanning ${area}…`);
		const areBytes = await scheduler.getBytes(area, TYPE_BY_EXT.are);
		const header = parseAre({ name: area, bytes: areBytes });
		const entities = parseAreEntities(areBytes, header);

		// resref → the slot labels that reference it (dedupes shared scripts)
		/** @type {Map<string, string[]>} */
		const refs = new Map();
		const add = (res, label) => {
			if (!isRealResRef(res)) return;
			const l = refs.get(res) ?? [];
			l.push(label);
			refs.set(res, l);
		};
		add(header.scriptName, `area:${header.scriptName}`);
		for (const [i, entry] of (entities.actors ?? []).entries()) {
			const who = entry.creResRef || `(unnamed#${i})`;
			add(entry.script, `${who} [are]`);
			if (!isRealResRef(entry.creResRef)) continue;
			try {
				const cre = parseCre({
					name: entry.creResRef,
					bytes: await scheduler.getBytes(entry.creResRef, TYPE_BY_EXT.cre),
				});
				cre.scripts.forEach((s, slot) => {
					add(s, `${who} ${CRE_SLOTS[slot] ?? slot}`);
				});
			} catch (err) {
				say(`CRE ${entry.creResRef}: ${err?.message ?? err}`);
			}
		}

		/** @type {Map<number, number>} id → occurrences */
		const unknownTriggers = new Map();
		const unknownActions = new Map();
		const stats = {
			blocks: 0,
			triggers: 0,
			triggersKnown: 0,
			actions: 0,
			actionsKnown: 0,
			errors: 0,
		};
		/** @type {object[]} */
		harness.scripts = [];
		let n = 0;
		for (const [res, labels] of refs) {
			say(`[${++n}/${refs.size}] ${res}.bcs`);
			/** @type {object} */
			let entry = { res, labels, ok: true, blocks: 0 };
			try {
				const bcs = parseBcs({
					name: res,
					bytes: await scheduler.getBytes(res, TYPE_BY_EXT.bcs),
				});
				stats.blocks += bcs.blocks.length;
				entry = { ...entry, blocks: bcs.blocks.length };
				outEl.append(
					renderScript(bcs, { triggerIds, actionIds }, stats, unknownTriggers, unknownActions),
				);
			} catch (err) {
				entry = { ...entry, ok: false, error: String(err?.message ?? err) };
				stats.errors++;
				outEl.append(el("div", "err", `${res}.bcs: ${err?.message ?? err}`));
			}
			harness.scripts.push(entry);
		}

		const fmt = (m) =>
			[...m]
				.sort((a, b) => b[1] - a[1])
				.map(([i, c]) => `${i}×${c}`)
				.join(", ");
		summaryEl.textContent = [
			`${area}: ${refs.size} scripts (${entities.actors?.length ?? 0} actors) — ${stats.blocks} blocks, ` +
				`${stats.triggersKnown}/${stats.triggers} triggers resolved, ` +
				`${stats.actionsKnown}/${stats.actions} actions resolved, ${stats.errors} decode errors`,
			unknownTriggers.size
				? `unknown triggers (id×count): ${fmt(unknownTriggers)}`
				: "all triggers resolved",
			unknownActions.size
				? `unknown actions (id×count): ${fmt(unknownActions)}`
				: "all actions resolved",
		].join("\n");
		harness.totals = {
			scripts: refs.size,
			blocks: stats.blocks,
			triggersKnown: stats.triggersKnown,
			triggers: stats.triggers,
			actionsKnown: stats.actionsKnown,
			actions: stats.actions,
			errors: stats.errors,
			unknownTriggers: [...unknownTriggers],
			unknownActions: [...unknownActions],
		};
		say(`done: ${area}`);
	}

	areasEl.addEventListener("change", scan);
	document.getElementById("rescan").addEventListener("click", scan);
	await scan();
	harness.ready = true;
	say(`ready (${areas.length} areas)`);
}

main().catch((err) => {
	say(`fatal: ${err?.message ?? err}`);
	mainLogger.error("ScriptsHarness", "fatal {}", err);
});
