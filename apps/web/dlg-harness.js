// Dialog harness — lists every DLG resource an area references (ARE actor
// dialog slots) and renders each one: states with their raw script triggers,
// NPC text resolved through dialog.tlk, and the transition tables with the
// IE_DLG_TR_* flags decoded plus any link to another dialog. Dev tool only
// (AGENTS.md rule 5): it reads and renders engine data, decides nothing.
//
// Why it exists: the dialog system (packages/sim dialog.js) consumes parsed
// DLGs + TLK; this page answers "does every dialog the demo actually uses
// parse, and how does its text read?" without writing throwaway probes —
// and doubles as a readable browser for dialogue authors' intent.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	createGameSources,
	DLG_TR_ACTION,
	DLG_TR_ADDJOURNAL,
	DLG_TR_FINAL,
	DLG_TR_IMMEDIATE,
	DLG_TR_JOURNAL,
	DLG_TR_QUESTGROUP,
	DLG_TR_SOLVED,
	DLG_TR_TEXT,
	DLG_TR_TRIGGER,
	DLG_TR_UNSOLVED,
	mainLogger,
	parseAre,
	parseAreEntities,
	parseDlg,
	parseTlk,
	TYPE_BY_EXT,
} from "@grb/core";
import { webCompression } from "@grb/platform-web/compression";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";

const params = new URLSearchParams(location.search);
const GAME = params.get("game") ?? "/game";
const DEFAULT_AREA = params.get("area") ?? "AR0200";

const INVALID = 0xffffffff;

/** Transition flag names — Dialog.h IE_DLG_TR_* (dlg.js re-exports). */
const FLAG_DECODE = [
	["TEXT", DLG_TR_TEXT],
	["TRIGGER", DLG_TR_TRIGGER],
	["ACTION", DLG_TR_ACTION],
	["FINAL", DLG_TR_FINAL],
	["JOURNAL", DLG_TR_JOURNAL],
	["UNSOLVED", DLG_TR_UNSOLVED],
	["ADDJOURNAL", DLG_TR_ADDJOURNAL],
	["SOLVED", DLG_TR_SOLVED],
	["IMMEDIATE", DLG_TR_IMMEDIATE],
	["QUESTGROUP", DLG_TR_QUESTGROUP],
];

const statusEl = document.getElementById("status");
const areasEl = /** @type {HTMLSelectElement} */ (document.getElementById("areas"));
const loadEl = /** @type {HTMLInputElement} */ (document.getElementById("loadname"));
const outEl = document.getElementById("out");
const summaryEl = document.getElementById("summary");

/** @type {{ ready:boolean, area:string, totals:object, dialogs:object[] }} */
const harness = {
	ready: false,
	area: "",
	totals: {},
	dialogs: [],
};
window.__grbDlgHarness = harness;

