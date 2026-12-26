// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/GameScript.cpp
// Purpose: Build BCS action, trigger, and object dispatch from IDS tables.
// Readiness: 99% (partial)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GameScript.cpp:1284–1801. Resource loading is supplied by the caller.

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { error } from "@gemrb-js/formats/core/Logging/Logging.js";
import { TABLE_NPOS } from "../Table.js";
import { actionLinksBatch } from "./ActionLinks.js";
import { dialogActionLinks, dialogTriggerLinks } from "./DialogLinks.js";
import { ScriptRuntime } from "./GameScript.js";
import { journalActionLinks } from "./JournalLinks.js";
import { Matching } from "./Matching.js";
import { ParseBCS } from "./ParseBCS.js";
import { ParseText } from "./ParseText.js";
import {
	AF_CHASE,
	AF_DLG_INSTANT,
	AF_FILE_MASK,
	AF_HAS_OBJECT,
	AF_INSTANT,
	AF_SCR_INSTANT,
	AF_SLEEP,
	MAX_ACTIONS,
	MAX_NESTING,
	MAX_OBJECT_FIELDS,
	MAX_OBJECTS,
	MAX_TRIGGERS,
	TF_CONDITION,
	TF_HAS_OBJECT,
	TF_SAVED,
} from "./ScriptFlags.js";
import { actionLinks, idsLinks, objectLinks, triggerLinks } from "./ScriptLinks.js";
import { statTriggerLinks } from "./StatTriggerLinks.js";
import { travelActionLinks } from "./TravelLinks.js";
import { variableActionLinks, variableTriggerLinks } from "./VariableLinks.js";

/** FindLink (GameScript.cpp:1285–1299) compares a prefix up to the opening paren.
 * The upstream table lists shorter/exact names before longer ones (e.g. setname before
 * setnamelessclass, floatmessage before floatmessagefixed), so an exact match is preferred
 * first to reproduce that ordering regardless of link-array registration order. */
function findLink(symbol, links) {
	const name = symbol.toLowerCase().split("(")[0];
	if (!name) return undefined;
	return links.find(([link]) => link === name) ?? links.find(([link]) => link.startsWith(name));
}

/** printFunction (GameScript.cpp:1323–1331) — the diagnostic symbol format:
 * `AppendFormat("{} {:*^{}}", value, str, len)` with `len = str.find_first_of('(')`, or
 * `"{} {}"` when there is no paren. A fmt field narrower than its text does **not**
 * truncate (it only pads a shorter one), and `str` always carries that `(` at `len`, so
 * both branches print the symbol **whole** — `Left space(foo)`. The port used to slice at
 * the paren, dropping every parameter list from the setup diagnostics (W17-S6-09). */
export function printFunction(symbol, value) {
	return `${value} ${symbol}`;
}

// GameScript.cpp:588,663,849,949–952,974,1105–1108: these names
// share a C++ function pointer. Preserve that identity when binding IDS rows;
// wrapper functions otherwise report false collisions for ordinary synonyms.
// Exported for the link-census test (r1336-…-census.test.js).
export const actionAliases = new Map([
	["useitemslot", "useitem"],
	["useitempointslot", "useitempoint"],
	["setdialog", "setdialogue"],
	["setleavepartydialoguefile", "setleavepartydialogfile"],
	["escapeareamove", "escapearea"],
	["createcreatureobjectcopyeffect", "createcreatureobjectcopy"],
	["playdeadinterruptable", "playdeadinterruptible"],
	// EE synonym symbols share the classic C++ function (GemRB actionnames table,
	// GameScript.cpp:503,514,613,700,702–709,876–881,944,962,1035,1108). Binding
	// them to the same handler instance avoids false IDS collisions.
	["addmapnotecolor", "addmapnote"],
	["addxpworthonce", "addxpworth"],
	["destroyallfragileequipment", "destroyalldestructableequipment"],
	["forcerandomencounterentry", "forcerandomencounter"],
	["forcespellres", "forcespell"],
	["forcespellpointres", "forcespellpoint"],
	["forcespellpointrangeres", "forcespellpointrange"],
	["forcespellrangeres", "forcespellrange"],
	["reallyforcespellres", "reallyforcespell"],
	["reallyforcespelldeadres", "reallyforcespelldead"],
	["reallyforcespellpointres", "reallyforcespellpoint"],
	["setcutscenelite", "setcursorstate"],
	["setglobalrandomplus", "setglobalrandom"],
	// GameScript.cpp:599,1065 — "createvisualeffectobjectSticky" and
	// "stickysinisterpoof" both bind GameScript::CreateVisualEffectObjectSticky.
	["createvisualeffectobjectsticky", "stickysinisterpoof"],
	["startcutsceneex", "startcutscene"],
	["useitemslotability", "useitem"],
	// GameScript.cpp:819–821: both names bind GameScript::MoveToSavedLocation.
	["movetosavedlocationn", "movetosavedlocation"],
	// PSTEE-5: PST:EE lists each pair at one ACTION.IDS value, and upstream binds both names to one
	// function, so its collision check (GameScript.cpp:1460–1465) stays silent: SetFaction
	// (:558,957), SetTeam (:564,1003), RunAwayFrom (:916–917), ReallyForceSpell (:875,879).
	["changefaction", "setfaction"],
	["changeteam", "setteam"],
	["runawayfromex", "runawayfrom"],
	["reallyforcespelllevel", "reallyforcespell"],
	// Port extension (PSTEE-5, audit-pstee-actions-triggers-2026-12-14.md): PST:EE's
	// StartCutScenePST(S:CutScene*,I:Value*) "seems to work like StartCutSceneEx" (IESDP
	// _data/actions/459-pstee.yml), which GemRB binds to StartCutScene (GameScript.cpp:1035).
	["startcutscenepst", "startcutscene"],
	// Port deviation (PSTEE-16, rule 25): RunToSavedPlace() (IESDP 460-pstee: "return to their home
	// location, running … overridden by SavePlace()") is RunToSavedLocation with no object
	// (Actions.cpp:1387–1415: saved position, else HomeLocation, IF_RUNNING).
	["runtosavedplace", "runtosavedlocation"],
]);

