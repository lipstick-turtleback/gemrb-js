// Text script compiler — port of GemRB `core/GameScript/ParseText.cpp`.
// DLG resources store RAW script text ("Global(\"q\",\"GLOBAL\",0)") in their
// trigger/action tables; GemRB compiles each statement at import time against
// the ACTION.ids / TRIGGER.ids prototype strings ("ForceSpell(O:OBJECT*,
// I:SPELL*)"), packing parameters into the same Action/Trigger records the
// binary BCS compiler produces. We emit the existing runner shape
// {id, flags, int0..2, str0/str1, object(s), name} so compiled dialog scripts
// execute through the same handlers as BCS scripts.
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@grb/core";

/** GemRB GetIdsValue symbol terminators (ParseText.cpp:30–50). */
const SYMBOL_STOP = /[)\],.]/;

/**
 * Split a script-text blob into single-call statements — port of the
 * DLGImporter GetStrings/GetActionLength pair: statements are complete
 * `Name(...)` calls; `//` comments and whitespace/semicolons separate them.
 * @param {string} text raw script text from a DLG table
 * @returns {string[]}
 */
export function splitStatements(text) {
	const out = [];
	const s = text ?? "";
	let i = 0;
	while (i < s.length) {
		while (i < s.length && (/[\s;]/.test(s[i]) || (s[i] === "/" && s[i + 1] === "/"))) {
			if (s[i] === "/") {
				while (i < s.length && s[i] !== "\n") i++;
				continue;
			}
			i++;
		}
		if (i >= s.length) break;
		const start = i;
		let depth = 0;
		let inQuote = false;
		while (i < s.length) {
			const c = s[i];
			if (inQuote) {
				if (c === '"') inQuote = false;
			} else if (c === '"') inQuote = true;
			else if (c === "(") depth++;
			else if (c === ")") {
				depth--;
				if (depth === 0) {
					i++;
					break;
				}
			} else if (c === "/" && s[i + 1] === "/") {
				// comment inside a statement (GetActionLength skips them mid-line)
				while (i < s.length && s[i] !== "\n") i++;
				continue;
			} else if (c === ";" && depth === 0) break;
			i++;
		}
		const stmt = s.slice(start, i).trim();
		if (stmt === "") continue;
		if (!stmt.includes("(")) {
			// GemRB: a stray statement that is not a call logs a WARNING and
			// compiles to nothing (GetStrings tolerates "; SetGlobal(...)" by
			// restarting at the next call).
			mainLogger.log(
				LOG_LEVEL.WARNING,
				"GameScript",
				"ignoring non-call statement: {}",
				JSON.stringify(stmt),
			);
			continue;
		}
		out.push(stmt);
	}
	return out;
}

/**
 * Is a blob of trigger text a comment-only trigger? GemRB compiles those to
 * an always-true trigger (DLGImporter.cpp GetStateTrigger).
 */
export function isCommentOnlyTrigger(text) {
	const stripped = text.replace(/\/\/[^\n]*/g, "").trim();
	return stripped === "";
}

/** Parse the `s`/`i`/`o`/`p`/`a` parameter letters of a prototype string. */
function protoParams(proto) {
	const params = [];
	// Split on commas that sit outside the `name:` labels — prototypes never
	// nest, so a plain split is enough (ParseText.cpp walks str by hand).
	for (const part of (proto ?? "").split(",")) {
		const letter = part.trim()[0];
		if (letter) params.push({ letter, idsTable: parseProtoIdsTable(part) });
	}
	return params;
}

/** `i:Value*Scroll` → "scroll"; `i:Value*` or plain `i` → null. GemRB
 * ParseIntParam (ParseText.cpp:55–78) takes the IDS table name from *after*
 * the trailing `*` — the part before it is only a human-readable label. */
export function parseProtoIdsTable(part) {
	const s = part.trim().toLowerCase();
	const star = s.indexOf("*");
	if (star === -1) return null;
	const name = s.slice(star + 1).trim();
	if (!name || /^\d+$/.test(name)) return null;
	return name;
}

/**
 * Read one signed integer or IDS symbol from a parameter position
 * (GetIdsValue + ParseIntParam): bare numbers parse as-is; a symbol resolves
 * through the named IDS table (ParseIntParam honours the `i:tablename*`
 * prototype marker), falling back to 0 like GemRB's strtosigned on garbage.
 * Returns [value, nextIndex].
 */
