// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/ParseBCS.cpp
// Purpose: ParseBCS implementation for game script evaluation and dispatch.
// Readiness: 100% (verified)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB core/GameScript/ParseBCS.cpp, with the stream portion of CacheScript
// (GameScript.cpp:1841–1855). Callers supply the stream and handle caching.

import { strtounsigned } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { makeAction, makeObject, makeTrigger, objectIsNull } from "./GameScript.js";
import {
	ACF_MISSING_OBJECT,
	ACF_PRECOMPILED,
	AF_HAS_OBJECT,
	AF_SCRIPTLEVEL,
	MAX_ACTIONS,
	MAX_NESTING,
	MAX_OBJECT_FIELDS,
	MAX_TRIGGERS,
	STRING_PARAM_SIZE,
	TF_HAS_OBJECT,
	TF_MISSING_OBJECT,
	TF_NEXT_OBJECT,
	TF_PRECOMPILED,
} from "./ScriptFlags.js";

const decimal = /^[ \t\n\r\f\v]*([+-]?\d+)/;
const whitespace = /^[ \t\n\r\f\v]*/;

/** C string view over a DataStream line. */
function cString(line) {
	const end = line.indexOf("\0");
	return end < 0 ? line : line.slice(0, end);
}

/** ParseInt (ParseBCS.cpp:16–35). Even an empty token consumes a delimiter. */
function parseIntField(cursor, log) {
	const token = /^[0-9-]{0,32}/.exec(cursor.rest)[0];
	if (/^[0-9-]/.test(cursor.rest[token.length] ?? "")) {
		log("error", "Truncating too big integer!");
	}
	cursor.rest = cursor.rest.slice(token.length + 1);
	return Number.parseInt(token, 10) | 0;
}

/** ParseString (ParseBCS.cpp:37–46). Consume through the first closing quote. */
function parseString(cursor) {
	const close = cursor.rest.indexOf('"');
	const value = close < 0 ? cursor.rest : cursor.rest.slice(0, close);
	cursor.rest = close < 0 ? "" : cursor.rest.slice(close + 1);
	// Cap writes to the fixed string buffer for overlong malformed fields.
	return value.slice(0, STRING_PARAM_SIZE);
}

/**
 * The scanf formats at ParseBCS.cpp:115–123,249–252 use decimal conversions
 * and literal punctuation. A failed conversion leaves the remaining fields
 * at their defaults. In particular, an empty first %[^"] stops the scan.
 */
class ParameterScanner {
	constructor(line) {
		this.rest = cString(line);
		this.failed = false;
	}

	int() {
		if (this.failed) return 0;
		const match = decimal.exec(this.rest);
		if (!match) {
			this.failed = true;
			return 0;
		}
		this.rest = this.rest.slice(match[0].length);
		return Number(match[1]) | 0;
	}

	literal(token) {
		if (this.failed) return false;
		if (!this.rest.startsWith(token)) {
			this.failed = true;
			return false;
		}
		this.rest = this.rest.slice(token.length);
		return true;
	}

	space() {
		this.rest = this.rest.slice(whitespace.exec(this.rest)[0].length);
	}

	quoted() {
		if (!this.literal('"')) return "";
		const match = /^[^"]+/.exec(this.rest);
		if (!match) {
			this.failed = true;
			return "";
		}
		const raw = match[0];
		this.rest = this.rest.slice(raw.length);
		this.literal('"');
		// Stream characters are bytes. Fold ASCII without expanding multibyte
		// characters or treating the input as UTF-8.
		return raw.slice(0, STRING_PARAM_SIZE).replace(/[A-Z]/g, (letter) => letter.toLowerCase());
	}
}

/**
 * Reads compiled B(C)S records for the structural engine. The object layout is
 * set by script.2da (GameScript.cpp:1670–1695), while opcode flags come from
 * GameScript's dispatch tables.
 */
export class ParseBCS {
	constructor({
		objectIDSCount = 7,
		extraParametersCount = 0,
		maxObjectNesting = MAX_NESTING,
		hasAdditionalRect = false,
		hasTriggerPoint = false,
		actionFlags = [],
		triggerFlags = [],
		log = () => {},
	} = {}) {
		if (
			!Number.isInteger(objectIDSCount) ||
			objectIDSCount < 0 ||
			objectIDSCount > MAX_OBJECT_FIELDS
		) {
			throw new RangeError("Object IDS count must be between 0 and 10");
		}
		if (
			!Number.isInteger(maxObjectNesting) ||
			maxObjectNesting < 0 ||
			maxObjectNesting > MAX_NESTING
		) {
			throw new RangeError("Object nesting count must be between 0 and 5");
		}
		if (
			!Number.isInteger(extraParametersCount) ||
			extraParametersCount < 0 ||
			extraParametersCount > objectIDSCount
		) {
			throw new RangeError("Extra object parameter count must fit in the IDS fields");
		}
		this.objectFieldsCount = objectIDSCount - extraParametersCount;
		this.extraParametersCount = extraParametersCount;
		this.maxObjectNesting = maxObjectNesting;
		this.hasAdditionalRect = hasAdditionalRect;
		this.hasTriggerPoint = hasTriggerPoint;
		this.actionFlags = actionFlags;
		this.triggerFlags = triggerFlags;
		this.log = log;
	}

