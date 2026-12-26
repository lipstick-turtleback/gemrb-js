// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript.cpp (CacheScript) + core/GameScript/ParseBCS.cpp
// Purpose: Compiled BCS decode (parseBcs + script object/action/response records).
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// TEST-ONLY differential reference (sim-era parseBcs). The engine's single BCS parser
// is the faithful ParseBCS.js; this retired decoder is kept solely to cross-check
// ParseBCS on the real demo corpus (parse-bcs.test). Not part of the engine surface.
// Original note: the compiled-BCS decoder moved from @grb/core
// formats/bcs.js into the engine GameScript module (GemRB has no BCS plugin; BCS
// loading lives in GameScript::CacheScript + ParseBCS.cpp). This is the boot
// prefetch dependency-scanning parser; the structural streaming reader is
// core/GameScript/ParseBCS.js. BinaryFormatError imported from core transitionally.

import { BinaryFormatError } from "@gemrb-js/formats/core/errors.js";

// Compiled IE script (.bcs, GemRB type 0x03ef) — the engine never parses
// .bs text; everything the shipped game runs is this compiled form.
// Behavioral port of GemRB GameScript::CacheScript + ParseBCS.cpp: the file
// is a tag stack where every construct (SC file, CR block, CO condition,
// TR trigger, RS set, RE response, AC action) opens with its 2-letter tag on
// its own line and closes with the same tag. Shipped strings are uppercase;
// GemRB lowercases them on decode (StringToLower), and so do we.
// SPDX-License-Identifier: GPL-2.0-or-later

const TAG_SC = "SC";
const TAG_CR = "CR";
const TAG_CO = "CO";
const TAG_TR = "TR";
const TAG_RS = "RS";
const TAG_RE = "RE";
const TAG_AC = "AC";
const TAG_OB = "OB";

/** GemRB StringToLower on decode — shipped strings are uppercase. */
const lower = (s) => s.toLowerCase();

/** BG2's first NextTriggerObject definition (shared/gemtrig.ids:3,
 * GameScript.cpp:1592–1606). Decode the lower 14 bits of 0x40e0. */
export const NEXT_TRIGGER_OBJECT_ID = 224;
/** Trigger ids carry an OR-block flag in the top 2 bits (ParseBCS.cpp:127). */
const TRIGGER_ID_MASK = 0x3fff;

/**
 * A compiled script selector: 13 ints (Ea/General/Race/Class/Specific/
 * Gender/Alignment/Subrace + 5 filters), a resource/script name, an
 * optional rectangle (PST), and extra trailing ints (IWD2 AVClass/ClassMsk).
 * A selector whose ints are all zero and name empty is the null object.
 */
export class ScriptObject {
	constructor({ fields, name, rect = null, extra = [] }) {
		this.fields = fields; // int[13], GemRB ObjectFieldsCount
		this.name = name;
		this.rect = rect; // [x1,y1,x2,y2] or null
		this.extra = extra;
	}

	/** @returns {boolean} true for the "no object" placeholder. */
	isNull() {
		return (
			this.name === "" && this.fields.every((f) => f === 0) && this.extra.every((f) => f === 0)
		);
	}
}

/** One trigger: id + parameters + selector. `rawId` keeps the OR-flag bits. */
export class Trigger {
	constructor({
		rawId,
		int0 = 0,
		flags = 0,
		int1 = 0,
		int2 = 0,
		str0 = "",
		str1 = "",
		object = null,
	}) {
		this.rawId = rawId;
		this.id = rawId & TRIGGER_ID_MASK;
		// 0x4000 on a compiled trigger id marks TF_CONDITION — "this is a
		// condition, not a plain trigger" (GameScript.h:253, ParseBCS.cpp:127
		// masks it away). OR(N) is not encoded here: it is a real opcode
		// (demo ids: OR(I:ORCOUNT*) = 16521) whose int0 counts the operands
		// (Triggers.cpp GameScript::Or returns int0).
		this.isCondition = (rawId & 0x4000) !== 0;
		this.int0 = int0;
		this.flags = flags;
		this.int1 = int1;
		this.int2 = int2;
		this.str0 = str0;
		this.str1 = str1;
		this.object = object; // ScriptObject | null
	}
}

/** One condition per response block (GemRB ResponseBlock::condition). */
export class Condition {
	constructor(triggers = []) {
		this.triggers = triggers;
	}
}

/** One action inside a response. */
export class Action {
	constructor({
		id,
		int0 = 0,
		x = 0,
		y = 0,
		int1 = 0,
		int2 = 0,
		str0 = "",
		str1 = "",
		objects = [null, null, null],
	}) {
		this.id = id;
		this.int0 = int0;
		this.x = x;
		this.y = y;
		this.int1 = int1;
		this.int2 = int2;
		this.str0 = str0;
		this.str1 = str1;
		this.objects = objects; // [ScriptObject|null, … ×3]
	}
}