function readIntParam(src, pos, end, idsTable, ctx) {
	let i = pos;
	while (i < end && (src[i] === " " || src[i] === "\t")) i++;
	const start = i;
	if (src[i] === "-" || src[i] === "+") i++;
	while (i < end && /[0-9]/.test(src[i])) i++;
	if (i > start && (src[i] === "," || src[i] === ")" || i === end)) {
		return [Number.parseInt(src.slice(start, i), 10), i];
	}
	// symbol — consume ids value characters (ParseText.cpp:30–50)
	let j = start;
	while (j < end && !SYMBOL_STOP.test(src[j])) j++;
	const symbol = src.slice(start, j).trim();
	// "anyone" prefix always means Nothing (GetIdsValue, ParseText.cpp:47–48).
	if (symbol.toLowerCase().startsWith("anyone")) return [0, j];
	const table = idsTable ? ctx.registry.idsTables?.get(idsTable) : null;
	if (!table) {
		// GemRB: missing IDS file logs an error and yields -1.
		mainLogger.log(
			LOG_LEVEL.WARNING,
			"GameScript",
			"missing ids table {} for symbol {} (using -1)",
			idsTable ?? "<none>",
			JSON.stringify(symbol),
		);
		return [-1, j];
	}
	const value = table.valueOf?.(symbol);
	if (value === undefined) {
		// Table exists but symbol is unknown → GemRB IdsMgr::GetValue default 0.
		mainLogger.log(
			LOG_LEVEL.WARNING,
			"GameScript",
			"can't resolve symbol {} in table {} (using 0)",
			JSON.stringify(symbol),
			idsTable ?? "<none>",
		);
		return [0, j];
	}
	return [value, j];
}

/** IsParamDelimiter (ParseText.cpp:168–174): `"` always, `#` contextually. */
function isParamDelimiter(src, i) {
	if (src[i] === '"') return true;
	if (src[i] !== "#") return false;
	return src[i - 1] === "(" || src[i - 1] === "," || src[i + 1] === ")";
}

/**
 * Read one string parameter, lower-cased (GemRB tolower()s every script
 * string). Handles the `"` quoted form and the iwd2 `#` form; a mod-prefix
 * `#` inside a quoted string stays part of the value.
 */
function readStringParam(src, pos, end) {
	let i = pos;
	while (i < end && (src[i] === " " || src[i] === "\t")) i++;
	if (src[i] === "#") {
		// unquoted/#-delimited parameter (rare BG2 mods, iwd2)
		const start = ++i;
		while (i < end && src[i] !== "#") i++;
		const value = src.slice(start, i).toLowerCase();
		return [value, Math.min(i + 1, end)];
	}
	if (src[i] !== '"') {
		// unquoted bareword — GemRB would run into the delimiter check and
		// fail; we stop at the next parameter boundary.
		const start = i;
		while (i < end && src[i] !== "," && src[i] !== ")") i++;
		return [src.slice(start, i).trim().toLowerCase(), i];
	}
	const start = ++i;
	while (i < end && !isParamDelimiter(src, i)) i++;
	const value = src.slice(start, i).toLowerCase();
	if (src[i] === '"') i++; // skip closing quote
	return [value, i];
}

/**
 * Resolve an OBJECT.ids name the way GemRB's GetIdsValue(src, "object")
 * does. Prefers the disc table when the host supplied it; the static map
 * covers the classic values (values verified against the demo KEY dump:
 * game.js resolveObject switch). Unknown → 0 (Nothing), matching GemRB.
 */
function objectIdsValue(name, ctx) {
	const table = ctx.registry.objectIds;
	const hit = table?.valueOf?.(name);
	if (hit !== undefined) return hit;
	switch (name.toLowerCase()) {
		case "myself":
			return 1;
		case "player1":
			return 21;
		default:
			mainLogger.log(
				LOG_LEVEL.WARNING,
				"GameScript",
				"unknown object filter {} (using Nothing)",
				JSON.stringify(name),
			);
			return 0;
	}
}

/**
 * ParseObject port (ParseText.cpp:105–148). Emits our runner object refs:
 *   Myself()          → { fields: [1] }
 *   "Imoen"           → { name: "imoen" }
 *   [1.4]             → { fields: [1, 4] }        (ParseIdsTarget)
 *   NearestEnemyOf(Player1) → { fields: [12, 21] } (GemRB filter chain = our
 *   classic selector layout: id first, subject token after — see game.js)
 * Returns [ref, nextIndex].
 */
