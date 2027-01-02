// GemRB port metadata (generated)
// Upstream: includes/ie_types.h
// Purpose: ie_types declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB includes/ie_types.h (round 309, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The ie* type aliases (ie_types.h:26–31) are the C++→JS masking conventions
// (full-port-plan.md): JS numbers with >>>0 / &0xffff / readByteSigned() /
// readWordSigned() at the exact points GemRB reads them — no runtime counterpart needed.
//
// Deviations: ieVariable/ResRef are FixedSizeString<N, strnicmp> (case-
// insensitive, fixed width); JS carries plain strings, case-folding happens at
// the map boundary (ieVarsMap) and ResRef width is enforced by the parsers.
// The fmt formatter specializations are presentation (replaced).

/** ieStrRef (ie_types.h:35–100) — hardcoded strrefs; INVALID = ieDword(-1). */
export const ieStrRef = Object.freeze({
	INVALID: 0xffffffff,
	// the original games used these strings for custom biography (IE quirk)
	BIO_START: 62016, // first BIO string
	BIO_END: 62016 + 5, // last BIO string
	OVERRIDE_START: 450000,
	// &'d with a strref to pick the TLK (eg dialogf.tlk)
	ALTREF: 0x0100000,
	// ToB
	TOB_SEPTUPLE: 74094,
	// PST
	PST_REST_PERM: 38587,
	PST_REST_NOT_HERE: 34601,
	PST_HICCUP: 46633,
	PST_STR_MOD: 34849,
	NO_REST: 10309,
	DATE1: 10699,
	DATE2: 41277,
	DAYANDMONTH: 15981,
	FIGHTERTYPE: 10174,
	MD_FAIL: 24197,
	MD_SUCCESS: 24198,
	HEAL: 28895,
	DAMAGE: 22036,
	// iwd2
	REBUKED: 20827,
	TURNED: 20828,
	COMMANDED: 41023,
	SHELL1: 17067,
	SHELL2: 17075,
	SHELLB: 17096,
	// params to DisplayRollStringName
	ROLL0: 112,
	ROLL1: 20460,
	ROLL2: 28379,
	ROLL3: 39257,
	ROLL4: 39258,
	ROLL5: 39265,
	ROLL6: 39266,
	ROLL7: 39297,
	ROLL8: 39298,
	ROLL9: 39299,
	ROLL10: 39300,
	ROLL11: 39301,
	ROLL12: 39302,
	ROLL13: 39303,
	ROLL14: 39304,
	ROLL15: 39306,
	ROLL16: 39673,
	ROLL17: 39828,
	ROLL18: 39829,
	ROLL19: 39842,
	ROLL20: 39846,
	ROLL21: 40955,
	ROLL22: 40974,
	ROLL23: 40975,
});

/**
 * `ieDword` conversion — the value as an unsigned 32-bit bit pattern
 * (ie_types.h:30; `Actor::stat_t`/`stats_t` are it, Actor.h:447–451). Every write
 * into a stat array and every C++ `ieDword` comparison goes through this, so a
 * value that C++ would wrap (`-5` → `0xFFFFFFFB`) is never carried as a negative
 * JS number: JS numbers do not wrap, C++'s do.
 */
export const toStat = (value) => Number(value) >>> 0;

/**
 * `(int)` / `(signed)` cast of a stored `ieDword` — the *only* way a stored value
 * becomes negative, and only where the oracle literally writes `(int)`, `(signed)`
 * or `int x = GetStat(…)`. Everything else keeps the unsigned pattern.
 */
export const signedStat = (value) => Number(value) | 0;

/**
 * A stat array (`Actor::BaseStats` / `Modified`: `stats_t` = `ieDword[]`,
 * Actor.h:450–451). `Uint32Array` is the storage law the C++ struct has: a write
 * of `-5` lands as `0xFFFFFFFB` and every reader sees the bit pattern, so a
 * consumer's `<= 0` turns into C++'s `== 0` for free. A plain JS array here is
 * what let a downed actor's HP reach four comparisons as a negative number
 * (found-issues SIGN-5).
 * @param {number} size
 * @param {ArrayLike<number>|null} [source] values to copy (already-wrapped or not)
 */
export function statArray(size, source = null) {
	const stats = new Uint32Array(size);
	if (source) {
		const n = Math.min(size, source.length ?? 0);
		for (let i = 0; i < n; i++) stats[i] = Number(source[i]) >>> 0;
	}
	return stats;
}

/** ieVariable width (ie_types.h:102, FixedSizeString<32>). */
export const IE_VARIABLE_SIZE = 32;
/** ResRef width (ie_types.h:103, FixedSizeString<8>). */
export const RESREF_SIZE = 8;

/**
 * ieVarsMap (ie_types.h:106–181) — insertion-ordered, case-insensitive
 * variable map (the game/script variable container). Keys are stored in their
 * original case; lookup folds case (strnicmp). The order list records every
 * Create call — including a duplicate push when Create re-creates an existing
 * key (upstream quirk, :152–156; CreateIfNew is the guarded path).
 */