function canonicalActionLinks(links) {
	const byName = new Map(links.map((l) => [l[0], l]));
	const out = links.map(([name, handler, flags]) => {
		const canonical = actionAliases.get(name);
		const target = canonical && byName.get(canonical);
		return [name, target?.[1] ?? handler, flags];
	});
	// Register the EE synonym symbols themselves so FindLink exact-matches them to
	// the shared classic handler (same reference → no collision at the shared id).
	for (const [ee, canonical] of actionAliases) {
		const target = byName.get(canonical);
		if (target && !byName.has(ee)) out.push([ee, target[1], target[2]]);
	}
	return out;
}

function createOpcodeTable(kind, limit, symbols, links, log) {
	const handlers = [];
	const flags = [];
	const missing = [];
	const isTrigger = kind === "trigger";
	const opcode = (value) => (isTrigger ? value & 0x3fff : value);
	const metadata = (symbol, value, defaults) =>
		defaults |
		(isTrigger && value & 0x4000 ? TF_CONDITION : 0) |
		(symbol.toLowerCase().includes("o:") ? (isTrigger ? TF_HAS_OBJECT : AF_HAS_OBJECT) : 0);
	const entries = kind === "object" ? symbols.entries.toReversed() : symbols.entries;

	// SetupTriggers / SetupActions / SetupObjects (GameScript.cpp:1383–1553).
	// upstream logs "Trigger/action/object {} ({}) is too high, ignoring" (:1395/:1456/:1511)
	const kindWord = kind === "trigger" ? "Trigger" : kind;
	for (const { value, symbol } of entries) {
		const id = opcode(value);
		if (id < 0 || id >= limit) {
			log("error", `${kindWord} ${id} (${symbol}) is too high, ignoring`);
			continue;
		}
		const link = findLink(symbol, links);
		if (handlers[id]) {
			if (link && handlers[id] !== link[1]) {
				// Deviation: EE ACTION.IDS lists RestParty() then RestPartyEx(I:Gold*,...) at id 230, and
				// the EE engine treats the id as RestPartyEx (GemRB's first-wins order would run the pst
				// RestParty handler with RestPartyEx's parameter layout). Prefer the Ex handler.
				if (kind === "action" && symbol.toLowerCase().startsWith("restpartyex")) {
					handlers[id] = link[1];
					flags[id] = metadata(symbol, value, link[2] ?? 0);
					log("message", `${symbol} supersedes RestParty at ${kind} ${id} (EE)`);
				} else {
					// "{} is in collision with " + printFunction(…, i): the trigger block names the
					// **existing** symbol (poi->Name, :1404), the action and object blocks name the
					// new one (:1464, :1521) — the two spellings differ when their prototypes do.
					log(
						"warning",
						`${symbol} is in collision with ${printFunction(isTrigger ? link[0] : symbol, id)}`,
					);
				}
			} else if (inDebugMode(isTrigger ? DebugMode.TRIGGERS : DebugMode.ACTIONS)) {
				// :1407–1411,:1467–1471,:1524–1528 — the synonym DEBUG line the port dropped
				log("debug", `${symbol} is a synonym of ${printFunction(symbol, id)}`);
			}
		} else if (link) {
			handlers[id] = link[1];
			if (kind !== "object") flags[id] = metadata(symbol, value, link[2] ?? 0);
		} else {
			// `value` rides along for the retry pass: upstream re-reads the row by index
			// (`table->GetValueIndex(j)`, unmasked) in the "Couldn't assign" line.
			missing.push({ id, symbol, value });
		}
	}
	for (const { id, symbol, value } of missing) {
		const existing = handlers[id];
		if (existing) {
			// CheckSynonym (GameScript.cpp:1373–1381, called at :1438/:1494/:1546) is a plain
			// two-string Log — `"{} is a synonym of {}"` with the symbol and the *link table's*
			// name for the shared handler (`names[i].Name`), never printFunction(name, i).
			const linkName = links.find(([, fn]) => fn === existing)?.[0];
			log("message", `${symbol} is a synonym of ${linkName ?? symbol}`);
		} else {
			// GameScript.cpp:1443,1498,1550 — printFunction(table, j) prints
			// `table->GetValueIndex(j)` **unmasked** (:1333–1341), so a condition trigger
			// shows 16774 where the port printed the masked 14470… (:1334 vs opcode()).
			log("warning", `Couldn't assign function to ${kind}: ${printFunction(symbol, value)}`);
		}
	}
	return { handlers, flags, metadata, opcode, symbols, links, kind, limit };
}

