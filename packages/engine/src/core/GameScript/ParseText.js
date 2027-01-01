// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/ParseText.cpp
// Purpose: ParseText implementation for game script evaluation and dispatch.
// Readiness: 100% (verified)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB core/GameScript/ParseText.cpp. A single statement produces the same
// action and trigger records as ParseBCS.

import { strtosigned } from "@gemrb-js/formats/core/globals.js";
import { RESREF_SIZE } from "@gemrb-js/formats/core/ie_types.js";
import { makeAction, makeObject, makeTrigger } from "./GameScript.js";
import {
	ACF_MISSING_OBJECT,
	AF_DIRECT,
	AF_HAS_OBJECT,
	AF_MERGESTRINGS,
	MAX_ACTIONS,
	MAX_OBJECT_FIELDS,
	MAX_TRIGGERS,
	STRING_PARAM_SIZE,
	TF_HAS_OBJECT,
	TF_MERGESTRINGS,
	TF_MISSING_OBJECT,
	TF_NEGATE,
} from "./ScriptFlags.js";

const intKeys = ["int0Parameter", "int1Parameter", "int2Parameter"];

/** IsParamDelimiter (ParseText.cpp:150–175). A # within a name is ordinary text. */
function isParamDelimiter(text, pos) {
	return (
		text[pos] === '"' ||
		(text[pos] === "#" && (text[pos - 1] === "(" || text[pos - 1] === "," || text[pos + 1] === ")"))
	);
}

class OperandCursor {
	constructor(text, pos) {
		this.text = text;
		this.pos = pos;
	}

	peek() {
		return this.text[this.pos];
	}

	int(base = 0) {
		const { val, end } = strtosigned(this.text.slice(this.pos), 32, base);
		this.pos += end;
		return val;
	}
}

export class ParseText {
	constructor({
		loadSymbol,
		actionSymbols,
		triggerSymbols,
		overrideActions,
		actionFlags,
		triggerFlags,
		maxObjectNesting,
		dialogIDSTableNames,
		dialogIDSOrder,
		log = () => {},
	}) {
		this.loadSymbol = loadSymbol;
		this.actionSymbols = actionSymbols;
		this.triggerSymbols = triggerSymbols;
		this.overrideActions = overrideActions;
		this.actionFlags = actionFlags;
		this.triggerFlags = triggerFlags;
		this.maxObjectNesting = maxObjectNesting;
		this.dialogIDSTableNames = dialogIDSTableNames;
		this.dialogIDSOrder = dialogIDSOrder;
		this.log = log;
	}