export class ieVarsMap {
	constructor() {
		this.data = new Map(); // foldedKey → { key, value }
		this.order = [];
	}

	static fold(key) {
		return String(key).toUpperCase();
	}

	get size() {
		return this.data.size;
	}

	/** find (ie_types.h:135–142) — the {key, value} entry or undefined. */
	find(key) {
		return this.data.get(ieVarsMap.fold(key));
	}

	/** operator[] (ie_types.h:147–151) — CreateIfNew(key, 0) then read. */
	get(key) {
		this.createIfNew(key, 0);
		return this.data.get(ieVarsMap.fold(key)).value;
	}

	/** operator[] assignment — upstream creates via the same path. */
	set(key, value) {
		this.createIfNew(key, 0);
		this.data.get(ieVarsMap.fold(key)).value = value >>> 0;
	}

	/** Create (ie_types.h:156–160) — unconditional order push (quirk kept). */
	create(key, value = 0) {
		this.data.set(ieVarsMap.fold(key), { key, value: value >>> 0 });
		this.order.push(key);
	}

	/** CreateIfNew (ie_types.h:161–167). */
	createIfNew(key, value) {
		if (!this.data.has(ieVarsMap.fold(key))) this.create(key, value);
	}

	/** UpdateOrCreate (ie_types.h:168–176). */
	updateOrCreate(key, value, noCreate = false) {
		const entry = this.data.get(ieVarsMap.fold(key));
		if (entry) entry.value = value >>> 0;
		else if (!noCreate) this.create(key, value);
	}

	/** IncrementOrCreate (ie_types.h:177–185). */
	incrementOrCreate(key, value, noCreate = false) {
		const entry = this.data.get(ieVarsMap.fold(key));
		if (entry) entry.value = (entry.value + value) >>> 0;
		else if (!noCreate) this.create(key, value);
	}

	/** keys (ie_types.h:182–185) — the insertion-order list. */
	keys() {
		return this.order;
	}

	[Symbol.iterator]() {
		return this.data.values();
	}
}

/** ResRef equality (ie_types.h: FixedSizeString<8, strnicmp>): case-insensitive, over the
 * first RESREF_SIZE characters. Area, creature and item resrefs from scripts and save
 * data come in any case, so a plain `===` misses matches. */
export function resRefEquals(a, b) {
	return (
		typeof a === "string" &&
		typeof b === "string" &&
		a.slice(0, RESREF_SIZE).toLowerCase() === b.slice(0, RESREF_SIZE).toLowerCase()
	);
}

/** ieVariable equality (ie_types.h:103, FixedSizeString<32, strnicmp>): script names and
 * variable names compare without case over IE_VARIABLE_SIZE characters. */
export function variableEquals(a, b) {
	return (
		typeof a === "string" &&
		typeof b === "string" &&
		a.slice(0, IE_VARIABLE_SIZE).toLowerCase() === b.slice(0, IE_VARIABLE_SIZE).toLowerCase()
	);
}

/** IsStar (ie_types.h:193–196). */
export function isStar(str) {
	return str[0] === "*";
}

/**
 * MakeVariable (ie_types.h:198–211) — the originals ignored whitespace too:
 * consume at most 32 SOURCE characters (whitespace counts against the budget,
 * the quirk is the count-- per source char), skipping isspace chars.
 */
export function makeVariable(sv) {
	const s = String(sv);
	let out = "";
	let count = IE_VARIABLE_SIZE;
	for (let i = 0; i < s.length && count > 0; i++, count--) {
		const c = s[i];
		if (!/[ \t\n\v\f\r]/.test(c)) out += c;
	}
	return out;
}

/**
 * Is the thing of this scripting name the one a script asks for? Names lose their spaces when they are set
 * (Scriptable.cpp:86). Port deviation (rule 25; SPACENAME-1): so does the name asked for; upstream compares it as it is
 * written (GameScript.h:129), and "Container 1" or "Bear Cage" is never found.
 */
export function scriptNameEquals(scriptName, asked) {
	return (
		typeof scriptName === "string" &&
		typeof asked === "string" &&
		variableEquals(makeVariable(scriptName), makeVariable(asked))
	);
}

/** DiffMode (ie_types.h:209–225) — trigger/stat comparison modes. */
export const DiffMode = Object.freeze({
	NO_OPERATION: -1,
	LESS_OR_EQUALS: 0,
	EQUALS: 1, // iwd2 diffmode with gemrb enhancements
	LESS_THAN: 2,
	GREATER_THAN: 3,
	GREATER_OR_EQUALS: 4,
	NOT_EQUALS: 5,
	BINARY_LESS_OR_EQUALS: 6, // left has only bits in right
	BINARY_MORE_OR_EQUALS: 7, // left has equal or more bits than right
	BINARY_INTERSECT: 8, // at least one common bit
	BINARY_NOT_INTERSECT: 9, // no common bits
	BINARY_MORE: 10, // left has more bits than right
	BINARY_LESS: 11, // left has less bits than right
});