/** SetupOverrideActions / SetupOverrideTriggers (GameScript.cpp:1555–1635). */
function applyOverrides(table, overrides, log) {
	let nextTriggerObjectID = 0;
	for (const { value, symbol } of overrides?.entries ?? []) {
		const id = table.opcode(value);
		if (id < 0 || id >= table.limit) {
			// GameScript.cpp:1562/:1601 -- "action/Trigger {} ({}) is too high, ignoring"
			const kindWord = table.kind === "trigger" ? "Trigger" : table.kind;
			log("error", `${kindWord} ${id} (${symbol}) is too high, ignoring`);
			continue;
		}
		const isTrigger = table.kind === "trigger";
		if (
			isTrigger &&
			!nextTriggerObjectID &&
			symbol.toLowerCase() === "nexttriggerobject(o:object*)"
		) {
			nextTriggerObjectID = id;
		}
		const link = findLink(symbol, table.links);
		if (!link) {
			// GameScript.cpp:1610–1615 builds "Couldn't assign function to override
			// trigger: " and then `continue`s without logging it. Port addition
			// (rule 12): a dropped override must reach the console.
			log(
				"warning",
				`Couldn't assign function to override ${table.kind}: ${printFunction(symbol, id)}`,
			);
			continue;
		}
		const [, handler, defaults = 0] = link;
		const flags = table.metadata(symbol, value, defaults);
		if (!table.handlers[id]) {
			table.symbols.addSymbol(symbol, value);
		} else {
			const differs = isTrigger
				? table.flags[id] !== (defaults | (value & 0x4000 ? TF_CONDITION : 0))
				: (table.flags[id] & AF_FILE_MASK) !== (defaults & AF_FILE_MASK);
			if (table.handlers[id] !== handler || differs) {
				// GameScript.cpp:1575–1577,1620–1624 — "{} overrides existing action "
				// + printFunction(existing table row); the port has no symbol index
				// lookup here, so it prints the incoming symbol as upstream's else-limb does.
				log("message", `${symbol} overrides existing ${table.kind} ${printFunction(symbol, id)}`);
			}
		}
		table.handlers[id] = handler;
		table.flags[id] = flags;
	}
	return nextTriggerObjectID;
}

/** LoadActionFlags (GameScript.cpp:1341–1370) / SetupSavedTriggers (:1637–1664). */
function applyFlags(table, symbols, name, flag, log) {
	for (const { value, symbol } of symbols.entries.toReversed()) {
		const id = table.opcode(value);
		if (id < 0 || id >= table.limit) {
			// GameScript.cpp:1359 -- "{} action {} ({}) is too high, ignoring"
			const kindWord = table.kind === "trigger" ? "Trigger" : table.kind;
			log("error", `${name} ${kindWord} ${id} (${symbol}) is too high, ignoring`);
		} else if (!table.handlers[id]) {
			log("warning", `${name} ${table.kind} ${id} (${symbol}) doesn't exist, ignoring`);
		} else {
			table.flags[id] |= flag;
		}
	}
}