function readObjectParam(src, pos, end, ctx) {
	let i = pos;
	while (i < end && (src[i] === " " || src[i] === "\t")) i++;
	if (i >= end || src[i] === ")" || src[i] === ",") {
		// Missing parameter: GemRB warns and substitutes Myself
		// (e.g. StartDialogueNoSet() — ParseText.cpp:112–118).
		mainLogger.log(LOG_LEVEL.WARNING, "GameScript", "ParseObject expected an object");
		return [{ fields: [1] }, i];
	}
	if (src[i] === '"') {
		const start = ++i;
		while (i < end && src[i] !== '"') i++;
		const name = src.slice(start, i).toLowerCase();
		return [{ name }, Math.min(i + 1, end)];
	}
	if (src[i] === "[") {
		// ParseIdsTarget: dotted chain of IDS values
		const fields = [];
		i++;
		while (i < end && src[i] !== "]") {
			const [value, next] = readIntParam(src, i, end, null, ctx);
			fields.push(value);
			i = next;
			while (i < end && (src[i] === " " || src[i] === "\t")) i++;
			if (src[i] === ".") i++;
		}
		return [{ fields }, Math.min(i + 1, end)];
	}
	// Nested object filters: name[(name[(...)[ids]])]
	const fields = [];
	let nesting = 0;
	for (let guard = 0; guard < 10; guard++) {
		const start = i;
		while (i < end && !SYMBOL_STOP.test(src[i])) i++;
		const name = src.slice(start, i).trim();
		if (name === "") {
			fields.push(0);
			break;
		}
		fields.unshift(objectIdsValue(name, ctx)); // innermost first
		while (i < end && (src[i] === " " || src[i] === "\t")) i++;
		if (src[i] !== "(") break;
		i++; // skip (
		if (src[i] === ")") {
			i++;
			break;
		}
		nesting++;
	}
	if (src[i] === "[") {
		i++;
		while (i < end && src[i] !== "]") {
			const [value, next] = readIntParam(src, i, end, null, ctx);
			fields.push(value);
			i = next;
			while (i < end && (src[i] === " " || src[i] === "\t")) i++;
			if (src[i] === ".") i++;
		}
		i = Math.min(i + 1, end); // skip ]
	}
	i += nesting; // skip trailing ) per nesting level
	return [{ fields }, i];
}

/** Locate the index of the `(` that starts this call's parameters. */
function callOpen(text, from = 0) {
	const q = text.indexOf("(", from);
	return q;
}

/** Match a statement's closing paren, quote- and comment-aware. */
function statementEnd(src, open, end) {
	let depth = 0;
	let inQuote = false;
	for (let i = open; i < end; i++) {
		const c = src[i];
		if (inQuote) {
			if (c === '"') inQuote = false;
		} else if (c === '"') inQuote = true;
		else if (c === "(") depth++;
		else if (c === ")" && --depth === 0) return i;
	}
	return end;
}

/**
 * Compile one statement against a prototype table. Shared core of
 * compileTextTrigger/compileTextAction (GenerateTriggerCore/GenerateActionCore).
 * @param {string} stmt lower-cased statement, e.g. `global("q","global",0)`
 * @param {"trigger"|"action"} kind
 * @param {{ registry: object, idsTables?: Map }} ctx
 * @returns {object|null} record, or null when the name/parameters are invalid
 */