	/** GetIdsValue (ParseText.cpp:30–55). The numeric parse has precedence. */
	#idsValue(cursor, tableName) {
		const start = cursor.pos;
		const numeric = cursor.int();
		if (cursor.pos !== start) return numeric;
		const table = this.loadSymbol(tableName.toLowerCase());
		if (!table) {
			this.log("error", `Missing IDS file ${tableName} for symbol ${cursor.text.slice(start)}!`);
			return -1;
		}
		const token = /^[^\][().,]{0,63}/.exec(cursor.text.slice(start))[0];
		cursor.pos += token.length;
		if (token.startsWith("anyone")) return 0;
		// IDSImporter::GetValue(StringView) does a full, case-insensitive lookup.
		return table.symbolToValue.get(token.toUpperCase()) ?? -1;
	}

	/** ParseIdsTarget (ParseText.cpp:80–91). Upstream's helper does NOT skip the `[`
	 * itself: ParseObject's `case '['` consumes it first (:122–124), while the call
	 * after the nested filters (:141–143) enters with the cursor still on the bracket —
	 * so GetIdsValue reads the *empty* symbol there and stores that value (`-1` for every
	 * ids table) in the first object field. The port used to skip in the helper, which
	 * parsed a real value at that second site (w10 GS-5). */
	#idsTarget(cursor, object) {
		for (const [i, table] of this.dialogIDSTableNames.entries()) {
			const field = this.dialogIDSOrder[i];
			const value = this.#idsValue(cursor, table);
			if (field >= 0 && field < MAX_OBJECT_FIELDS) object.objectFields[field] = value;
			if (cursor.peek() !== ".") break;
			cursor.pos++;
		}
		cursor.pos++;
	}

	/** ParseObject (ParseText.cpp:97–146). Nested filters are stored inside first. */
	#object(cursor) {
		const object = makeObject();
		switch (cursor.peek()) {
			case ")":
				this.log("warning", "ParseObject expected an object when parsing dialog");
				object.objectFilters[0] = 1;
				return object;
			case '"': {
				const start = ++cursor.pos;
				const end = cursor.text.indexOf('"', start);
				// ParseText.cpp:107–116 — an unterminated quote still stores the partial
				// name (the loop runs to NUL) and returns a valid object
				if (end < 0) {
					object.objectName = cursor.text.slice(start).slice(0, STRING_PARAM_SIZE);
					cursor.pos = cursor.text.length;
					return object;
				}
				object.objectName = cursor.text.slice(start, end).slice(0, STRING_PARAM_SIZE);
				cursor.pos = end + 1;
				return object;
			}
			case "[":
				cursor.pos++; // ParseText.cpp:123 — skipping [
				this.#idsTarget(cursor, object);
				// Port deviation (rule 25; CONFUSE-1): a compiled script drops an object with nothing
				// in it (ParseBCS.cpp:97–99), so `[ANYONE]` gets the MISSING_OBJECT flag and matches
				// everyone. ParseText.cpp:97–146 keeps the empty object, which matches nobody: the
				// `Attack([ANYONE])` of a confused creature (Actor.cpp:4016–4019) never had a target.
				return object.objectFields.some(Boolean) ? object : null;
			default:
				break;
		}
		let nesting = 0;
		while (nesting < this.maxObjectNesting) {
			object.objectFilters.copyWithin(1, 0, this.maxObjectNesting - 1);
			object.objectFilters[0] = this.#idsValue(cursor, "object");
			if (cursor.peek() !== "(") break;
			cursor.pos++;
			if (cursor.peek() === ")") {
				cursor.pos++;
				break;
			}
			nesting++;
			// Port deviation (rule 25; NESTOBJ-1): upstream looks for another filter here
			// (ParseText.cpp:128–140) and finds none in `LastTalkedToBy("kieres")` or
			// `SecondNearest([PC])`. It loses the name or the kind of creature, and reads what follows
			// it from the wrong place. A compiled script keeps both beside the filters.
			if (cursor.peek() === '"') {
				const end = cursor.text.indexOf('"', cursor.pos + 1);
				const stop = end < 0 ? cursor.text.length : end;
				object.objectName = cursor.text.slice(cursor.pos + 1, stop).slice(0, STRING_PARAM_SIZE);
				cursor.pos = end < 0 ? stop : stop + 1;
				break;
			}
			if (cursor.peek() === "[") break;
		}
		if (cursor.peek() === "[") {
			cursor.pos++;
			this.#idsTarget(cursor, object);
		}
		cursor.pos += nesting;
		return object;
	}

	/** GenerateActionCore string reader (251–327) and GenerateTriggerCore (384–454). */
	#string(cursor, action, merge) {
		const start = ++cursor.pos;
		while (
			cursor.peek() !== undefined &&
			!isParamDelimiter(cursor.text, cursor.pos) &&
			(!action || cursor.peek() !== ",")
		) {
			cursor.pos++;
		}
		if (cursor.peek() === undefined) return null;
		// ParseText.cpp:285–293 — the merged ("s:context,s:name") form fills a 40-byte
		// StringParam: 6 '*' bytes from the context, then up to 40 name bytes, so upstream
		// writes 46 bytes into 40 and corrupts the first 6 bytes of string1Parameter.
		// 34 is the largest name that fits the buffer; reproducing the overflow is UB, so
		// the port truncates there (wave-13 S6-07 — do not "fix" this back to 40).
		const value = cursor.text.slice(start, cursor.pos).slice(0, merge ? 34 : 40);
		if (action && (cursor.peek() === '"' || cursor.peek() === "#")) cursor.pos++;
		if (!merge) {
			if (!action) cursor.pos++;
			return value;
		}
		// The trigger path checks its closing quote before consuming the comma.
		if (
			(!action && cursor.text[cursor.pos++] !== '"') ||
			cursor.text[cursor.pos++] !== "," ||
			cursor.text[cursor.pos++] !== '"'
		) {
			return `******${value}`;
		}
		const contextStart = cursor.pos;
		while (
			cursor.peek() !== undefined &&
			cursor.peek() !== '"' &&
			(action ||
				cursor.peek() !== "#" ||
				(cursor.text[cursor.pos - 1] !== "(" && cursor.text[cursor.pos - 1] !== ","))
		) {
			cursor.pos++;
		}
		if (cursor.peek() === undefined) return null;
		const context = cursor.text.slice(contextStart, cursor.pos++).slice(0, 6);
		return `${context.padEnd(6, "*")}${value}`;
	}

	/** ActionOverride's inner action (ParseText.cpp:225–238). */
	#innerAction(cursor) {
		const start = cursor.pos;
		let nesting = 0;
		while (cursor.peek() !== undefined) {
			const token = cursor.peek();
			if (!nesting && (token === ")" || token === ",")) {
				if (cursor.pos - start > 256) return null;
				return this.#generate(cursor.text.slice(start, cursor.pos), true);
			}
			if (token === "(") nesting++;
			if (token === ")") nesting--;
			cursor.pos++;
		}
		return null;
	}

	/** GenerateActionCore / GenerateTriggerCore (ParseText.cpp:176–459). */
	#parameters(cursor, prototype, id, action, negate) {
		const metadata = action ? this.actionFlags[id] : this.triggerFlags[id];
		const mergeFlag = action ? AF_MERGESTRINGS : TF_MERGESTRINGS;
		let merge = Boolean(metadata & mergeFlag);
		let record = action ? makeAction() : makeTrigger();
		if (action) record.actionID = id;
		else {
			record.triggerID = id;
			record.flags = negate;
		}
		let objectIndex = id === 1 ? 0 : 1;
		if (action && metadata & AF_DIRECT) {
			const target = makeObject();
			target.objectFields[0] = -1;
			record.objects[objectIndex++] = target;
		}
		const prototypeEnd = prototype.indexOf(")");
		const args = prototype.slice(0, prototypeEnd < 0 ? undefined : prototypeEnd).split(",");
		let ints = 0;
		let strings = 0;
		if (args[0] !== "")
			for (let i = 0; i < args.length; i++) {
				const arg = args[i];
				// ParseText.cpp:195 (actions) / :347 (triggers) — upstream warns when the
				// char after the type letter isn't ':' (fires for point args like "p(..." too).
				if (arg !== "" && arg[1] !== ":") {
					this.log("warning", `parser was sidetracked: ${arg}`);
				}
				switch (arg[0]) {
					case "i": {
						const star = arg.indexOf("*");
						const table = star < 0 ? "" : arg.slice(star + 1, star + 1 + RESREF_SIZE);
						record[intKeys[Math.min(ints++, 2)]] = table
							? this.#idsValue(cursor, table)
							: cursor.int();
						break;
					}
					case "p":
						cursor.pos++;
						record.pointParameter.x = cursor.int(10);
						cursor.pos++;
						record.pointParameter.y = cursor.int(10);
						cursor.pos++;
						break;
					case "o": {
						const object = this.#object(cursor); // null for [ANYONE]
						if (action) {
							if (objectIndex === 3) {
								// ParseText.cpp:241–243
								this.log("error", "Invalid object count!");
								return null;
							}
							record.objects[objectIndex++] = object;
						} else {
							record.objectParameter = object;
						}
						break;
					}
					case "s": {
						if (action && i === args.length - 1) merge = false;
						if (merge && args[++i]?.[0] !== "s") {
							// ParseText.cpp:294–296
							this.log("error", `Invalid mergestrings: ${args[i] ?? ""}`);
							return null;
						}
						const value = this.#string(cursor, action, merge);
						if (value === null) return null;
						record[strings++ === 0 ? "string0Parameter" : "string1Parameter"] = value;
						break;
					}
					case "a": {
						if (!action) return null;
						const inner = this.#innerAction(cursor);
						if (!inner) return null;
						inner.objects[0] = record.objects[0];
						record = inner;
						break;
					}
					default:
						// ParseText.cpp:198–201 (action, WARNING) / :350–352 (trigger, ERROR)
						this.log(action ? "warning" : "error", `Invalid type: ${arg[0] ?? ""}`);
						return null;
				}
				if (cursor.peek() === "," || cursor.peek() === ")") cursor.pos++;
			}
		if (action) {
			if (
				this.actionFlags[record.actionID] & AF_HAS_OBJECT &&
				!record.objects[0] &&
				!record.objects[1]
			) {
				record.flags |= ACF_MISSING_OBJECT;
			}
		} else if (metadata & TF_HAS_OBJECT && !record.objectParameter) {
			record.flags |= TF_MISSING_OBJECT;
		}
		return record;
	}

	/** GenerateTrigger / GenerateAction (ParseText.cpp:461–539). */
	#generate(text, action) {
		const kind = action ? "action" : "trigger";
		const source = text.toLowerCase().split("\0", 1)[0];
		const negate = !action && source[0] === "!" ? TF_NEGATE : 0;
		const start = negate ? 1 : 0;
		const open = source.indexOf("(", start);
		const key = source.slice(start, open + 1);
		let table = action ? this.overrideActions : this.triggerSymbols;
		let index = open < 0 ? -1 : (table?.findString(key) ?? -1);
		if (open >= 0 && action && index < 0) {
			table = this.actionSymbols;
			index = table.findString(key);
		}
		if (index < 0) {
			this.log("error", `Invalid scripting ${kind}: '${source}'`);
			return null;
		}
		const id = table.valueAt(index) & (action ? 0xffff : 0x3fff);
		const prototype = table.symbolAt(index).toLowerCase().slice(key.length);
		const record =
			id < (action ? MAX_ACTIONS : MAX_TRIGGERS)
				? this.#parameters(new OperandCursor(source, open + 1), prototype, id, action, negate)
				: null;
		if (!record) this.log("error", `Malformed scripting ${kind}: '${source}'`);
		return record;
	}

	generateAction(text) {
		return this.#generate(text, true);
	}

	/** Port addition: GameControl.cpp:287–293 probes an optional action once. Check the
	 * same override-first IDS lookup as GenerateAction (ParseText.cpp:514–525), without
	 * reporting an expected table miss as a scripting error. */
	hasAction(text) {
		const source = text.toLowerCase().split("\0", 1)[0];
		const open = source.indexOf("(");
		if (open < 0) return false;
		const key = source.slice(0, open + 1);
		return (
			(this.overrideActions?.findString(key) ?? -1) >= 0 ||
			(this.actionSymbols?.findString(key) ?? -1) >= 0
		);
	}

	generateTrigger(text) {
		return this.#generate(text, false);
	}

	/** GenerateActionDirect (ParseText.cpp:541–551). */
	generateActionDirect(text, target) {
		const action = this.generateAction(text);
		if (!action) return null;
		const object = action.objects[1];
		if (object?.objectFields[0] === -1) object.objectFields[1] = target.getGlobalID() | 0;
		action.pointParameter.invalidate();
		return action;
	}
}