function say(msg) {
	statusEl.textContent = msg;
	mainLogger.debug("DlgHarness", "{}", msg);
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

/** ResRef "no dialog" rule — Scriptable.cpp:120–136 (NONE is invalid). */
function isRealResRef(s) {
	return typeof s === "string" && s.length > 0 && !["", "0", "NONE"].includes(s.toUpperCase());
}

function flagsText(flags) {
	const names = FLAG_DECODE.filter(([, bit]) => (flags & bit) !== 0).map(([n]) => n);
	return names.length ? names.join("|") : "—";
}

/** Where a transition leads: another dialog, a state in this one, or end. */
function targetText(t) {
	const dlg = isRealResRef(t.dialog) ? t.dialog.toUpperCase() : "";
	const state = t.stateIndex !== INVALID ? `state ${t.stateIndex}` : null;
	if (dlg) return state ? `→ ${dlg}.dlg @ ${state}` : `→ ${dlg}.dlg`;
	if (state) return `→ ${state}`;
	return "END";
}

/**
 * Parse a DLG and render states + transitions. TLK cells are placeholders
 * filled asynchronously afterwards (TLK reads are random-access I/O).
 */
function renderDlg(name, bytes, labels, tlk, tlkSpans, totals) {
	const wrap = document.createElement("details");
	wrap.open = true;
	let dlg;
	try {
		dlg = parseDlg({ name, bytes });
	} catch (err) {
		totals.errors++;
		wrap.append(el("summary", "err", `${name}.dlg — FAILED: ${err?.message ?? err}`));
		outEl.append(wrap);
		harness.dialogs.push({ name, error: String(err?.message ?? err) });
		return;
	}
	const info = `v1.${String(dlg.version).slice(1) /* 104 → "04" */} · ${dlg.states.length} states · ${dlg.transitions.length} transitions`;
	wrap.append(el("summary", "dlg-title", `${name}.dlg — ${info}`));
	if (labels.length) {
		wrap.append(el("div", "dim", `referenced by: ${labels.join(", ")}`));
	}

	// States: index, IF condition (raw script text), NPC line, transition range.
	const st = document.createElement("table");
	hdr(st, "state", "IF", "says", "transitions");
	for (let i = 0; i < dlg.states.length; i++) {
		const s = dlg.states[i];
		totals.states++;
		const tr = document.createElement("tr");
		tr.append(
			el("td", undefined, String(i)),
			el("td", "if", s.triggerText ?? ""),
			tlkTextCell(s.strRef, tlkSpans, tlk, totals),
			el(
				"td",
				"dim",
				s.transitionsCount
					? `[${s.firstTransition}…${s.firstTransition + s.transitionsCount})`
					: "none",
			),
		);
		st.append(tr);
	}
	wrap.append(st);

	// Transitions: the player-facing side.
	const tt = document.createElement("table");
	hdr(tt, "tr", "flags", "player says", "condition", "action", "journal", "target");
	for (let i = 0; i < dlg.transitions.length; i++) {
		const t = dlg.transitions[i];
		totals.transitions++;
		const tr = document.createElement("tr");
		tr.append(
			el("td", undefined, String(i)),
			el("td", "params", flagsText(t.flags)),
			tlkTextCell(t.textStrRef, tlkSpans, tlk, totals),
			el("td", "if", t.conditionText ?? ""),
			el("td", "then", t.actionText ?? ""),
			tlkTextCell(t.journalStrRef, tlkSpans, tlk, totals),
			el("td", undefined, targetText(t)),
		);
		tt.append(tr);
	}
	wrap.append(tt);
	outEl.append(wrap);
	harness.dialogs.push({
		name,
		states: dlg.states.length,
		transitions: dlg.transitions.length,
		referencedBy: labels,
	});
}

/** A TLK-backed cell: resolves "ref" → text asynchronously after render. */
function tlkTextCell(ref, tlkSpans, tlk, totals) {
	if (ref === INVALID) {
		// 0xffffffff = INVALID_STRREF: no string at all, not a missing one.
		return el("span", "dim", "—");
	}
	totals.tlkRefs++;
	const cell = el("span", "tlk", tlk ? `…0x${ref.toString(16)}` : `ref 0x${ref.toString(16)}`);
	cell.dataset.ref = String(ref);
	tlkSpans.push(cell);
	return cell;
}

/** Fill every .tlk placeholder with its dialog.tlk string. */
async function resolveTlk(tlkSpans, tlk, totals) {
	if (!tlk) return;
	const cache = new Map();
	for (const cell of tlkSpans) {
		const ref = Number(cell.dataset.ref);
		if (!cache.has(ref)) {
			let s = "";
			try {
				s = await tlk.getString(ref);
			} catch (err) {
				mainLogger.debug("DlgHarness", "tlk {} failed {}", ref, err);
			}
			cache.set(ref, s);
		}
		const s = cache.get(ref);
		if (s && s.length > 0) {
			cell.textContent = s;
			totals.tlkFound++;
		} else {
			cell.textContent = `(empty 0x${ref.toString(16)})`;
			cell.classList.add("dim");
			totals.tlkMissing++;
		}
	}
}

async function main() {
	const filesystem = new HttpFilesystem(GAME);
	const { scheduler, key } = await createGameSources(
		filesystem,
		{},
		{ compression: webCompression },
	);
	const areas = [
		...new Set(
			[...key.resources.keys()]
				.filter((k) => k.endsWith(`:${TYPE_BY_EXT.are}`))
				.map((k) => k.split(":")[0]),
		),
	]
		.sort()
		.filter((a) => a.startsWith("AR"));
	for (const a of areas) {
		const opt = document.createElement("option");
		opt.value = a;
		opt.textContent = a;
		areasEl.append(opt);
	}
	areasEl.value = areas.includes(DEFAULT_AREA) ? DEFAULT_AREA : (areas[0] ?? "");

	// dialog.tlk sits in the install root, not the KEY (main.js does the same);
	// trimmed installs may lack it — then refs render as raw refs only.
	let tlk = null;
	try {
		tlk = await parseTlk(await filesystem.open("dialog.tlk"));
		say(`tlk: ${tlk.count} strings`);
	} catch {
		say("no dialog.tlk — texts shown as refs");
	}

	/** @type {(area: string, extra?: string) => Promise<void>} */
	async function scan(area, extra) {
		harness.area = area;
		harness.dialogs = [];
		outEl.textContent = "";
		summaryEl.textContent = "";
		const totals = {
			dialogs: 0,
			states: 0,
			transitions: 0,
			tlkRefs: 0,
			tlkFound: 0,
			tlkMissing: 0,
			errors: 0,
			missing: [],
		};
		harness.totals = totals;
		say(`scanning ${area}…`);

		// Collect dialog resrefs: every ARE actor's dialog slot, plus any
		// ?dlg=NAME deep link. Deduped like the script harness does.
		/** @type {Map<string, string[]>} */
		const refs = new Map();
		const add = (name, label) => {
			const up = name.toUpperCase();
			const list = refs.get(up) ?? [];
			if (!list.includes(label)) list.push(label);
			refs.set(up, list);
		};
		const bytes = await scheduler.getBytes(area, TYPE_BY_EXT.are);
		if (bytes) {
			const header = parseAre({ name: area, bytes });
			const ents = parseAreEntities(bytes, header);
			ents.actors.forEach((a, i) => {
				if (isRealResRef(a.dialog)) {
					add(a.dialog, `#${i} ${a.creResRef.toUpperCase() || a.name.trim() || "actor"}`);
				}
			});
		} else {
			say(`no ARE bytes for ${area}`);
		}
		if (extra && isRealResRef(extra)) add(extra, "from ?dlg=");

		totals.dialogs = refs.size;
		say(`decoding ${refs.size} dialog(s)…`);
		/** @type {HTMLElement[]} */
		const tlkSpans = [];
		for (const [name, labels] of refs) {
			const dbytes = await scheduler.getBytes(name, TYPE_BY_EXT.dlg);
			if (!dbytes) {
				totals.errors++;
				totals.missing.push(name);
				outEl.append(el("div", "err", `${name}.dlg — not found in any source`));
				harness.dialogs.push({ name, error: "missing" });
				continue;
			}
			renderDlg(name, dbytes, labels, tlk, tlkSpans, totals);
		}
		await resolveTlk(tlkSpans, tlk, totals);

		summaryEl.textContent = [
			`${area}: ${totals.dialogs} dialog(s), ${totals.states} states, ${totals.transitions} transitions`,
			tlk
				? `TLK texts: ${totals.tlkFound} resolved, ${totals.tlkMissing} empty/missing, ${totals.tlkRefs} refs total`
				: "TLK unavailable (no dialog.tlk in this install)",
			totals.errors
				? `${totals.errors} error(s)${totals.missing.length ? `: missing ${totals.missing.join(", ")}` : ""}`
				: "no decode errors",
		].join("\n");
		say(`done: ${area}`);
	}

	areasEl.addEventListener("change", () => scan(areasEl.value));
	document.getElementById("rescan").addEventListener("click", () => scan(areasEl.value));
	document.getElementById("load").addEventListener("click", () => {
		const name = loadEl.value.trim();
		if (name) scan(areasEl.value, name);
	});
	loadEl.addEventListener("keydown", (e) => {
		if (e.key === "Enter") {
			const name = loadEl.value.trim();
			if (name) scan(areasEl.value, name);
		}
	});
	await scan(areasEl.value, params.get("dlg") ?? undefined);
	harness.ready = true;
	say(`ready (${areas.length} areas)`);
}

main().catch((err) => {
	say(`fatal: ${err?.message ?? err}`);
	mainLogger.error("DlgHarness", "fatal {}", err);
});