/** IF <conditions> THEN <actions> — one entry in a response block. */
export class Response {
	constructor(weight = 0, actions = []) {
		this.weight = weight;
		this.actions = actions;
	}
}

/** One IF block of a compiled script. */
export class ResponseBlock {
	constructor(conditions = [], responses = []) {
		this.conditions = conditions; // Condition[], OR()ed together
		this.responses = responses; // Response[], weighted-random pick
	}
}

/** Cursor over the tag lines, tolerant of the CR LF that ships in files. */
class LineCursor {
	constructor(text, name) {
		this.lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
		this.pos = 0;
		this.name = name;
	}

	peek() {
		return this.pos < this.lines.length ? this.lines[this.pos] : null;
	}

	/** Two-letter tag match (tags may be glued to data, e.g. "100AC"). */
	peekTag(tag) {
		const line = this.peek();
		return line?.startsWith(tag) ?? false;
	}

	next() {
		const line = this.peek();
		if (line === null) {
			throw new BinaryFormatError(`${this.name}: unexpected end of compiled script`, {
				file: this.name,
				offset: this.pos,
			});
		}
		this.pos++;
		return line;
	}

	consume(tag) {
		const line = this.next();
		if (!line.startsWith(tag)) {
			throw new BinaryFormatError(
				`${this.name}: expected ${tag} at line ${this.pos}, got ${JSON.stringify(line)}`,
				{ file: this.name, offset: this.pos },
			);
		}
		return line;
	}
}

/** Tokenize `13 ints "name" OB`-style lines; quoted parts come through raw. */
function parseTokens(line) {
	const tokens = [];
	const re = /"([^"]*)"|([^\s"]+)/g;
	for (;;) {
		const m = re.exec(line);
		if (m === null) break;
		tokens.push(m[1] !== undefined ? { str: m[1] } : { word: m[2] });
	}
	return tokens;
}

/** sscanf-forgiving int: the compiled lines glue fields together ("0\"\""). */
function parseLeadingInt(word) {
	const m = /^-?\d+/.exec(word);
	return m ? Number.parseInt(m[0], 10) : 0;
}

function parseQuotedAfter(tokens, i) {
	return tokens[i]?.str ?? "";
}

/**
 * DecodeObject equivalent: the selector line.
 * IWD tolerates the missing rectangle, PST has `[x1,y1,x2,y2]`, IWD2 adds
 * AVClass/ClassMsk after the quoted name (GameScript.cpp:1698).
 */
function decodeObject(cursor) {
	const tokens = parseTokens(cursor.next());
	const fields = [];
	let i = 0;
	while (fields.length < 13 && i < tokens.length && tokens[i].word !== undefined) {
		fields.push(parseLeadingInt(tokens[i++].word));
	}
	while (fields.length < 13) fields.push(0);
	let rect = null;
	if (i < tokens.length && tokens[i].word?.startsWith("[")) {
		const rectWords = tokens.slice(i, i + 4).map((t) => parseLeadingInt(t.word ?? ""));
		rect = rectWords;
		i += 4;
	}
	const objName = tokens[i]?.str ?? "";
	i += tokens[i]?.str !== undefined ? 1 : 0;
	if (
		i < tokens.length &&
		tokens[i].word &&
		tokens[i].word !== TAG_OB &&
		!tokens[i].word.endsWith(TAG_OB)
	) {
		i++; // the " " GemRB skips before extra parameters
	}
	const extra = [];
	while (i < tokens.length && tokens[i].word !== undefined) {
		if (tokens[i].word.startsWith(TAG_OB)) break;
		extra.push(parseLeadingInt(tokens[i++].word));
	}
	const o = new ScriptObject({ fields, name: objName, rect, extra });
	return o.isNull() ? null : o;
}

function readTrigger(cursor, _name) {
	cursor.consume(TAG_TR); // opener
	const tokens = parseTokens(cursor.next());
	let i = 0;
	const ints = [];
	while (ints.length < 5 && i < tokens.length && tokens[i].word !== undefined) {
		ints.push(parseLeadingInt(tokens[i++].word));
	}
	const str0 = parseQuotedAfter(tokens, i);
	if (tokens[i]?.str !== undefined) i++;
	const str1 = parseQuotedAfter(tokens, i);
	const object = decodeObject(cursor);
	// The nextTriggerObject dance (ParseBCS.cpp:158) is applied by the
	// caller, which sees the whole condition.
	const trigger = new Trigger({
		rawId: ints[0] ?? 0,
		int0: ints[1] ?? 0,
		flags: ints[2] ?? 0,
		int1: ints[3] ?? 0,
		int2: ints[4] ?? 0,
		str0: lower(str0),
		str1: lower(str1),
		object,
	});
	cursor.consume(TAG_TR); // closer
	return trigger;
}