	/** DecodeObject (ParseBCS.cpp:48–101). */
	decodeObject(line) {
		const cursor = { rest: cString(line) };
		const object = makeObject();
		const { objectFields, objectFilters } = object;
		for (let i = 0; i < this.objectFieldsCount; i++) {
			objectFields[i] = parseIntField(cursor, this.log);
		}
		for (let i = 0; i < this.maxObjectNesting; i++) {
			objectFilters[i] = parseIntField(cursor, this.log);
		}

		let objectRect = new Region();
		if (this.hasAdditionalRect && cursor.rest[0] === "[") {
			cursor.rest = cursor.rest.slice(1);
			const x = parseIntField(cursor, this.log);
			const y = parseIntField(cursor, this.log);
			const right = parseIntField(cursor, this.log);
			const bottom = parseIntField(cursor, this.log);
			objectRect = new Region(x, y, (right - x) | 0, (bottom - y) | 0);
			if (cursor.rest[0] === " ") cursor.rest = cursor.rest.slice(1);
		}

		if (cursor.rest[0] === '"') cursor.rest = cursor.rest.slice(1);
		let objectName = parseString(cursor);
		if (objectName === "0.0.0.0 ") {
			objectName = "";
			this.log("debug", "overriding: ++");
		}
		if (cursor.rest[0] === '"') cursor.rest = cursor.rest.slice(1);
		if (this.extraParametersCount && cursor.rest) cursor.rest = cursor.rest.slice(1);

		for (let i = 0; i < this.extraParametersCount; i++) {
			objectFields[i + this.objectFieldsCount] = parseIntField(cursor, this.log);
		}
		if (!cursor.rest.startsWith("OB")) {
			this.log("warning", `Got confused parsing object line: ${line}`);
		}

		// Object::isNull (GameScript.cpp:2375–2388) examines only the primary
		// IDS fields, first filter and name. The rectangle and trailing IDS
		// parameters cannot make an otherwise empty selector non-null.
		object.objectRect = objectRect;
		object.objectName = objectName;
		if (objectIsNull(object, this.objectFieldsCount)) return null;
		return object;
	}

	/** ReadTrigger (ParseBCS.cpp:103–141). */
	readTrigger(stream) {
		if (!stream.readLine()?.startsWith("TR")) return null;
		const scan = new ParameterScanner(stream.readLine() ?? "");
		const triggerID = scan.int() & 0x3fff;
		const int0Parameter = scan.int();
		const flags = scan.int();
		const int1Parameter = scan.int();
		const int2Parameter = scan.int();
		const pointParameter = new Point();
		if (this.hasTriggerPoint) {
			scan.space();
			scan.literal("[");
			pointParameter.x = scan.int();
			scan.literal(",");
			pointParameter.y = scan.int();
			scan.literal("]");
		}
		scan.space();
		const string0Parameter = scan.quoted();
		scan.space();
		const string1Parameter = scan.quoted();
		const objectParameter = this.decodeObject(stream.readLine() ?? "");
		stream.readLine(); // closing TR is consumed without validation
		if (triggerID >= MAX_TRIGGERS) return null;
		const missing = this.triggerFlags[triggerID] & TF_HAS_OBJECT && !objectParameter;
		return Object.assign(makeTrigger(), {
			triggerID,
			int0Parameter,
			flags: flags | TF_PRECOMPILED | (missing ? TF_MISSING_OBJECT : 0),
			int1Parameter,
			int2Parameter,
			pointParameter,
			string0Parameter,
			string1Parameter,
			objectParameter,
		});
	}

	/** ReadCondition (ParseBCS.cpp:143–165). */
	readCondition(stream) {
		if (!stream.readLine(10)?.startsWith("CO")) return null;
		const triggers = [];
		for (let trigger = this.readTrigger(stream); trigger; trigger = this.readTrigger(stream))
			triggers.push(trigger);
		return { triggers: this.redirectTriggers(triggers) };
	}