/** InitializeObjectIDS / InitializeDialogObjectIDS (GameScript.cpp:1666–1734). */
function readObjectLayouts(table, links, log) {
	const field = (name) => table.queryFieldSigned(name, "DATA");
	const objectIDSCount = field("OBJECT_IDS_COUNT");
	const maxObjectNesting = field("MAX_OBJECT_NESTING");
	const extraParametersCount = field("EXTRA_PARAMETERS_COUNT");
	const hasAdditionalRect = field("ADDITIONAL_RECT") !== 0;
	const hasTriggerPoint = field("TRIGGER_POINT") !== 0;
	// GameScript.cpp:1671–1672,1688–1689 — upstream error() is FATAL+abort; JS throws
	if (objectIDSCount < 0 || objectIDSCount > MAX_OBJECT_FIELDS)
		error("GameScript", "The IDS Count shouldn't be more than 10!");
	if (maxObjectNesting < 0 || maxObjectNesting > MAX_NESTING)
		error("GameScript", "The Object Nesting Count shouldn't be more than 5!");
	const idsRow = table.getRowIndex("OBJECT_IDS_COUNT");
	const dialogRow = table.getRowIndex("DIALOG_IDS_COUNT");
	const orderRow = table.getRowIndex("DIALOG_IDS_ORDER");
	const objectIDSTableNames = Array.from({ length: objectIDSCount }, (_, i) =>
		table.queryField(idsRow, i + 1),
	);
	const dialogIDSTableNames =
		dialogRow === TABLE_NPOS
			? [...objectIDSTableNames]
			: Array.from({ length: table.queryFieldSigned(dialogRow, 0) }, (_, i) =>
					table.queryField(dialogRow, i + 1),
				);
	const dialogIDSOrder = dialogIDSTableNames.map((_, i) =>
		orderRow === TABLE_NPOS ? i : table.queryFieldSigned(orderRow, i + 1) - 1,
	);
	/** Layout counts (GameScript.cpp:1695–1732) -- verified, unit-tested (script-tables.test.js). */
	const dialogObjectIDSCount = dialogIDSTableNames.length;
	const objectFieldsCount = objectIDSCount - extraParametersCount;
	const idTargets = objectIDSTableNames.map((name) => {
		const match = links.find(([link]) => link === name.toLowerCase());
		if (!match) log("warning", `Couldn't assign ids target: ${name}`);
		return match?.[1];
	});
	return {
		objectIDSCount,
		dialogObjectIDSCount,
		maxObjectNesting,
		extraParametersCount,
		objectFieldsCount,
		hasAdditionalRect,
		hasTriggerPoint,
		objectIDSTableNames,
		dialogIDSTableNames,
		dialogIDSOrder,
		idTargets,
	};
}

/**
 * InitializeIEScript (GameScript.cpp:1736–1801). Each game supplies its loaded
 * IdsTable/Table resources. Optional ordered link lists extend the ported
 * handlers. The runtime, parser and matcher share the resulting tables.
 */