function readCondition(cursor, name) {
	cursor.consume(TAG_CO); // opener
	const triggers = [];
	let triggerer = null;
	while (cursor.peekTag(TAG_TR)) {
		const t = readTrigger(cursor, name);
		// NextTriggerObject does not evaluate; its selector applies to the
		// next trigger instead.
		if (triggerer) {
			t.object = triggerer;
			triggerer = null;
		} else if (t.id === NEXT_TRIGGER_OBJECT_ID) {
			triggerer = t.object;
			continue;
		}
		triggers.push(t);
	}
	if (cursor.peekTag(TAG_CO)) cursor.next(); // closer
	return new Condition(triggers);
}

function readAction(cursor, _name) {
	const idLine = cursor.next(); // e.g. "151OB" — GemRB strtouint16s the prefix
	const id = parseLeadingInt(idLine);
	const objects = [];
	for (let i = 0; i < 3; i++) {
		objects.push(decodeObject(cursor));
		if (i !== 2) cursor.next(); // separator line
	}
	const tokens = parseTokens(cursor.next()); // int0 x y int1 int2 "s0" "s1" AC
	const ints = [];
	let i = 0;
	while (ints.length < 5 && i < tokens.length && tokens[i].word !== undefined) {
		ints.push(parseLeadingInt(tokens[i++].word));
	}
	const str0 = parseQuotedAfter(tokens, i);
	if (tokens[i]?.str !== undefined) i++;
	const str1 = parseQuotedAfter(tokens, i);
	const action = new Action({
		id,
		int0: ints[0] ?? 0,
		x: ints[1] ?? 0,
		y: ints[2] ?? 0,
		int1: ints[3] ?? 0,
		int2: ints[4] ?? 0,
		str0: lower(str0),
		str1: lower(str1),
		objects,
	});
	// Closer: "AC" means another action follows; anything else (normally
	// "RE") ends the response — that tag belongs to our caller.
	if (cursor.peekTag(TAG_AC)) {
		cursor.next();
	}
	return action;
}

function readResponse(cursor, name) {
	cursor.consume(TAG_RE); // opener
	const weightLine = cursor.next(); // e.g. "100AC"
	const weight = parseLeadingInt(weightLine);
	const actions = [];
	// A weight line without the AC suffix carries no actions at all
	// (ParseBCS.cpp:223).
	if (weightLine.includes(TAG_AC)) {
		while (true) {
			actions.push(readAction(cursor, name));
			if (cursor.peekTag(TAG_RE)) {
				cursor.next(); // closer doubles as the action terminator
				break;
			}
			if (cursor.peek() === null || cursor.peekTag(TAG_RS)) break;
		}
	}
	return new Response(weight, actions);
}

function readResponseBlock(cursor, name) {
	cursor.consume(TAG_CR); // opener
	const conditions = [];
	while (cursor.peekTag(TAG_CO)) {
		conditions.push(readCondition(cursor, name));
	}
	const responses = [];
	if (cursor.peekTag(TAG_RS)) {
		cursor.next();
		while (cursor.peekTag(TAG_RE)) {
			responses.push(readResponse(cursor, name));
		}
		if (cursor.peekTag(TAG_RS)) cursor.next(); // closer
	}
	if (cursor.peekTag(TAG_CR)) cursor.next(); // closer
	return new ResponseBlock(conditions, responses);
}

/**
 * Parse a compiled script.
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {{ name: string, blocks: ResponseBlock[] }}
 */
export function parseBcs(resource) {
	const { name, bytes } = resource;
	const text =
		typeof bytes === "string" ? bytes : new TextDecoder("utf-8", { fatal: false }).decode(bytes);
	// Shipped data has a handful of 0-byte .bcs entries; like an empty
	// script slot in GemRB, they evaluate to "nothing happens".
	if (text.length === 0) {
		return { name, blocks: [] };
	}
	const cursor = new LineCursor(text, name);
	if (!cursor.peekTag(TAG_SC)) {
		throw new BinaryFormatError(`${name}: Not a Compiled Script file`, { file: name });
	}
	cursor.next();
	const blocks = [];
	while (cursor.peek() !== null) {
		if (cursor.peekTag(TAG_SC)) break; // file closer
		if (!cursor.peekTag(TAG_CR)) break; // trailing junk / early closer
		blocks.push(readResponseBlock(cursor, name));
	}
	return { name, blocks };
}