function compileCall(stmt, kind, ctx) {
	const registry = ctx.registry;
	const open = callOpen(stmt);
	if (open === -1) return null;
	let name = stmt.slice(0, open).trim();
	let negate = false;
	if (kind === "trigger" && name.startsWith("!")) {
		name = name.slice(1).trim();
		negate = true; // ParseText.cpp: `negate = TF_NEGATE`
	}
	const protoMap = kind === "trigger" ? registry.triggerPrototypes : registry.actionPrototypes;
	const entry = protoMap.get(name);
	let id;
	let proto;
	if (entry) {
		id = kind === "trigger" ? entry.value & 0x3fff : entry.value;
		proto = entry.proto;
	} else {
		// No prototype: the sim registered a plain named handler
		// (dialog-only opcodes like EndDialogue that ACTION.ids lacks).
		const fnMap = kind === "trigger" ? registry.triggersByName : registry.actionsByName;
		if (!fnMap.has(name)) {
			mainLogger.log(
				LOG_LEVEL.WARNING,
				"GameScript",
				"invalid scripting {}: {}",
				kind,
				JSON.stringify(stmt),
			);
			return null;
		}
		id = -1; // resolved by name at dispatch time
		proto = "";
	}

	const end = statementEnd(stmt, open, stmt.length);
	const record =
		kind === "trigger" ? { id, name, flags: negate ? 1 : 0 } : { id, name, flags: 0, objects: [] };
	const params = protoParams(proto);
	let pos = open + 1;
	let intCount = 0;
	let stringCount = 0;

	for (const param of params) {
		while (pos < end && (stmt[pos] === " " || stmt[pos] === "\t" || stmt[pos] === ",")) pos++;
		if (pos >= end) break; // missing parameters — GemRB tolerates them
		switch (param.letter) {
			case "i": {
				const [value, next] = readIntParam(stmt, pos, end, param.idsTable, ctx);
				if (intCount === 0) record.int0 = value;
				else if (intCount === 1) record.int1 = value;
				else record.int2 = value;
				intCount++;
				pos = next;
				break;
			}
			case "s": {
				// GemRB merges S,S pairs into one 40-byte variable slot
				// (AF_MERGESTRINGS); our records carry two string slots, so
				// name/context stay separate and the handlers consume them
				// unmerged — same values, no re-split step needed.
				const [value, next] = readStringParam(stmt, pos, end);
				if (stringCount === 0) record.str0 = value;
				else if (stringCount === 1) record.str1 = value;
				else record.str2 = value;
				stringCount++;
				pos = next;
				break;
			}
			case "o": {
				const [ref, next] = readObjectParam(stmt, pos, end, ctx);
				if (kind === "trigger")
					record.object = ref; // single-object triggers
				else record.objects.push(ref);
				pos = next;
				break;
			}
			case "p": {
				// Point [x.y] — stored flat; no dialog opcode uses it yet.
				let i = pos;
				while (i < end && stmt[i] !== "[") i++;
				i++;
				const [x, nextX] = readIntParam(stmt, i, end, null, ctx);
				i = nextX;
				while (i < end && stmt[i] !== ".") i++;
				const [y, nextY] = readIntParam(stmt, i + 1, end, null, ctx);
				record.point = { x, y };
				pos = nextY;
				while (pos < end && stmt[pos] !== "]") pos++;
				pos = Math.min(pos + 1, end);
				break;
			}
			case "a": {
				// Nested action — ActionOverride(o:object,a:action). GemRB
				// folds the inner action and stores the override target in
				// the reserved objects[0]; we keep the inner record and mark
				// the override on it explicitly (documented layout
				// difference; dispatch honours it in scriptable.js).
				const innerEnd = statementEnd(stmt, pos, end);
				const inner = compileCall(stmt.slice(pos, innerEnd + 1), "action", ctx);
				if (!inner) return null;
				if (record.objects.length > 0) inner.ownerOverride = record.objects[0];
				Object.assign(record, inner);
				return record;
			}
			default:
				mainLogger.log(
					LOG_LEVEL.WARNING,
					"GameScript",
					"invalid prototype type {} in {}",
					param.letter,
					JSON.stringify(stmt),
				);
				return null;
		}
	}
	return record;
}

/**
 * Compile one trigger statement (GenerateTrigger).
 * @param {string} text e.g. `!Global("q","GLOBAL",1)`
 */
export function compileTextTrigger(text, registry, ctx = {}) {
	return compileCall(String(text).trim().toLowerCase(), "trigger", { registry, ...ctx });
}

/**
 * Compile one action statement (GenerateAction).
 * @param {string} text e.g. `SetGlobal("q","GLOBAL",1)`
 */
export function compileTextAction(text, registry, ctx = {}) {
	return compileCall(String(text).trim().toLowerCase(), "action", { registry, ...ctx });
}

/**
 * Compile a whole script-text blob: trigger table blobs → trigger records,
 * action table blobs → action records. `null`/empty text means "no
 * condition"; comment-only or all-uncompilable blobs yield an empty trigger
 * list, which evaluates TRUE (GameScript.cpp:2026) — GemRB's comment-only
 * shortcut ("a // comment counts as true()") falls out of this naturally.
 * @param {string|null|undefined} text
 * @param {object} registry buildScriptRegistry result
 */
export function compileTextCondition(text, registry, ctx = {}) {
	if (text === null || text === undefined || text === "") return null;
	const statements = splitStatements(text);
	const triggers = [];
	for (const stmt of statements) {
		const t = compileTextTrigger(stmt, registry, ctx);
		if (!t) {
			// GemRB GetCondition drops only the bad line and keeps the rest
			// (DLGImporter.cpp:130–143); an all-bad blob becomes an empty
			// condition, which evaluates TRUE (GameScript.cpp:2026).
			mainLogger.log(LOG_LEVEL.WARNING, "DLGImporter", "Can't compile trigger: {}", stmt);
			continue;
		}
		triggers.push(t);
	}
	return { triggers };
}

/** @returns {Array<object>|null} compiled action records; null only when there is no text */
export function compileTextActions(text, registry, ctx = {}) {
	if (text === null || text === undefined || text === "") return null;
	const statements = splitStatements(text);
	const out = [];
	for (const stmt of statements) {
		const a = compileTextAction(stmt, registry, ctx);
		if (!a) {
			// Same per-statement tolerance as GemRB GetAction
			// (DLGImporter.cpp:195–216).
			mainLogger.log(LOG_LEVEL.WARNING, "DLGImporter", "Can't compile action: {}", stmt);
			continue;
		}
		out.push(a);
	}
	return out;
}