	/**
	 * Condition::AddTrigger (GameScript.cpp:2028–2045) over a whole list: NextTriggerObject is no trigger
	 * itself. It names the object that the trigger behind it is evaluated as, and the last of several wins.
	 * Compiled scripts and the texts of dialogues (DLGImporter.cpp:131–151) both pass here.
	 */
	redirectTriggers(records) {
		const triggers = [];
		let pending = null;
		for (const trigger of records) {
			if (!trigger) {
				pending = null; // DLGImporter.cpp:141–142: it belonged to the line that did not compile
				continue;
			}
			if (this.triggerFlags[trigger.triggerID] & TF_NEXT_OBJECT) {
				pending = trigger.objectParameter;
				continue;
			}
			if (pending) trigger.senderObject = pending;
			pending = null;
			triggers.push(trigger);
		}
		if (pending) this.log("warning", "Condition ends with NextTriggerObject, ignoring it."); // ParseBCS.cpp:161–163
		return triggers;
	}

	/** ReadResponseBlock (ParseBCS.cpp:167–196). */
	readResponseBlock(stream) {
		if (!stream.readLine(10)?.startsWith("CR")) return null;
		const condition = this.readCondition(stream);
		const responseSet = this.readResponseSet(stream);
		if (!responseSet) {
			// A truncated .BCS loses its "RS" header, so upstream's ReadResponseSet returns
			// nullptr (ParseBCS.cpp:198–213) and the port then dereferenced it inside
			// GameScript.update — an unlogged TypeError instead of a diagnosable import
			// (w9-GAMESCRIPT-4). Name the truncation and leave the block inert (rule 12).
			this.log(
				"error",
				`truncated script: response block at offset ${stream.getPos?.() ?? "?"} has no RS header — its actions are dropped`,
			);
			return { condition, responseSet: { responses: [] } };
		}
		return { condition, responseSet };
	}

	/** ReadResponseSet (ParseBCS.cpp:198–213). */
	readResponseSet(stream) {
		if (!stream.readLine(10)?.startsWith("RS")) return null;
		const responses = [];
		for (let response = this.readResponse(stream); response; response = this.readResponse(stream)) {
			responses.push(response);
		}
		return { responses };
	}

	/** ReadResponse (ParseBCS.cpp:217–278). */
	readResponse(stream) {
		if (!stream.readLine()?.startsWith("RE")) return null;
		const line = cString(stream.readLine(1024) ?? "");
		const { val: weight, end } = strtounsigned(line, 8, 10);
		const actions = [];
		if (!line.startsWith("AC", end)) return { weight, actions };

		// bound: readLine() returns null at EOF, and a truncated response ends the walk (see below).
		while (true) {
			const actionLine = stream.readLine(1024);
			// The native loop can keep reusing a stale line at EOF on a
			// truncated response. Stop at EOF and keep complete actions.
			if (actionLine === null) break;
			const { val: actionID } = strtounsigned(cString(actionLine), 16, 10);
			const objects = [];
			for (let i = 0; i < 3; i++) {
				objects.push(this.decodeObject(stream.readLine(1024) ?? ""));
				if (i !== 2) stream.readLine(1024);
			}
			const parameters = stream.readLine();
			if (parameters === null) break;
			const scan = new ParameterScanner(parameters);
			const int0Parameter = scan.int();
			const pointParameter = new Point(scan.int(), scan.int());
			const int1Parameter = scan.int();
			const int2Parameter = scan.int();
			const string0Parameter = scan.quoted();
			scan.space();
			const string1Parameter = scan.quoted();
			const id = actionID >= MAX_ACTIONS ? 0 : actionID;
			if (actionID >= MAX_ACTIONS) this.log("error", "Invalid script action ID!");
			const scriptLevel = actionID < MAX_ACTIONS && this.actionFlags[id] & AF_SCRIPTLEVEL;
			const missing = this.actionFlags[id] & AF_HAS_OBJECT && !objects[0] && !objects[1];
			actions.push(
				Object.assign(makeAction(), {
					actionID: id,
					objects,
					int0Parameter: scriptLevel ? -1 : int0Parameter,
					pointParameter,
					int1Parameter,
					int2Parameter,
					string0Parameter,
					string1Parameter,
					flags: ACF_PRECOMPILED | (missing ? ACF_MISSING_OBJECT : 0),
				}),
			);

			const next = stream.readLine();
			if (next === null || next.startsWith("RE")) break;
		}
		return { weight, actions };
	}

	/** Stream portion of GameScript::CacheScript (GameScript.cpp:1841–1855). */
	readScript(stream) {
		if (!stream.readLine(10)?.startsWith("SC")) {
			this.log("warning", "Not a Compiled Script file");
			return null;
		}
		const responseBlocks = [];
		for (
			let block = this.readResponseBlock(stream);
			block;
			block = this.readResponseBlock(stream)
		) {
			responseBlocks.push(block);
			stream.readLine(10); // closing CR
		}
		return { responseBlocks };
	}
}