export function initializeIEScript({
	loadSymbol,
	loadTable,
	game,
	hasFeature = () => false,
	log = () => {},
	links = {},
	matchingOptions = {},
	runtimeOptions = {},
}) {
	const triggerSymbols = loadSymbol("trigger");
	const actionSymbols = loadSymbol("action");
	const objectSymbols = loadSymbol("object");
	const gemact = loadSymbol("gemact");
	const gemtrig = loadSymbol("gemtrig");
	const scriptTable = loadTable("script");
	// GameScript.cpp:1752–1762 — upstream error() is FATAL+abort. The port's loadSymbol
	// merges LoadSymbol(<0) and GetSymbol(null) into one null, so upstream's separate
	// "damaged!" limb (:1762) collapses into this "missing!" throw (recorded r1455).
	if (!triggerSymbols || !actionSymbols || !objectSymbols || !scriptTable) {
		error("GameScript", "A critical scripting file is missing!");
	}
	const layout = readObjectLayouts(scriptTable, [...idsLinks, ...(links.ids ?? [])], log);
	const triggers = createOpcodeTable(
		"trigger",
		MAX_TRIGGERS,
		triggerSymbols,
		[
			...triggerLinks,
			...statTriggerLinks,
			...variableTriggerLinks,
			...dialogTriggerLinks,
			...(links.triggers ?? []),
		],
		log,
	);
	const actions = createOpcodeTable(
		"action",
		MAX_ACTIONS,
		actionSymbols,
		canonicalActionLinks([
			...actionLinks,
			...actionLinksBatch,
			...variableActionLinks,
			...dialogActionLinks,
			...journalActionLinks,
			...travelActionLinks,
			...(links.actions ?? []),
		]),
		log,
	);
	applyOverrides(actions, gemact, log);
	// Port deviation (owner directive, rule 25): the Enhanced Editions declare NextTriggerObject in
	// their own trigger.ids (0x40e0). Upstream looks in gemtrig.ids alone and ships an empty one for
	// BGEE and BG2EE, so 119 conditions of BG2:EE, the companions' combat scripts among them, never
	// hold. The redirected trigger also runs as the object there; see ScriptRuntime.evaluateTrigger.
	let nextTriggerObjectID = applyOverrides(triggers, gemtrig, log);
	const redirectsSender = hasFeature(GFFlags.HAS_EE_EFFECTS);
	if (!nextTriggerObjectID && redirectsSender)
		nextTriggerObjectID = triggers.opcode(
			triggerSymbols.valueOf("NextTriggerObject(O:Object*)") ?? 0,
		);
	const objects = createOpcodeTable(
		"object",
		MAX_OBJECTS,
		objectSymbols,
		[...objectLinks, ...(links.objects ?? [])],
		log,
	);
	const loadActionFlags = (name, flag, required = false) => {
		const symbols = loadSymbol(name);
		if (symbols) applyFlags(actions, symbols, name, flag, log);
		else if (required) error("GameScript", "Couldn't find {} symbols!", name); // GameScript.cpp:1346
	};
	const dlginst = loadSymbol("dlginst");
	if (dlginst) {
		applyFlags(actions, dlginst, "dlginst", AF_DLG_INSTANT, log);
		loadActionFlags("scrinst", AF_SCR_INSTANT, true);
	} else {
		loadActionFlags("instant", AF_INSTANT, true);
	}
	loadActionFlags("actsleep", AF_SLEEP);
	loadActionFlags("chase", AF_CHASE);
	const saved = loadSymbol("svtriobj");
	if (saved) applyFlags(triggers, saved, "svtriobj", TF_SAVED, log);
	else log("warning", "Couldn't find saved trigger symbols!"); // GameScript.cpp:1642 WARNING;
	// upstream's second limb (:1645–1646 error() when the symbol index exists but
	// GetSymbol returns null) is merged into loadSymbol's single null — same recorded
	// merge as the 1754/1762 pair above (r1455)

	const parser = new ParseBCS({
		...layout,
		nextTriggerObjectID,
		redirectsSender,
		actionFlags: actions.flags,
		triggerFlags: triggers.flags,
		log,
	});
	const matching = new Matching({
		...matchingOptions,
		...layout,
		game,
		hasFeature,
		objects: objects.handlers,
		getObjectFilterName: (id) => objectSymbols.symbolOf(id),
		warn: (message) => log("warning", message),
	});
	const textCompiler = new ParseText({
		...layout,
		loadSymbol,
		actionSymbols,
		triggerSymbols,
		overrideActions: gemact,
		actionFlags: actions.flags,
		triggerFlags: triggers.flags,
		log,
	});
	const runtime = new ScriptRuntime({
		generateAction: (text) => textCompiler.generateAction(text),
		generateActionDirect: (text, target) => textCompiler.generateActionDirect(text, target),
		generateTrigger: (text) => textCompiler.generateTrigger(text),
		...runtimeOptions,
		hasFeature,
		log,
		parser,
		matching,
		triggers: triggers.handlers,
		actions: actions.handlers,
		actionFlags: actions.flags,
		triggerFlags: triggers.flags,
		getActionName: (id) => actionSymbols.symbolOf(id),
		getTriggerName: (id) => triggerSymbols.symbolOf(id),
	});
	return {
		runtime,
		parser,
		textCompiler,
		matching,
		layout,
		nextTriggerObjectID,
		noCreate: hasFeature(GFFlags.NO_NEW_VARIABLES),
		hasKaputz: hasFeature(GFFlags.HAS_KAPUTZ),
		maxOperatingDistance: hasFeature(GFFlags.AREA_OVERRIDE) ? 120 : 40,
		symbols: { triggers: triggerSymbols, actions: actionSymbols, objects: objectSymbols },
	};
}
